"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const db = require("../models");
const apiRoutes = require("../routes/api");
const { determineTargetShift } = require("../utils/deliveryWaveService");
const { isBatchSafeForOnlineSale } = require("../utils/expiryHelper");
const {
  createRegisterOtp,
  verifyRegisterOtp,
  clearOtpStoreForTest,
} = require("../utils/otpStore");
const { normalizeWhatsAppNumber, sendWhatsAppMessage } = require("../utils/whatsappService");
const { verifyEmailDeliverability, isStrongPassword } = require("../utils/inputValidators");
const {
  validateForgotPassword,
  validateVerifyResetOtp,
  validateResetPassword,
} = require("../middleware/validators/authValidator");
const { validateOnlineCheckout } = require("../middleware/validators/orderValidator");
const { validateMedicine, validateBatch } = require("../middleware/validators/medicineValidator");
const { validateCategory } = require("../middleware/validators/categoryValidator");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");
const dbConfig = require("../config/config");

const runMiddlewares = async (middlewares, body) => {
  const req = { body };
  const res = mockRes();
  let completed = false;
  for (let i = 0; i < middlewares.length; i += 1) {
    const mw = middlewares[i];
    let nextCalled = false;
    await new Promise((resolve) => {
      Promise.resolve(
        mw(req, res, () => {
          nextCalled = true;
          resolve();
        })
      ).then(() => {
        if (!nextCalled && res.body !== null) resolve();
      });
    });
    if (!nextCalled) {
      return { passed: false, res };
    }
    if (i === middlewares.length - 1) completed = true;
  }
  return { passed: completed, res };
};

const mockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(key, val) {
      this.headers[key] = val;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

describe("Apotek Hadinata 2026 Business Rules & Schema Unit Tests (No DB Required)", () => {
  it("Memastikan seluruh 20 model Sequelize terdefinisi dan sesuai aturan 3 role + non-POS", () => {
    const modelNames = Object.keys(db).filter((k) => k !== "sequelize" && k !== "Sequelize");
    assert.equal(modelNames.length, 20, `Harus ada 20 model ERD, ditemukan: ${modelNames.join(", ")}`);

    // Cek User: 3 role (admin, user, kurir) & courier_status + kolom Jalur B
    assert.deepEqual(db.User.rawAttributes.role.values, ["admin", "user", "kurir"]);
    assert.deepEqual(db.User.rawAttributes.courier_status.values, ["offline", "available", "on_delivery"]);
    assert.ok(db.User.rawAttributes.is_active, "is_active wajib ada");
    assert.ok(db.User.rawAttributes.cod_blocked, "cod_blocked wajib ada");
    assert.ok(db.User.rawAttributes.license_plate, "license_plate wajib ada");
    assert.ok(db.User.rawAttributes.failed_login_attempts, "failed_login_attempts wajib ada");
    assert.ok(db.User.rawAttributes.locked_until, "locked_until wajib ada");

    // Cek Payment: tanpa CASH (hanya MIDTRANS, QRIS, COD)
    assert.deepEqual(db.Payment.rawAttributes.payment_method.values, ["MIDTRANS", "QRIS", "COD"]);

    // Cek PasswordResetToken & DeliveryBatch & Shipping & Medicine fields
    assert.ok(db.PasswordResetToken, "Model PasswordResetToken wajib ada");
    assert.ok(db.DeliveryBatch.rawAttributes.wave_number, "wave_number wajib ada");
    assert.equal(db.DeliveryBatch.rawAttributes.capacity.defaultValue, 10);
    assert.ok(db.Shipping.rawAttributes.route_order, "route_order wajib ada");
    assert.ok(db.Shipping.rawAttributes.proof_photo, "proof_photo wajib ada");
    assert.ok(db.Shipping.rawAttributes.recipient_received_by, "recipient_received_by wajib ada");
    assert.ok(db.Shipping.rawAttributes.return_confirmed_at, "return_confirmed_at wajib ada");
    assert.ok(db.Medicine.rawAttributes.is_non_prescription, "is_non_prescription wajib ada");
  });

  it("Karantina 30 hari, OTP WhatsApp Store (3x/jam), dan WhatsApp Service Simulasi bekerja benar", async () => {
    const today = new Date(2026, 10, 28, 10, 0, 0);
    const plus15d = new Date(today.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const plus45d = new Date(today.getTime() + 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    assert.equal(isBatchSafeForOnlineSale({ stock: 10, expiry_date: plus15d }, today), false);
    assert.equal(isBatchSafeForOnlineSale({ stock: 10, expiry_date: plus45d }, today), true);

    assert.equal(normalizeWhatsAppNumber("0812-3456-7890"), "6281234567890");
    const waSim = await sendWhatsAppMessage({ target: "081234567890", message: "Tes OTP" });
    assert.equal(waSim.sent, true);

    clearOtpStoreForTest();
    const r1 = createRegisterOtp("081200001111", 5);
    assert.equal(r1.ok, true);
    assert.equal(r1.code.length, 6);
    assert.equal(verifyRegisterOtp("081200001111", r1.code).ok, true);
    assert.equal(createRegisterOtp("081200001111", 5).ok, true);
    assert.equal(createRegisterOtp("081200001111", 5).ok, true);
    const r4 = createRegisterOtp("081200001111", 5);
    assert.equal(r4.ok, false);
    assert.equal(r4.status, 429);
    clearOtpStoreForTest();
  });

  it("Menentukan target Shift 1 (07:00-11:00), Jeda/Shift 2 (11:00-16:30, batas terima 16:00), dan Rollover Hari Berikutnya (>=16:00)", () => {
    const shift1Morning = determineTargetShift(new Date(2026, 10, 12, 8, 30, 0));
    assert.equal(shift1Morning.deliveryDate, "2026-11-12");
    assert.equal(shift1Morning.batchNumber, 1);
    assert.equal(shift1Morning.startTime, "07:00");
    assert.equal(shift1Morning.endTime, "11:00");

    const breakTimeRoll = determineTargetShift(new Date(2026, 10, 12, 11, 45, 0));
    assert.equal(breakTimeRoll.deliveryDate, "2026-11-12");
    assert.equal(breakTimeRoll.batchNumber, 2);
    assert.equal(breakTimeRoll.startTime, "13:00");
    assert.equal(breakTimeRoll.endTime, "16:30");

    const shift2Afternoon = determineTargetShift(new Date(2026, 10, 12, 14, 15, 0));
    assert.equal(shift2Afternoon.deliveryDate, "2026-11-12");
    assert.equal(shift2Afternoon.batchNumber, 2);
    assert.equal(shift2Afternoon.endTime, "16:30");

    const afterCutoffRoll = determineTargetShift(new Date(2026, 10, 12, 16, 5, 0));
    assert.equal(afterCutoffRoll.deliveryDate, "2026-11-13");
    assert.equal(afterCutoffRoll.batchNumber, 1);

    const afterCloseRoll = determineTargetShift(new Date(2026, 10, 12, 16, 30, 0));
    assert.equal(afterCloseRoll.deliveryDate, "2026-11-13");
    assert.equal(afterCloseRoll.batchNumber, 1);
  });

  it("Memastikan route POS /checkout/offline tidak terdaftar dan route baru tersedia di Express router", () => {
    const registered = apiRoutes.stack
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route.path,
        methods: Object.keys(layer.route.methods),
      }));

    const hasOfflinePos = registered.some((r) => r.path === "/checkout/offline");
    assert.equal(hasOfflinePos, false, "Route /checkout/offline wajib dihapus");

    assert.ok(registered.some((r) => r.path === "/auth/register/request-otp" && r.methods.includes("post")));
    assert.ok(registered.some((r) => r.path === "/auth/forgot-password" && r.methods.includes("post")));
    assert.ok(registered.some((r) => r.path === "/auth/verify-reset-otp" && r.methods.includes("post")));
    assert.ok(registered.some((r) => r.path === "/auth/reset-password" && r.methods.includes("post")));
    assert.ok(registered.some((r) => r.path === "/users/:id" && r.methods.includes("put")));
    assert.ok(registered.some((r) => r.path === "/users/:id/reset-password" && r.methods.includes("put")));
    assert.ok(registered.some((r) => r.path === "/medicines/expired-batches" && r.methods.includes("get")));
    assert.ok(registered.some((r) => r.path === "/medicines/batches/:batchId/pull" && r.methods.includes("put")));
    assert.ok(registered.some((r) => r.path === "/orders/:id/confirm-return" && r.methods.includes("put")));
    assert.ok(registered.some((r) => r.path === "/shipping/upload-proof" && r.methods.includes("post")));
    assert.ok(registered.some((r) => r.path === "/shipping/courier-status" && r.methods.includes("put")));
    assert.ok(registered.some((r) => r.path === "/shipping/waves/:batchId/claim" && r.methods.includes("put")));
    assert.ok(registered.some((r) => r.path === "/chats/admin/rooms/:roomId/end" && r.methods.includes("delete")));
  });

  it("Validator auth & checkout menolak input tidak valid (CASH, password < 6, forgot-password email/kosong)", async () => {
    const r1 = await runMiddlewares(validateForgotPassword, { phone: "   " });
    assert.equal(r1.passed, false);
    assert.equal(r1.res.statusCode, 400);

    const r1Email = await runMiddlewares(validateForgotPassword, { phone: "admin@gmail.com" });
    assert.equal(r1Email.passed, false);
    assert.equal(r1Email.res.statusCode, 400);

    const r1Ok = await runMiddlewares(validateForgotPassword, { phone: "081278785387" });
    assert.equal(r1Ok.passed, true);

    const rVerifyBad = await runMiddlewares(validateVerifyResetOtp, { phone: "081278785387", token: "123" });
    assert.equal(rVerifyBad.passed, false);
    assert.equal(rVerifyBad.res.statusCode, 400);

    const rVerifyOk = await runMiddlewares(validateVerifyResetOtp, { phone: "081278785387", token: "654321" });
    assert.equal(rVerifyOk.passed, true);

    const eTypo = await verifyEmailDeliverability("budi@gmai.com");
    assert.equal(eTypo.ok, false);
    assert.match(eTypo.message, /gmail\.com/i);

    const eDisposable = await verifyEmailDeliverability("fake@mailinator.com");
    assert.equal(eDisposable.ok, false);

    const eNoMx = await verifyEmailDeliverability("user@domain-tidak-ada.xyz", {
      resolveMx: async () => {
        const err = new Error("not found");
        err.code = "ENOTFOUND";
        throw err;
      },
    });
    assert.equal(eNoMx.ok, false);

    const eValidMx = await verifyEmailDeliverability("budi@gmail.com", {
      resolveMx: async () => [{ exchange: "gmail-smtp-in.l.google.com", priority: 5 }],
    });
    assert.equal(eValidMx.ok, true);

    const eTransient = await verifyEmailDeliverability("budi@gmail.com", {
      resolveMx: async () => {
        const err = new Error("timeout");
        err.code = "ETIMEOUT";
        throw err;
      },
    });
    assert.equal(eTransient.ok, true);

    const r2 = await runMiddlewares(validateResetPassword, { token: "abc", new_password: "123" });
    assert.equal(r2.passed, false);
    assert.equal(r2.res.statusCode, 400);

    assert.equal(isStrongPassword("password123"), false);
    assert.equal(isStrongPassword("Password"), false);
    assert.equal(isStrongPassword("Pass12"), false);
    assert.equal(isStrongPassword("Hadinata2026"), true);

    const r2Weak = await runMiddlewares(validateResetPassword, { token: "123456", new_password: "password123" });
    assert.equal(r2Weak.passed, false);

    const r2Strong = await runMiddlewares(validateResetPassword, { token: "123456", new_password: "Hadinata2026" });
    assert.equal(r2Strong.passed, true);

    const r3 = await runMiddlewares(validateOnlineCheckout, {
      items: [{ medicine_id: 1, quantity: 1 }],
      shipping_address: "Jl. Jenderal Sudirman, Sampit",
      latitude: -2.5332,
      longitude: 112.9561,
      payment_method: "CASH",
    });
    assert.equal(r3.passed, false);
    assert.equal(r3.res.statusCode, 400);

    const r4 = await runMiddlewares(validateOnlineCheckout, {
      items: [{ medicine_id: 1, quantity: 1 }],
      shipping_address: "Jl. Jenderal Sudirman Km 2, Sampit",
      latitude: -2.5332,
      longitude: 112.9561,
      payment_method: "MIDTRANS",
    });
    assert.equal(r4.passed, true);

    // Validator produk & batch menolak input asal / obat keras non-resep / deskripsi kosong / ED < 60 hari
    const validDesc = "Meredakan demam dan nyeri ringan. Aturan pakai: dewasa 1 kaplet 3x sehari sesudah makan.";
    const mBadName = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "12",
      price: 5000,
      SKU_code: "OBT-001",
      desc: validDesc,
    });
    assert.equal(mBadName.passed, false);

    const mGibberishName = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "ejndoniwenodwoifn",
      price: 5000,
      SKU_code: "OBT-002",
      desc: validDesc,
    });
    assert.equal(mGibberishName.passed, false);

    const mRxBlocked = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "Amoxicillin 500 mg Kaplet",
      price: 12000,
      SKU_code: "OBT-RX-001",
      desc: validDesc,
      is_non_prescription: true,
    });
    assert.equal(mRxBlocked.passed, false);

    const mNoDesc = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "Paracetamol 500 mg",
      price: 5000,
      SKU_code: "OBT-003",
      desc: "",
    });
    assert.equal(mNoDesc.passed, false);

    const mOverPrice = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "Paracetamol 500 mg",
      price: 50000000,
      SKU_code: "OBT-004",
      desc: validDesc,
    });
    assert.equal(mOverPrice.passed, false);

    const mBadImg = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "Paracetamol 500 mg",
      price: 5000,
      SKU_code: "OBT-005",
      desc: validDesc,
      image: "bukan-url-gambar",
    });
    assert.equal(mBadImg.passed, false);

    const mValid = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "Paracetamol 500 mg",
      price: 5000,
      SKU_code: "OBT-PCT-500",
      desc: validDesc,
      image: "/uploads/medicines/sample.png",
      is_non_prescription: true,
    });
    assert.equal(mValid.passed, true);

    const mBadSku = await runMiddlewares(validateMedicine, {
      category_id: 1,
      name: "Paracetamol 500mg",
      price: 5000,
      SKU_code: "OBT 001!!",
      desc: validDesc,
    });
    assert.equal(mBadSku.passed, false);

    const bPastEd = await runMiddlewares(validateBatch, {
      medicine_id: 1,
      batch_number: "BCH-001",
      expiry_date: "2020-01-01",
      stock: 10,
    });
    assert.equal(bPastEd.passed, false);

    const toLocalIso = (days) => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + days);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };

    const bNearEd = await runMiddlewares(validateBatch, {
      medicine_id: 1,
      batch_number: "BCH-NEAR-45",
      expiry_date: toLocalIso(45),
      stock: 10,
    });
    assert.equal(bNearEd.passed, false);

    const bExact60 = await runMiddlewares(validateBatch, {
      medicine_id: 1,
      batch_number: "BCH-SAFE-60",
      expiry_date: toLocalIso(60),
      stock: 10,
    });
    assert.equal(bExact60.passed, true);

    const bZeroStock = await runMiddlewares(validateBatch, {
      medicine_id: 1,
      batch_number: "BCH-001",
      expiry_date: "2099-12-31",
      stock: 0,
    });
    assert.equal(bZeroStock.passed, false);

    const bValid = await runMiddlewares(validateBatch, {
      medicine_id: 1,
      batch_number: "BCH-2026-A",
      expiry_date: "2099-12-31",
      stock: 25,
    });
    assert.equal(bValid.passed, true);

    // Validator kategori menolak nama asal-asalan / terlalu pendek / angka saja / keyboard smash
    for (const badCat of ["ab", "12345", "aaaa", "ejndoniwenodwoifn", "qwertyuiop", "bcdfghj"]) {
      const resBad = await runMiddlewares(validateCategory, { name: badCat });
      assert.equal(resBad.passed, false, `Kategori tidak valid "${badCat}" seharusnya ditolak`);
    }
    for (const goodCat of ["Obat Bebas", "Vitamin & Suplemen", "P3K & Kulit", "P3K", "Alat Kesehatan"]) {
      const resGood = await runMiddlewares(validateCategory, { name: goodCat });
      assert.equal(resGood.passed, true, `Kategori valid "${goodCat}" seharusnya diterima`);
    }

    // Mount smoke test
    const app = express();
    app.use("/api", apiRoutes);
    assert.ok(app);
  });

  it("Hardening ringan: Connection Pool Sequelize terkonfigurasi & Rate Limiter memblokir di atas batas", () => {
    assert.equal(dbConfig.development.pool.max, 10);
    assert.equal(dbConfig.production.pool.max, 10);
    assert.equal(dbConfig.test.pool.acquire, 30000);

    const limiter = createRateLimiter({ windowMs: 1000, max: 2 });
    const req = { ip: "127.0.0.10" };

    let nextCount = 0;
    const res1 = mockRes();
    limiter(req, res1, () => {
      nextCount += 1;
    });
    const res2 = mockRes();
    limiter(req, res2, () => {
      nextCount += 1;
    });
    const res3 = mockRes();
    limiter(req, res3, () => {
      nextCount += 1;
    });

    assert.equal(nextCount, 2);
    assert.equal(res1.headers["X-RateLimit-Remaining"], "1");
    assert.equal(res2.headers["X-RateLimit-Remaining"], "0");
    assert.equal(res3.statusCode, 429);
    assert.equal(res3.body.status, "error");
    assert.ok(Number(res3.headers["Retry-After"]) >= 1);
  });

  it("Kalkulasi ongkir Opsi 1 (Tarif Dasar + Per KM, Gratis Ongkir & Radius Maksimal) akurat", () => {
    const { computeRoadShippingFee } = require("../utils/shippingCalculator");
    const cfg = {
      baseFee: 8000,
      baseDistanceKm: 3,
      perKmFee: 2500,
      freeShippingMinOrder: 150000,
      maxDistanceKm: 25,
    };

    const near = computeRoadShippingFee({ distanceKm: 2.4, subtotal: 50000, config: cfg });
    assert.equal(near.shipping_cost, 8000);
    assert.equal(near.extra_km, 0);
    assert.equal(near.is_within_range, true);

    const mid = computeRoadShippingFee({ distanceKm: 4.8, subtotal: 50000, config: cfg });
    assert.equal(mid.extra_km, 2);
    assert.equal(mid.shipping_cost, 13000);

    const freeShip = computeRoadShippingFee({ distanceKm: 10.2, subtotal: 150000, config: cfg });
    assert.equal(freeShip.is_free_shipping, true);
    assert.equal(freeShip.shipping_cost, 0);

    const tooFar = computeRoadShippingFee({ distanceKm: 26.5, subtotal: 50000, config: cfg });
    assert.equal(tooFar.is_within_range, false);
  });

  it("Auto-akhiri sesi chat hanya menghapus jika balasan terakhir dari Admin dan idle >= 1 jam", () => {
    const { shouldAutoCloseChatSession, CHAT_SESSION_IDLE_MS } = require("../controllers/chatController");
    const now = Date.now();
    const min = 60 * 1000;

    assert.equal(CHAT_SESSION_IDLE_MS, 60 * min);
    // Pesan pelanggan yang belum dibalas Admin (> 2 jam) TIDAK boleh auto-dihapus
    assert.equal(
      shouldAutoCloseChatSession({ createdAt: new Date(now - 120 * min), User: { role: "user" } }, now),
      false
    );
    // Balasan Admin baru 45 menit -> belum berakhir
    assert.equal(
      shouldAutoCloseChatSession({ createdAt: new Date(now - 45 * min), User: { role: "admin" } }, now),
      false
    );
    // Balasan Admin >= 60 menit tanpa respon pelanggan -> auto-berakhir
    assert.equal(
      shouldAutoCloseChatSession({ createdAt: new Date(now - 61 * min), User: { role: "admin" } }, now),
      true
    );
  });

  it("Validator pengaturan apotek menolak nilai tidak masuk akal (tarif/jarak/timer raksasa & jam rusak)", () => {
    const { validateSettingsPayload } = require("../controllers/settingController");

    const badCases = [
      { shipping_base_fee: "800000" },
      { shipping_base_distance_km: "30" },
      { max_delivery_distance_km: "250" },
      { free_shipping_min_order: "150000000" },
      { delivery_batch_max_quota: "150000" },
      { delivery_wave_wait_minutes: "3000000" },
      { shift_1_start: "07:0000" },
      { order_cutoff_time: "16:0000000" },
      { cod_max_amount: "2000000000" },
      { midtrans_payment_deadline_minutes: "3000000" },
      { shipping_base_distance_km: "10", max_delivery_distance_km: "5" },
      { shift_1_start: "11:00", shift_1_end: "09:00" },
      { shift_1_end: "14:00", shift_2_start: "13:00" },
    ];
    for (const payload of badCases) {
      const res = validateSettingsPayload(payload);
      assert.equal(res.ok, false, `Harusnya ditolak: ${JSON.stringify(payload)}`);
    }

    const okRes = validateSettingsPayload({
      shipping_base_fee: "8000",
      shipping_base_distance_km: "3",
      shipping_per_km_fee: "2500",
      max_delivery_distance_km: "25",
      free_shipping_min_order: "150000",
      delivery_batch_max_quota: "10",
      delivery_wave_wait_minutes: "30",
      shift_1_start: "07:00",
      shift_1_end: "11:00",
      shift_2_start: "13:00",
      shift_2_end: "16:30",
      order_cutoff_time: "16:00",
      cod_max_amount: "200000",
      midtrans_payment_deadline_minutes: "30",
      store_phone: "+62 812-7878-5387",
      sipa_number: "464/SIPA-120/2026",
    });
    assert.equal(okRes.ok, true);

    assert.equal(validateSettingsPayload({ store_phone: "+62 812-7878-5387yhujhhu" }).ok, false);
    assert.equal(validateSettingsPayload({ sipa_number: "464/SIPA-120/2026rytgr5y" }).ok, false);
    assert.equal(validateSettingsPayload({ sipa_number: "446/SIPA-01/DINKES/2026" }).ok, true);

    const { isValidPersonName, isValidPhone, isValidLicensePlate } = require("../utils/inputValidators");
    assert.equal(isValidPersonName("Budi Santoso"), true);
    assert.equal(isValidPersonName("Dr. Siti Aisyah, S.Farm"), true);
    assert.equal(isValidPersonName("Budi 123"), false);
    assert.equal(isValidPersonName("12345"), false);
    assert.equal(isValidPhone("+62 812-7878-5387"), true);
    assert.equal(isValidPhone("081234567890"), true);
    assert.equal(isValidPhone("+62 812-7878-5387yhujhhu"), false);
    assert.equal(isValidPhone("0812abc"), false);
    assert.equal(isValidLicensePlate("KH 4218 FA"), true);
    assert.equal(isValidLicensePlate("PLAT-ASAL-999999"), false);
  });

  it("Kode pesanan (order_code) terformat HDN-YYMMDD-0001 dan pencarian admin akurat untuk angka satuan & nomor HP", async () => {
    const { buildOrderCode, getOrderCode } = require("../utils/orderCode");
    const { formatReceiptWhatsAppMessage } = require("../utils/whatsappService");
    const { pathToFileURL } = require("url");
    const path = require("path");

    assert.ok(db.Order.rawAttributes.order_code, "Order.order_code wajib ada di model");
    assert.equal(buildOrderCode(5, new Date(2026, 11, 10, 9, 30, 0)), "HDN-261210-0005");
    assert.equal(getOrderCode({ id: 12, order_code: "HDN-261210-0012" }), "HDN-261210-0012");
    assert.equal(getOrderCode({ id: 7, createdAt: new Date(2026, 11, 10, 14, 0, 0) }), "HDN-261210-0007");

    const waText = formatReceiptWhatsAppMessage(
      { id: 5, order_code: "HDN-261210-0005", recipient_name: "Budi", total_payment: 45000 },
      "Rizal"
    );
    assert.ok(waText.includes("HDN-261210-0005"), "Nota WA harus memuat kode pesanan");

    const feOrderCodeMod = await import(
      pathToFileURL(path.resolve(__dirname, "../../frontend/src/utils/orderCode.js")).href
    );
    const { formatOrderCode, matchesOrderSearch } = feOrderCodeMod;
    const ord2 = {
      id: 2,
      order_code: "HDN-261210-0002",
      recipient_name: "Siti Aminah",
      recipient_phone: "6281278785387",
      shipping_address: "Jl. MT Haryono Sampit",
      createdAt: "2026-12-10T02:00:00.000Z",
    };
    const ord12 = {
      id: 12,
      order_code: "HDN-261210-0012",
      recipient_name: "Andi",
      recipient_phone: "085299887766",
      shipping_address: "Jl. A Yani Sampit",
      createdAt: "2026-12-10T03:00:00.000Z",
    };

    assert.equal(formatOrderCode(ord2), "HDN-261210-0002");
    // Angka satuan "2" hanya cocok dengan id 2, bukan id 12 atau yang nomor HP-nya mengandung angka 2
    assert.equal(matchesOrderSearch(ord2, "2"), true);
    assert.equal(matchesOrderSearch(ord12, "2"), false);
    // Kode pesanan penuh / parsial
    assert.equal(matchesOrderSearch(ord2, "HDN-261210-0002"), true);
    assert.equal(matchesOrderSearch(ord12, "0012"), true);
    // Nomor HP lintas format 08... vs +62 / 62...
    assert.equal(matchesOrderSearch(ord2, "08127878"), true);
    assert.equal(matchesOrderSearch(ord2, "+62 812-7878"), true);
    assert.equal(matchesOrderSearch(ord12, "08127878"), false);
    // Nama & alamat
    assert.equal(matchesOrderSearch(ord2, "siti"), true);
    assert.equal(matchesOrderSearch(ord12, "a yani"), true);

    // Notifikasi lama (Pesanan 12 / Pesanan #12 / tanpa kode) otomatis terbaca dengan HDN-YYMMDD-0012
    const { serializeNotification } = require("../controllers/notificationController");
    const legacyAdminNotif = serializeNotification({
      id: 1,
      order_id: 12,
      type: "new_order",
      title: "Pesanan Baru · Pesanan 12",
      message: "Budi membuat pesanan #12 senilai Rp 50.000",
      Order: { id: 12, order_code: "HDN-261210-0012" },
    });
    assert.equal(legacyAdminNotif.title, "Pesanan Baru · HDN-261210-0012");
    assert.equal(legacyAdminNotif.message, "Budi membuat pesanan HDN-261210-0012 senilai Rp 50.000");
    assert.equal(legacyAdminNotif.order_code, "HDN-261210-0012");

    const legacyUserNotif = serializeNotification({
      id: 2,
      order_id: 12,
      type: "order_status",
      title: "Update Pesanan",
      message: "Pesanan Anda telah dikonfirmasi apotek.",
      Order: { id: 12, order_code: "HDN-261210-0012" },
    });
    assert.equal(legacyUserNotif.title, "Update Pesanan · HDN-261210-0012");

    // Pastikan 'Urutan #1' tidak ikut diganti menjadi HDN-code saat order_id === 1
    const legacyCourierNotif = serializeNotification({
      id: 3,
      order_id: 1,
      type: "order_status",
      title: "Pesanan #1 Siap Diantar",
      message: "Admin selesai menyiapkan obat untuk Pesanan #1 (Shift 2: 13:00-16:00, Urutan #1). Silakan ambil paket di apotek.",
      Order: { id: 1, order_code: "HDN-261204-0001" },
    });
    assert.equal(legacyCourierNotif.title, "Pesanan HDN-261204-0001 Siap Diantar");
    assert.equal(
      legacyCourierNotif.message,
      "Admin selesai menyiapkan obat untuk Pesanan HDN-261204-0001 (Shift 2: 13:00-16:00, Urutan #1). Silakan ambil paket di apotek."
    );

    // Privasi kurir: response pesanan untuk pelanggan tidak boleh memuat phone kurir
    const { serializeOrder } = require("../controllers/orderController");
    const sampleOrder = {
      id: 8,
      order_code: "HDN-261209-0008",
      Shipping: {
        id: 1,
        admin: { id: 3, name: "Rizky Pratama", phone: "085729443310", license_plate: "KH 4218 FA" },
      },
    };
    const customerView = serializeOrder(sampleOrder, { isCustomerView: true });
    assert.equal(customerView.Shipping.admin.name, "Rizky Pratama");
    assert.equal(customerView.Shipping.admin.license_plate, "KH 4218 FA");
    assert.equal(customerView.Shipping.admin.phone, undefined);
    const adminView = serializeOrder(sampleOrder);
    assert.equal(adminView.Shipping.admin.phone, "085729443310");
  });

  it("Middleware isCustomer memblokir admin/kurir dari endpoint keranjang & checkout pelanggan", () => {
    const { isCustomer } = require("../middleware/authMiddleware");

    const runRoleCheck = (role) => {
      let nextCalled = false;
      const res = mockRes();
      isCustomer({ user: { id: 1, role } }, res, () => {
        nextCalled = true;
      });
      return { nextCalled, res };
    };

    const adminRes = runRoleCheck("admin");
    assert.equal(adminRes.nextCalled, false);
    assert.equal(adminRes.res.statusCode, 403);

    const courierRes = runRoleCheck("kurir");
    assert.equal(courierRes.nextCalled, false);
    assert.equal(courierRes.res.statusCode, 403);

    const userRes = runRoleCheck("user");
    assert.equal(userRes.nextCalled, true);

    const protectedPaths = ["/cart", "/checkout/online", "/orders/my-history", "/addresses"];
    for (const targetPath of protectedPaths) {
      const layer = apiRoutes.stack.find((l) => l.route && l.route.path === targetPath);
      assert.ok(layer, `Route ${targetPath} harus terdaftar`);
      const hasCustomerGuard = layer.route.stack.some((s) => s.handle === isCustomer);
      assert.equal(hasCustomerGuard, true, `Route ${targetPath} wajib memakai middleware isCustomer`);
    }
  });

  it("Middleware authenticateToken mengembalikan 401 dan kode SESSION_MISSING / SESSION_EXPIRED", async () => {
    const jwt = require("jsonwebtoken");
    const { authenticateToken } = require("../middleware/authMiddleware");

    const missingRes = mockRes();
    await authenticateToken({ headers: {} }, missingRes, () => {});
    assert.equal(missingRes.statusCode, 401);
    assert.equal(missingRes.body?.code, "SESSION_MISSING");

    const expiredToken = jwt.sign(
      { id: 1, email: "user@example.com", role: "user" },
      process.env.JWT_SECRET || "apotek_hadinata_capstone_secret_key_2026",
      { expiresIn: -10 }
    );
    const expiredRes = mockRes();
    await new Promise((resolve) => {
      const origJson = expiredRes.json.bind(expiredRes);
      expiredRes.json = (payload) => {
        const out = origJson(payload);
        resolve();
        return out;
      };
      authenticateToken({ headers: { authorization: `Bearer ${expiredToken}` } }, expiredRes, resolve);
    });
    assert.equal(expiredRes.statusCode, 401);
    assert.equal(expiredRes.body?.code, "SESSION_EXPIRED");
  });

  it("Integrasi OTP.ID (requestOtpId & verifyOtpId) serta penyimpanan external register OTP bekerja sesuai kontrak", async () => {
    const {
      isOtpIdConfigured,
      requestOtpId,
      verifyOtpId,
    } = require("../utils/whatsappService");
    const {
      setExternalRegisterOtp,
      getRegisterOtpEntry,
      clearRegisterOtpEntry,
      clearOtpStoreForTest,
    } = require("../utils/otpStore");

    const prevKey = process.env.OTP_ID_API_KEY;
    const prevFetch = global.fetch;
    try {
      process.env.OTP_ID_API_KEY = "otpid_test_key_123";
      assert.equal(isOtpIdConfigured(), true);

      global.fetch = async (url, opts) => {
        const body = JSON.parse(opts.body);
        if (url.endsWith("/v3/request")) {
          if (body.destination === "6281999999999") {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                success: true,
                data: {
                  otp_id: "OTP2026FAIL001",
                  status: "failed",
                  failure: { code: "NUMBER_NOT_ON_WHATSAPP", message: "Nomor tujuan tidak terdaftar di WhatsApp" },
                },
              }),
            };
          }
          if (body.destination === "6281888888888") {
            return {
              ok: false,
              status: 402,
              json: async () => ({
                success: false,
                data: null,
                error: { code: "INSUFFICIENT_BALANCE", message: "Saldo tidak cukup" },
              }),
            };
          }
          assert.equal(body.destination, "6281390807472");
          assert.equal(body.otp_length, 6);
          assert.equal(body.ttl, 120);
          assert.ok(body.external_id && body.external_id.startsWith("hdn-"));
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: { otp_id: "OTP2026TEST001", status: "sent", last_balance: 1650, expires_at: "2026-12-17 12:20:00" },
            }),
          };
        }
        if (url.endsWith("/v3/verify")) {
          if (body.otp === "999999") {
            return {
              ok: false,
              status: 422,
              json: async () => ({
                success: false,
                data: null,
                error: { code: "TOO_MANY_ATTEMPTS", message: "Percobaan verifikasi melebihi batas" },
              }),
            };
          }
          const matched = body.otp_id === "OTP2026TEST001" && body.otp === "654321";
          return {
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: { verified: matched, reason: matched ? "" : "mismatch" } }),
          };
        }
        throw new Error(`Unexpected URL: ${url}`);
      };

      const failDelivery = await requestOtpId({ destination: "081999999999" });
      assert.equal(failDelivery.ok, false);
      assert.equal(failDelivery.code, "NUMBER_NOT_ON_WHATSAPP");

      const noBalance = await requestOtpId({ destination: "081888888888" });
      assert.equal(noBalance.ok, false);
      assert.equal(noBalance.code, "INSUFFICIENT_BALANCE");

      const reqRes = await requestOtpId({ destination: "081390807472" });
      assert.equal(reqRes.ok, true);
      assert.equal(reqRes.otpId, "OTP2026TEST001");

      clearOtpStoreForTest();
      setExternalRegisterOtp("081390807472", reqRes.otpId, 2);
      assert.equal(getRegisterOtpEntry("081390807472")?.otpId, "OTP2026TEST001");

      const badVer = await verifyOtpId({ otpId: reqRes.otpId, otp: "111111" });
      assert.equal(badVer.ok, false);
      assert.equal(badVer.expired, undefined);

      const lockedVer = await verifyOtpId({ otpId: reqRes.otpId, otp: "999999" });
      assert.equal(lockedVer.ok, false);
      assert.equal(lockedVer.expired, true);
      assert.equal(lockedVer.code, "TOO_MANY_ATTEMPTS");

      const goodVer = await verifyOtpId({ otpId: reqRes.otpId, otp: "654321" });
      assert.equal(goodVer.ok, true);

      clearRegisterOtpEntry("081390807472");
      assert.equal(getRegisterOtpEntry("081390807472"), null);
    } finally {
      global.fetch = prevFetch;
      if (prevKey === undefined) delete process.env.OTP_ID_API_KEY;
      else process.env.OTP_ID_API_KEY = prevKey;
    }
  });
});
