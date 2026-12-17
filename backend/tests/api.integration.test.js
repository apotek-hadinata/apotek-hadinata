"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const app = require("../server");
const {
  sequelize,
  User,
  Category,
  Medicine,
  MedicineBatch,
  CartItem,
  Order,
  OrderItem,
  OrderItemBatch,
  OrderStatusHistory,
  Shipping,
  Payment,
  StockLog,
  ChatRoom,
  ChatMessage,
  Notification,
  SystemSetting,
  CustomerAddress,
} = require("../models");

const toIsoDate = (offsetDays) => {
  const d = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return d.toISOString().split("T")[0];
};

describe("Apotek Hadinata — End-to-End Integration Test Suite (6 Modul PRD)", () => {
  let server;
  let baseUrl;

  let adminToken;
  let courierToken;
  let tempUserToken;
  let tempUserId;

  let categoryId;
  let testMedicineId;
  let batchExpiredId;
  let batchNearId;
  let batchFarId;

  const createdOrderIds = [];
  const savedOrderHourSettings = [];
  const uniqueSuffix = Date.now();
  const tempUserEmail = `qa.capstone.${uniqueSuffix}@gmail.com`;

  const apiCall = async (path, { method = "GET", token, body } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, data: json };
  };

  before(async () => {
    await sequelize.authenticate();
    await User.update({ courier_status: "available" }, { where: { role: "kurir" } });
    // Buka jendela layanan sementara selama test berjalan agar test lulus di jam berapa pun (dikembalikan di after)
    for (const [key, tempVal] of [
      ["shift_1_start", "00:00"],
      ["order_cutoff_time", "23:59"],
    ]) {
      const existing = await SystemSetting.findOne({ where: { setting_key: key } });
      savedOrderHourSettings.push({ key, existed: Boolean(existing), value: existing?.setting_value });
      if (existing) {
        await existing.update({ setting_value: tempVal });
      } else {
        await SystemSetting.create({ setting_key: key, setting_value: tempVal });
      }
    }
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    // Bersihkan seluruh entitas sementara hasil pengujian agar database tetap bersih
    try {
      for (const ordId of createdOrderIds) {
        const items = await OrderItem.findAll({ where: { order_id: ordId } });
        for (const it of items) {
          await OrderItemBatch.destroy({ where: { order_item_id: it.id } });
        }
        await OrderItem.destroy({ where: { order_id: ordId } });
        await Shipping.destroy({ where: { order_id: ordId } });
        await Payment.destroy({ where: { order_id: ordId } });
        await OrderStatusHistory.destroy({ where: { order_id: ordId } }).catch(() => {});
        await Notification.destroy({ where: { order_id: ordId } }).catch(() => {});
        await Order.destroy({ where: { id: ordId } });
      }

      if (testMedicineId) {
        await StockLog.destroy({ where: { medicine_id: testMedicineId } });
        await CartItem.destroy({ where: { medicine_id: testMedicineId } });
        await MedicineBatch.destroy({ where: { medicine_id: testMedicineId } });
        await Medicine.destroy({ where: { id: testMedicineId } });
      }

      if (tempUserId) {
        const rooms = await ChatRoom.findAll({ where: { user_id: tempUserId } });
        for (const r of rooms) {
          await ChatMessage.destroy({ where: { room_id: r.id } });
        }
        await ChatRoom.destroy({ where: { user_id: tempUserId } });
        await CartItem.destroy({ where: { user_id: tempUserId } });
        await CustomerAddress.destroy({ where: { user_id: tempUserId } });
        await Notification.destroy({ where: { user_id: tempUserId } });
        await User.destroy({ where: { id: tempUserId } });
      }
      await User.update({ courier_status: "available" }, { where: { role: "kurir" } });
    } finally {
      for (const s of savedOrderHourSettings) {
        if (s.existed) {
          await SystemSetting.update({ setting_value: s.value }, { where: { setting_key: s.key } }).catch(() => {});
        } else {
          await SystemSetting.destroy({ where: { setting_key: s.key } }).catch(() => {});
        }
      }
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await sequelize.close();
    }
  });

  it("Modul 1: Autentikasi JWT, RBAC, Update Profil & Ganti Password berjalan aman", async () => {
    // 1. Login akun Admin & Kurir dari seeder
    const adminLogin = await apiCall("/auth/login", {
      method: "POST",
      body: { email: "apotekhadinata@gmail.com", password: "password123" },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, "admin");
    adminToken = adminLogin.data.token;

    const courierLogin = await apiCall("/auth/login", {
      method: "POST",
      body: { email: "kurir.apotekhadinata@gmail.com", password: "password123" },
    });
    assert.equal(courierLogin.status, 200);
    assert.equal(courierLogin.data.user.role, "kurir");
    courierToken = courierLogin.data.token;

    // 2. Registrasi akun pelanggan wajib melewati OTP WhatsApp
    const regWithoutOtp = await apiCall("/auth/register", {
      method: "POST",
      body: {
        name: "Pelanggan Uji Capstone",
        email: tempUserEmail,
        phone: "081234567891",
        password: "PasswordAwal@123",
        address: "Jl. Ahmad Yani No. 42, Sampit",
      },
    });
    assert.equal(regWithoutOtp.status, 400, "Registrasi tanpa otp_code wajib ditolak");

    const otpReq = await apiCall("/auth/register/request-otp", {
      method: "POST",
      body: { email: tempUserEmail, phone: "081234567891" },
    });
    assert.equal(otpReq.status, 200);
    assert.ok(otpReq.data.demo_otp, "demo_otp tersedia pada mode non-production");

    const regRes = await apiCall("/auth/register", {
      method: "POST",
      body: {
        name: "Pelanggan Uji Capstone",
        email: tempUserEmail,
        phone: "081234567891",
        password: "PasswordAwal@123",
        address: "Jl. Ahmad Yani No. 42, Sampit",
        otp_code: otpReq.data.demo_otp,
      },
    });
    assert.equal(regRes.status, 201);
    tempUserId = regRes.data.user.id;

    // 3. Login pelanggan uji coba
    const userLogin = await apiCall("/auth/login", {
      method: "POST",
      body: { email: tempUserEmail, password: "PasswordAwal@123" },
    });
    assert.equal(userLogin.status, 200);
    tempUserToken = userLogin.data.token;

    // 4. Update profil tetap mempertahankan role 'user' dan memperbarui alamat
    const updRes = await apiCall("/auth/profile", {
      method: "PUT",
      token: tempUserToken,
      body: {
        name: "Pelanggan Uji Terverifikasi",
        phone: "081299887766",
        address: "Jl. Jenderal Sudirman No. 20, Sampit",
      },
    });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.data.user.role, "user");
    assert.equal(updRes.data.user.phone, "081234567891");
    assert.equal(updRes.data.user.address, "Jl. Jenderal Sudirman No. 20, Sampit");

    // 5. Ganti password & verifikasi password lama ditolak
    const pwdRes = await apiCall("/auth/password", {
      method: "PUT",
      token: tempUserToken,
      body: {
        current_password: "PasswordAwal@123",
        new_password: "PasswordBaru@456",
      },
    });
    assert.equal(pwdRes.status, 200);

    const oldLogin = await apiCall("/auth/login", {
      method: "POST",
      body: { email: tempUserEmail, password: "PasswordAwal@123" },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await apiCall("/auth/login", {
      method: "POST",
      body: { email: tempUserEmail, password: "PasswordBaru@456" },
    });
    assert.equal(newLogin.status, 200);
    tempUserToken = newLogin.data.token;

    // 6. Proteksi RBAC: pelanggan dilarang mengakses endpoint khusus Admin/Kurir; Kurir dilarang update profil mandiri
    const forbiddenRes = await apiCall("/orders", { token: tempUserToken });
    assert.equal(forbiddenRes.status, 403);

    const forbiddenBatchesRes = await apiCall("/shipping/delivery-batches", { token: tempUserToken });
    assert.equal(forbiddenBatchesRes.status, 403, "Pelanggan tidak boleh mengintip daftar gelombang pengantaran");

    const courierChatBlocked = await apiCall("/chats/message", {
      method: "POST",
      token: courierToken,
      body: { room_id: 1, message: "Coba menyusup chat" },
    });
    assert.equal(courierChatBlocked.status, 403, "Kurir tidak boleh mengirim pesan ke live chat konsultasi");

    // 7. Validasi radius pengantaran (> 25 km) pada Buku Alamat (POST & PUT /addresses)
    const outOfRangeAddr = await apiCall("/addresses", {
      method: "POST",
      token: tempUserToken,
      body: {
        label: "Luar Kota",
        recipient_name: "Pelanggan Uji",
        recipient_phone: "081299887766",
        address: "Palangka Raya, Kalimantan Tengah",
        latitude: -2.2161,
        longitude: 113.9139,
      },
    });
    assert.equal(outOfRangeAddr.status, 400, "POST /addresses di luar jangkauan > 25 km wajib ditolak");

    const validAddr = await apiCall("/addresses", {
      method: "POST",
      token: tempUserToken,
      body: {
        label: "Rumah",
        recipient_name: "Pelanggan Uji",
        recipient_phone: "081299887766",
        address: "Jl. Ahmad Yani Sampit",
        latitude: -2.5332,
        longitude: 112.9561,
      },
    });
    assert.equal(validAddr.status, 201);

    const outOfRangeUpdate = await apiCall(`/addresses/${validAddr.data.data.id}`, {
      method: "PUT",
      token: tempUserToken,
      body: { latitude: -2.2161, longitude: 113.9139 },
    });
    assert.equal(outOfRangeUpdate.status, 400, "PUT /addresses/:id di luar jangkauan > 25 km wajib ditolak");

    const courierSelfProfileBlocked = await apiCall("/auth/profile", {
      method: "PUT",
      token: courierToken,
      body: { name: "Ubah Kurir" },
    });
    assert.equal(courierSelfProfileBlocked.status, 403);
  });

  it("Modul 2: Katalog Obat & Multi-Kloter Batch FEFO (Kedaluwarsa vs Dekat vs Jauh)", async () => {
    const cats = await Category.findAll({ limit: 1 });
    assert.ok(cats.length > 0, "Minimal 1 kategori obat tersedia di database");
    categoryId = cats[0].id;

    // Buat obat uji dengan harga Rp 15.000
    const medRes = await apiCall("/medicines", {
      method: "POST",
      token: adminToken,
      body: {
        category_id: categoryId,
        name: `Paracetamol Uji FEFO ${uniqueSuffix}`,
        desc: "Sediaan uji otomatis algoritma FEFO multi-batch",
        price: 15000,
        SKU_code: `SKU-QA-${uniqueSuffix}`,
      },
    });
    assert.equal(medRes.status, 201);
    testMedicineId = medRes.data.data.id;

    // Batch 1: API wajib menolak input batch baru yang sudah kedaluwarsa (-30 hari)
    const bExpRejected = await apiCall("/medicines/batches", {
      method: "POST",
      token: adminToken,
      body: {
        medicine_id: testMedicineId,
        batch_number: `B-EXP-${uniqueSuffix}`,
        expiry_date: toIsoDate(-30),
        stock: 40,
      },
    });
    assert.equal(bExpRejected.status, 400);

    // Simulasikan batch historis yang sudah melewati ED di database -> WAJIB DIABAIKAN FEFO!
    const bExp = await MedicineBatch.create({
      medicine_id: testMedicineId,
      batch_number: `B-EXP-${uniqueSuffix}`,
      expiry_date: toIsoDate(-30),
      stock: 40,
    });
    batchExpiredId = bExp.id;

    // Batch 2: ED DEKAT AMAN (+65 hari >= minimal input 60 hari, stok 3) -> PRIORITAS POTONG PERTAMA
    const bNear = await apiCall("/medicines/batches", {
      method: "POST",
      token: adminToken,
      body: {
        medicine_id: testMedicineId,
        batch_number: `B-NEAR-${uniqueSuffix}`,
        expiry_date: toIsoDate(65),
        stock: 3,
      },
    });
    assert.equal(bNear.status, 201);
    batchNearId = bNear.data.data.id;

    // Batch 3: ED JAUH (+240 hari, stok 10) -> PRIORITAS POTONG KEDUA
    const bFar = await apiCall("/medicines/batches", {
      method: "POST",
      token: adminToken,
      body: {
        medicine_id: testMedicineId,
        batch_number: `B-FAR-${uniqueSuffix}`,
        expiry_date: toIsoDate(240),
        stock: 10,
      },
    });
    assert.equal(bFar.status, 201);
    batchFarId = bFar.data.data.id;
  });

  it("Modul 3: Keranjang Belanja memblokir kuantitas di atas stok aktif non-kedaluwarsa (PRD NFR #3)", async () => {
    // Total stok aktif yang valid hanya 3 + 10 = 13 unit (40 unit kedaluwarsa tidak boleh dihitung!)
    const overStockRes = await apiCall("/cart", {
      method: "POST",
      token: tempUserToken,
      body: { medicine_id: testMedicineId, quantity: 20 },
    });
    assert.equal(overStockRes.status, 400);

    // Tambah 5 unit (valid <= 13 unit)
    const validCartRes = await apiCall("/cart", {
      method: "POST",
      token: tempUserToken,
      body: { medicine_id: testMedicineId, quantity: 5 },
    });
    assert.equal(validCartRes.status, 200);
    assert.equal(validCartRes.data.available_stock, 13);
  });

  it("Modul 4: Checkout Online memotong lintas-kloter sesuai urutan FEFO, mencatat Audit Log & Verifikasi Midtrans Lokal", async () => {
    // Cek duplikat medicine_id digabung sehingga tidak bisa menembus batas 10 unit kategori Obat
    const dupCapRes = await apiCall("/checkout/online", {
      method: "POST",
      token: tempUserToken,
      body: {
        items: [
          { medicine_id: testMedicineId, quantity: 6 },
          { medicine_id: testMedicineId, quantity: 6 },
        ],
        recipient_name: "Pelanggan Uji Duplikat",
        recipient_phone: "081299887766",
        shipping_address: "Jl. Jenderal Sudirman No. 20, Sampit",
        latitude: -2.5332,
        longitude: 112.9561,
        payment_method: "QRIS",
      },
    });
    assert.equal(dupCapRes.status, 400, "Duplikat medicine_id melebihi 10 unit wajib ditolak");

    // Checkout Online: walaupun client mengirim shipping_cost: 0, server wajib menghitung ongkir otoritatif
    const checkoutRes = await apiCall("/checkout/online", {
      method: "POST",
      token: tempUserToken,
      body: {
        items: [{ medicine_id: testMedicineId, quantity: 5 }],
        recipient_name: "Pelanggan Uji Terverifikasi",
        recipient_phone: "081299887766",
        shipping_address: "Jl. Jenderal Sudirman No. 20, Sampit",
        shipping_cost: 0,
        latitude: -2.5332,
        longitude: 112.9561,
        distance: 1.4,
        payment_method: "QRIS",
      },
    });
    assert.equal(checkoutRes.status, 201);
    assert.ok(checkoutRes.data.shipping_cost > 0, "Server tidak boleh mempercayai shipping_cost=0 dari client");
    const onlineOrderId = checkoutRes.data.order_id;
    const onlineOrderCode = checkoutRes.data.order_code;
    assert.match(onlineOrderCode, /^HDN-\d{6}-\d{4,}$/, "Checkout wajib menghasilkan order_code berformat HDN-YYMMDD-0001");
    createdOrderIds.push(onlineOrderId);

    // Item yang sudah dibeli wajib terhapus otomatis dari keranjang dalam transaksi checkout
    const remainingCart = await CartItem.count({
      where: { user_id: tempUserId, medicine_id: testMedicineId },
    });
    assert.equal(remainingCart, 0, "Keranjang untuk item yang sudah di-checkout wajib otomatis kosong di backend");

    // Verifikasi hasil reservasi FEFO di database untuk pembayaran Midtrans:
    // - Batch Expired tetap 40 (tidak tersentuh)
    // - Batch Near: stok reservasi 3
    // - Batch Far: stok reservasi 2
    const bExpDb = await MedicineBatch.findByPk(batchExpiredId);
    const bNearDb = await MedicineBatch.findByPk(batchNearId);
    const bFarDb = await MedicineBatch.findByPk(batchFarId);

    assert.equal(bExpDb.stock, 40);
    assert.equal(bNearDb.reserved_stock, 3);
    assert.equal(bFarDb.reserved_stock, 2);

    // Verifikasi OrderItemBatches mencatat alokasi ke 2 kloter tersebut & order_code konsisten
    const orderDetail = await apiCall(`/orders/${onlineOrderId}`, { token: tempUserToken });
    assert.equal(orderDetail.status, 200);
    assert.equal(orderDetail.data.data.order_code, onlineOrderCode);
    const allocated = orderDetail.data.data.OrderItems[0].OrderItemBatches;
    assert.equal(allocated.length, 2);

    // Verifikasi notifikasi pesanan memuat order_code
    const notifRes = await apiCall("/notifications", { token: tempUserToken });
    assert.equal(notifRes.status, 200);
    const orderNotif = (notifRes.data.data || []).find((n) => n.order_id === onlineOrderId);
    assert.ok(orderNotif && orderNotif.title.includes(onlineOrderCode), "Notifikasi pesanan harus memuat order_code");

    // Verifikasi pembayaran lokal tanpa ngrok (simulate_sandbox: true) -> status menjadi 'paid' & masuk antrean ACC Admin
    const verifyPay = await apiCall(`/orders/${onlineOrderId}/verify-payment`, {
      method: "POST",
      token: tempUserToken,
      body: { simulate_sandbox: true },
    });
    assert.equal(verifyPay.status, 200);
    assert.equal(verifyPay.data.payment_status, "paid");
    assert.equal(verifyPay.data.order_status, "paid");

    // Kunci pembatalan sepihak setelah pesanan lunas
    const blockedCancel = await apiCall(`/orders/${onlineOrderId}/cancel`, {
      method: "POST",
      token: tempUserToken,
      body: { cancel_reason: "Coba batal setelah lunas" },
    });
    assert.equal(blockedCancel.status, 400);

    // Admin ACC pesanan lunas -> masuk tahap 'processing' (sedang disiapkan Admin)
    const adminAccPaid = await apiCall(`/orders/${onlineOrderId}/status`, {
      method: "PUT",
      token: adminToken,
      body: { order_status: "processing" },
    });
    assert.equal(adminAccPaid.status, 200);
    assert.equal(adminAccPaid.data.data.order_status, "processing");
  });

  it("Modul 5: Logistik Kurir Internal (Siap Diantar -> Pickup -> Delivered) & Restock Otomatis bila Gagal Antar (Failed)", async () => {
    const firstOrderId = createdOrderIds[0];

    // 1. Kurir melihat pesanan yang masih 'processing', tetapi pickup wajib ditolak sebelum Admin klik 'ready_to_ship'
    const jobsRes = await apiCall("/shipping/jobs", { token: courierToken });
    assert.equal(jobsRes.status, 200);
    const targetJob = jobsRes.data.data.find((j) => j.order_id === firstOrderId);
    assert.ok(targetJob, "Pesanan muncul di daftar kurir");

    const blockedPickup = await apiCall(`/shipping/${targetJob.id}/pickup`, {
      method: "PUT",
      token: courierToken,
    });
    assert.equal(blockedPickup.status, 400);

    // Admin menandai pesanan selesai dikemas -> 'ready_to_ship'
    const readyRes = await apiCall(`/orders/${firstOrderId}/status`, {
      method: "PUT",
      token: adminToken,
      body: { order_status: "ready_to_ship" },
    });
    assert.equal(readyRes.status, 200);

    // 2. Kurir pickup paket -> status order berubah menjadi 'shipping'
    const pickupRes = await apiCall(`/shipping/${targetJob.id}/pickup`, {
      method: "PUT",
      token: courierToken,
    });
    assert.equal(pickupRes.status, 200);

    // 3. Kurir menyelesaikan pengantaran ('delivered') dengan foto bukti -> status order menjadi 'completed'
    const deliverRes = await apiCall(`/shipping/${targetJob.id}/status`, {
      method: "PUT",
      token: courierToken,
      body: {
        shipping_status: "delivered",
        recipient_received_by: "Pelanggan Uji E2E",
        proof_photo: "/uploads/deliveries/test-proof.jpg",
      },
    });
    assert.equal(deliverRes.status, 200);
    // Setelah paket terakhir selesai, kurir tetap 'on_delivery' (kembali ke apotek) sampai menekan 'Standby di Apotek'
    assert.equal(deliverRes.data.courier_status, "on_delivery");

    const completedOrd = await Order.findByPk(firstOrderId);
    assert.equal(completedOrd.order_status, "completed");

    // State machine: pesanan yang sudah 'completed' dilarang diubah balik ke 'processing'
    const invalidReopen = await apiCall(`/orders/${firstOrderId}/status`, {
      method: "PUT",
      token: adminToken,
      body: { order_status: "processing" },
    });
    assert.equal(invalidReopen.status, 400, "Pesanan selesai tidak boleh dibuka kembali menjadi processing");

    // Proteksi IDOR: pelanggan lain tidak boleh membaca GET /orders/:id milik pelanggan uji
    const budiLogin = await apiCall("/auth/login", {
      method: "POST",
      body: { email: "budi@gmail.com", password: "password123" },
    });
    if (budiLogin.status === 200 && budiLogin.data?.token) {
      const idorRes = await apiCall(`/orders/${firstOrderId}`, { token: budiLogin.data.token });
      assert.equal(idorRes.status, 403, "Pelanggan lain wajib ditolak saat mengakses detail pesanan orang lain");
    }

    // Kurir memastikan/memperbarui status kesiapan kembali ke Apotek ('available')
    const toggleRes = await apiCall("/shipping/courier-status", {
      method: "PUT",
      token: courierToken,
      body: { courier_status: "available" },
    });
    assert.equal(toggleRes.status, 200);

    // 4. Uji skenario GAGAL ANTAR ('failed') -> stok wajib kembali dari 8-2=6 menjadi 8!
    const secondCheckout = await apiCall("/checkout/online", {
      method: "POST",
      token: tempUserToken,
      body: {
        items: [{ medicine_id: testMedicineId, quantity: 2 }],
        recipient_name: "Pelanggan Uji Gagal Antar",
        recipient_phone: "081299887766",
        shipping_address: "Alamat Uji Gagal Kirim",
        shipping_cost: 8000,
        latitude: -2.5415,
        longitude: 112.9502,
        distance: 1.5,
        payment_method: "COD",
      },
    });
    assert.equal(secondCheckout.status, 201);
    const secondOrderId = secondCheckout.data.order_id;
    createdOrderIds.push(secondOrderId);

    const bFarAfterCheckout = await MedicineBatch.findByPk(batchFarId);
    assert.equal(bFarAfterCheckout.stock, 6);

    // Admin ACC pesanan COD -> 'processing', lalu tandai 'ready_to_ship'
    const accRes = await apiCall(`/orders/${secondOrderId}/status`, {
      method: "PUT",
      token: adminToken,
      body: { order_status: "processing" },
    });
    assert.equal(accRes.status, 200);

    const readyRes2 = await apiCall(`/orders/${secondOrderId}/status`, {
      method: "PUT",
      token: adminToken,
      body: { order_status: "ready_to_ship" },
    });
    assert.equal(readyRes2.status, 200);

    // Kurir pickup lalu lapor 'failed'
    const jobsRes2 = await apiCall("/shipping/jobs", { token: courierToken });
    const secondJob = jobsRes2.data.data.find((j) => j.order_id === secondOrderId);
    assert.ok(secondJob);

    await apiCall(`/shipping/${secondJob.id}/pickup`, { method: "PUT", token: courierToken });
    const failRes = await apiCall(`/shipping/${secondJob.id}/status`, {
      method: "PUT",
      token: courierToken,
      body: { shipping_status: "failed", failure_reason: "Alamat kosong" },
    });
    assert.equal(failRes.status, 200);

    // Sebelum konfirmasi Admin, stok belum dipulihkan
    const bFarBeforeConfirm = await MedicineBatch.findByPk(batchFarId);
    assert.equal(bFarBeforeConfirm.stock, 6);

    // Admin konfirmasi paket gagal kembali ke apotek -> stok Batch Far otomatis pulih menjadi 8 unit!
    const confirmReturnRes = await apiCall(`/orders/${secondOrderId}/confirm-return`, {
      method: "PUT",
      token: adminToken,
    });
    assert.equal(confirmReturnRes.status, 200);

    const bFarRestored = await MedicineBatch.findByPk(batchFarId);
    assert.equal(bFarRestored.stock, 8);
  });

  it("Modul 1B, 2B & Modul 6: Lupa/Reset Password, Inventory Kadaluwarsa, Penghapusan POS, & Live Chat", async () => {
    // 1. Pastikan endpoint POS offline sudah dihapus (404)
    const posRemoved = await apiCall("/checkout/offline", {
      method: "POST",
      token: adminToken,
      body: { customer_name: "Test", items: [] },
    });
    assert.equal(posRemoved.status, 404);

    // 2. Endpoint Inventory Kadaluwarsa khusus Admin
    const expBatchesRes = await apiCall("/medicines/expired-batches", { token: adminToken });
    assert.equal(expBatchesRes.status, 200);
    assert.ok(expBatchesRes.data.data.some((b) => b.id === batchExpiredId));

    // 3. Lupa & Reset Password wajib Nomor WhatsApp untuk seluruh 3 peran (Pelanggan, Admin & Kurir)
    const forgotEmailRejected = await apiCall("/auth/forgot-password", {
      method: "POST",
      body: { phone: "apotekhadinata@gmail.com" },
    });
    assert.equal(forgotEmailRejected.status, 400);

    const adminWrongPortal = await apiCall("/auth/forgot-password", {
      method: "POST",
      body: { phone: "081234567891", portal: "admin" },
    });
    assert.equal(adminWrongPortal.status, 403);

    const adminForgotRes = await apiCall("/auth/forgot-password", {
      method: "POST",
      body: { phone: "081390807472", portal: "admin" },
    });
    assert.equal(adminForgotRes.status, 200);

    const courierForgotRes = await apiCall("/auth/forgot-password", {
      method: "POST",
      body: { phone: "085729443310", portal: "kurir" },
    });
    assert.equal(courierForgotRes.status, 200);

    const forgotRes = await apiCall("/auth/forgot-password", {
      method: "POST",
      body: { phone: "081234567891", portal: "pelanggan" },
    });
    assert.equal(forgotRes.status, 200);
    if (forgotRes.data.reset_token) {
      const verifyOtpRes = await apiCall("/auth/verify-reset-otp", {
        method: "POST",
        body: { phone: "081234567891", token: forgotRes.data.reset_token },
      });
      assert.equal(verifyOtpRes.status, 200);

      const resetRes = await apiCall("/auth/reset-password", {
        method: "POST",
        body: { phone: "081234567891", token: forgotRes.data.reset_token, new_password: "PasswordReset@999" },
      });
      assert.equal(resetRes.status, 200);
    }

    // 4. Konsultasi Live Chat dua arah Pelanggan <-> Admin Apotek
    const userMsg = await apiCall("/chats/message", {
      method: "POST",
      token: tempUserToken,
      body: { message: "Siang Apt, dosis Paracetamol dewasa berapa kali sehari?" },
    });
    assert.equal(userMsg.status, 201);
    const chatRoomId = userMsg.data.data.room_id || userMsg.data.data.chat_room_id;

    const adminReply = await apiCall("/chats/message", {
      method: "POST",
      token: adminToken,
      body: {
        chat_room_id: chatRoomId,
        message: "Selamat siang, dosis dewasa 3x sehari 1 tablet sesudah makan.",
      },
    });
    assert.equal(adminReply.status, 201);

    const historyRes = await apiCall("/chats/history", { token: tempUserToken });
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.data.data.length, 2);
  });
});
