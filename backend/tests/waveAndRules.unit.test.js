"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const db = require("../models");
const apiRoutes = require("../routes/api");
const { determineTargetShift } = require("../utils/deliveryWaveService");
const { validateForgotPassword, validateResetPassword } = require("../middleware/validators/authValidator");
const { validateOnlineCheckout } = require("../middleware/validators/orderValidator");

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

    // Cek User: 3 role (admin, user, kurir) & courier_status
    assert.deepEqual(db.User.rawAttributes.role.values, ["admin", "user", "kurir"]);
    assert.deepEqual(db.User.rawAttributes.courier_status.values, ["available", "on_delivery"]);

    // Cek Payment: tanpa CASH (hanya MIDTRANS, QRIS, COD)
    assert.deepEqual(db.Payment.rawAttributes.payment_method.values, ["MIDTRANS", "QRIS", "COD"]);

    // Cek PasswordResetToken & DeliveryBatch & Shipping & Medicine fields
    assert.ok(db.PasswordResetToken, "Model PasswordResetToken wajib ada");
    assert.ok(db.DeliveryBatch.rawAttributes.wave_number, "wave_number wajib ada");
    assert.equal(db.DeliveryBatch.rawAttributes.capacity.defaultValue, 15);
    assert.ok(db.Shipping.rawAttributes.route_order, "route_order wajib ada");
    assert.ok(db.Medicine.rawAttributes.is_non_prescription, "is_non_prescription wajib ada");
  });

  it("Menentukan target Shift 1 (07:00-11:00), Jeda/Shift 2 (11:00-16:00), dan Rollover Hari Berikutnya (>16:00)", () => {
    const shift1Morning = determineTargetShift(new Date(2026, 10, 12, 8, 30, 0));
    assert.equal(shift1Morning.deliveryDate, "2026-11-12");
    assert.equal(shift1Morning.batchNumber, 1);
    assert.equal(shift1Morning.startTime, "07:00");
    assert.equal(shift1Morning.endTime, "11:00");

    const breakTimeRoll = determineTargetShift(new Date(2026, 10, 12, 11, 45, 0));
    assert.equal(breakTimeRoll.deliveryDate, "2026-11-12");
    assert.equal(breakTimeRoll.batchNumber, 2);
    assert.equal(breakTimeRoll.startTime, "13:00");
    assert.equal(breakTimeRoll.endTime, "16:00");

    const shift2Afternoon = determineTargetShift(new Date(2026, 10, 12, 14, 15, 0));
    assert.equal(shift2Afternoon.deliveryDate, "2026-11-12");
    assert.equal(shift2Afternoon.batchNumber, 2);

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

    assert.ok(registered.some((r) => r.path === "/auth/forgot-password" && r.methods.includes("post")));
    assert.ok(registered.some((r) => r.path === "/auth/reset-password" && r.methods.includes("post")));
    assert.ok(registered.some((r) => r.path === "/medicines/expired-batches" && r.methods.includes("get")));
    assert.ok(registered.some((r) => r.path === "/shipping/courier-status" && r.methods.includes("put")));
    assert.ok(registered.some((r) => r.path === "/shipping/waves/:batchId/claim" && r.methods.includes("put")));
  });

  it("Validator auth & checkout menolak input tidak valid (CASH, password < 6, email kosong)", async () => {
    const r1 = await runMiddlewares(validateForgotPassword, { email: "bukan-email" });
    assert.equal(r1.passed, false);
    assert.equal(r1.res.statusCode, 400);

    const r2 = await runMiddlewares(validateResetPassword, { token: "abc", new_password: "123" });
    assert.equal(r2.passed, false);
    assert.equal(r2.res.statusCode, 400);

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

    // Mount smoke test
    const app = express();
    app.use("/api", apiRoutes);
    assert.ok(app);
  });
});
