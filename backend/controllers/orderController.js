"use strict";
const {
  Order,
  OrderItem,
  OrderItemBatch,
  CartItem,
  StockLog,
  Medicine,
  MedicineBatch,
  Category,
  Payment,
  Shipping,
  DeliveryBatch,
  User,
  Notification,
  OrderStatusHistory,
  sequelize,
} = require("../models");
const snap = require("../config/midtrans");
const { restockOrderFefo, finalizeReservedOrderStock } = require("../utils/fefoRestock");
const { recordActivityLog } = require("../utils/activityLogger");
const { checkAndNotifyInventoryAlerts } = require("../utils/inventoryAlerts");
const {
  loadWaveSettings,
  isWithinOrderingHours,
  getCourierAvailabilitySummary,
  getShiftAvailability,
  evaluateWavesDispatchState,
  assignOrderToDeliveryWave,
  releaseExpiredMidtransOrders,
} = require("../utils/deliveryWaveService");
const { isBatchSafeForOnlineSale } = require("../utils/expiryHelper");
const { calculateShippingEstimate } = require("../utils/shippingCalculator");
const { buildOrderCode, getOrderCode } = require("../utils/orderCode");

const serializeOrder = (orderInstance, { isCustomerView = false } = {}) => {
  const plain = orderInstance.toJSON ? orderInstance.toJSON() : { ...orderInstance };
  if (isCustomerView && plain.Shipping?.admin) {
    const { phone: _hiddenCourierPhone, ...safeCourier } = plain.Shipping.admin;
    plain.Shipping = { ...plain.Shipping, admin: safeCourier };
  }
  return {
    ...plain,
    order_code: plain.order_code || getOrderCode(plain),
    User: plain.customer || plain.User || null,
    OrderItems: plain.items || plain.OrderItems || [],
  };
};

exports.serializeOrder = serializeOrder;

const isBatchValidForDispense = (batch) => {
  return isBatchSafeForOnlineSale(batch);
};

const isObatPurchaseCapped = (categoryName) => /\bobat\b/i.test(String(categoryName || ""));

const createSafeNotifications = async (records) => {
  try {
    if (Array.isArray(records) && records.length > 0) {
      await Notification.bulkCreate(records);
    }
  } catch (err) {
    console.warn("Notification warning:", err.message);
  }
};

const isRealMidtransConfigured = () => {
  const key = String(process.env.MIDTRANS_SERVER_KEY || "").trim();
  return Boolean(key) && !key.toLowerCase().includes("placeholder") && !key.toLowerCase().includes("sample");
};

const isCodOrder = (order, payment = null) => {
  const pay = payment || (order?.Payments && order.Payments[0]) || null;
  if (!pay) return false;
  if (pay.transaction_reference?.startsWith("COD-")) return true;
  if (pay.payment_method === "COD") return true;
  if (pay.raw_response) {
    try {
      const parsed = JSON.parse(pay.raw_response);
      if (parsed.method === "COD") return true;
    } catch {
      // ignore JSON parse error
    }
  }
  return false;
};

const markMidtransOrderPaid = async ({
  order,
  payment,
  rawStatusPayload = null,
  midtransStatusLabel = "settlement",
  actorId = null,
  historyNote = "Pembayaran Non-Tunai Midtrans otomatis terverifikasi LUNAS; menunggu ACC Admin",
}) => {
  const prevStatus = order.order_status;
  await finalizeReservedOrderStock({ orderId: order.id });

  const nextOrderStatus =
    order.order_status === "pending" || order.order_status === "pending_payment"
      ? "paid"
      : order.order_status;

  await order.update({
    payment_status: "paid",
    order_status: nextOrderStatus,
  });

  await payment.update({
    payment_status: "success",
    raw_response: JSON.stringify(rawStatusPayload || { status: midtransStatusLabel }),
  });

  await OrderStatusHistory.create({
    order_id: order.id,
    changed_by: actorId || order.user_id,
    old_status: prevStatus,
    new_status: nextOrderStatus,
    notes: historyNote,
  }).catch(() => {});

  const orderCode = getOrderCode(order);
  const admins = await User.findAll({ where: { role: "admin" }, attributes: ["id"] });
  await createSafeNotifications([
    {
      user_id: order.user_id,
      title: `Pembayaran Lunas · ${orderCode}`,
      message: `Pembayaran pesanan ${orderCode} telah otomatis terverifikasi lunas dan segera dikonfirmasi oleh apotek.`,
      type: "order_status",
      order_id: order.id,
    },
    ...admins.map((a) => ({
      user_id: a.id,
      title: `Pembayaran Lunas · ${orderCode}`,
      message: `Pembayaran pesanan ${orderCode} telah lunas otomatis dan siap disiapkan.`,
      type: "order_status",
      order_id: order.id,
    })),
  ]);

  return nextOrderStatus;
};

const syncSingleMidtransOrder = async (order, actorId = null) => {
  if (!order || order.payment_status === "paid") return false;
  const payment = order.Payments && order.Payments[0];
  if (!payment || isCodOrder(order, payment)) return false;
  if (!payment.transaction_reference || payment.qr_string?.includes("simulated-order-")) return false;
  if (!isRealMidtransConfigured()) return false;

  try {
    const statusResponse = await snap.transaction.status(payment.transaction_reference);
    const txStatus = statusResponse?.transaction_status;
    const fraudStatus = statusResponse?.fraud_status;

    if ((txStatus === "settlement" || txStatus === "capture") && fraudStatus !== "challenge") {
      await markMidtransOrderPaid({
        order,
        payment,
        rawStatusPayload: statusResponse,
        midtransStatusLabel: txStatus,
        actorId,
      });
      return true;
    }

    if (txStatus === "cancel" || txStatus === "deny" || txStatus === "expire") {
      const wasActive =
        order.order_status !== "cancelled" &&
        order.order_status !== "expired" &&
        order.order_status !== "completed";
      const isExpire = txStatus === "expire";

      await order.update({
        payment_status: isExpire ? "expired" : "failed",
        order_status: isExpire ? "expired" : "cancelled",
      });
      await payment.update({
        payment_status: isExpire ? "expired" : "failed",
        raw_response: JSON.stringify(statusResponse),
      });

      if (wasActive) {
        await restockOrderFefo({
          orderId: order.id,
          releaseReserved: true,
          notePrefix: `Restock sinkronisasi otomatis Midtrans (${txStatus})`,
        });
      }
      return true;
    }
  } catch {
    // Midtrans belum mencatat transaksi atau jaringan sementara tidak terjangkau
  }
  return false;
};

const syncPendingMidtransOrders = async (extraWhere = {}, actorId = null) => {
  if (!isRealMidtransConfigured()) return 0;
  const pendingOrders = await Order.findAll({
    where: {
      ...extraWhere,
      order_status: ["pending_payment", "pending"],
      payment_status: "unpaid",
    },
    include: [{ model: Payment }],
    limit: 20,
    order: [["createdAt", "DESC"]],
  });

  if (!pendingOrders.length) return 0;
  const results = await Promise.allSettled(
    pendingOrders.map((ord) => syncSingleMidtransOrder(ord, actorId))
  );
  return results.filter((r) => r.status === "fulfilled" && r.value === true).length;
};

exports.syncPendingMidtransOrders = syncPendingMidtransOrders;

const recordFefoStockLogsSafe = async ({
  batchAllocations,
  actorId,
  notePrefix,
  activityType = "stock_out",
}) => {
  try {
    for (const alloc of batchAllocations) {
      await StockLog.create({
        medicine_id: alloc.medicineId,
        batch_id: alloc.batchId,
        admin_id: actorId || null,
        activity_type: activityType,
        quantity: alloc.deductedQty,
        stock_before: alloc.stockBefore,
        stock_after: alloc.stockAfter,
        notes: `${notePrefix} — Kloter ${alloc.batchNumber} (ED: ${alloc.expiryDate})`,
      });
    }
  } catch (err) {
    console.warn("FEFO audit log warning:", err.message);
  }
};

// ==========================================
// 1. CHECKOUT ONLINE (NON-TUNAI MIDTRANS 30 MENIT & COD)
// ==========================================
exports.createOnlineOrder = async (req, res, next) => {
  await releaseExpiredMidtransOrders().catch(() => {});
  const t = await sequelize.transaction();
  try {
    const userId = req.user.id;
    const {
      items,
      shipping_cost,
      shipping_address,
      longitude,
      latitude,
      distance,
      recipient_name,
      recipient_phone,
      payment_method,
      payment_bank,
      preferred_shift,
      preferred_delivery_date,
    } = req.body;

    if (payment_method === "CASH") {
      await t.rollback();
      return res.status(400).json({
        message: "Metode CASH POS tidak tersedia. Gunakan Non-Tunai Midtrans atau COD.",
      });
    }

    const isCod = payment_method === "COD";
    const chosenMethod = isCod ? "COD" : payment_method === "QRIS" ? "QRIS" : "MIDTRANS";
    const VALID_BANKS = {
      BRI: { enabled: ["bri_va"], label: "Transfer Bank (BRI VA)", sim: "VA_BRI" },
      BNI: { enabled: ["bni_va"], label: "Transfer Bank (BNI VA)", sim: "VA_BNI" },
      BCA: { enabled: ["bca_va"], label: "Transfer Bank (BCA VA)", sim: "VA_BCA" },
      MANDIRI: { enabled: ["echannel"], label: "Transfer Bank (Mandiri)", sim: "VA_MANDIRI" },
      PERMATA: { enabled: ["permata_va"], label: "Transfer Bank (Permata VA)", sim: "VA_PERMATA" },
    };
    const bankCode =
      chosenMethod === "MIDTRANS" && VALID_BANKS[String(payment_bank || "").toUpperCase()]
        ? String(payment_bank).toUpperCase()
        : null;
    const bankMeta = bankCode ? VALID_BANKS[bankCode] : null;

    const waveCfg = await loadWaveSettings(t);
    const maxDistanceKm = waveCfg.maxDeliveryDistanceKm || 25;

    const hourState = isWithinOrderingHours(new Date(), waveCfg);
    if (!hourState.isOrderingOpen) {
      await t.rollback();
      return res.status(400).json({
        message: `Pemesanan sedang tutup di luar jam layanan (${hourState.windowLabel}). Silakan pesan kembali saat apotek buka.`,
      });
    }

    const paymentDeadline = isCod
      ? null
      : new Date(Date.now() + waveCfg.midtransDeadlineMinutes * 60 * 1000);

    const buyer = await User.findByPk(userId, { transaction: t });
    if (isCod && buyer?.cod_blocked) {
      await t.rollback();
      return res.status(403).json({
        message: "Metode pembayaran COD sedang diblokir untuk akun Anda. Silakan gunakan pembayaran Midtrans Non-Tunai.",
      });
    }

    let totalItemsPrice = 0;
    const orderItemsData = [];
    const batchUpdates = [];

    // Gabungkan duplikat medicine_id & urutkan agar batas 10 unit, pemotongan FEFO, dan LOCK.UPDATE konsisten
    const mergedItemsMap = new Map();
    for (const rawItem of items) {
      const medId = Number(rawItem?.medicine_id);
      const qty = parseInt(rawItem?.quantity, 10);
      if (!Number.isInteger(medId) || medId <= 0 || !Number.isInteger(qty) || qty < 1) {
        await t.rollback();
        return res.status(400).json({ message: "Item pesanan atau kuantitas tidak valid." });
      }
      mergedItemsMap.set(medId, (mergedItemsMap.get(medId) || 0) + qty);
    }
    const orderedItems = [...mergedItemsMap.entries()]
      .map(([medicine_id, quantity]) => ({ medicine_id, quantity }))
      .sort((a, b) => a.medicine_id - b.medicine_id);

    for (const item of orderedItems) {
      const medicine = await Medicine.findByPk(item.medicine_id, {
        include: [{ model: Category, attributes: ["id", "name"] }],
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!medicine) {
        await t.rollback();
        return res.status(404).json({ message: `Obat dengan ID ${item.medicine_id} tidak ditemukan` });
      }

      if (medicine.is_active === false || medicine.is_non_prescription === false) {
        await t.rollback();
        return res.status(400).json({
          message: `Produk ${medicine.name} tidak tersedia untuk pemesanan online.`,
        });
      }

      if (medicine.status === "out of stock") {
        await t.rollback();
        return res.status(400).json({
          message: `Produk ${medicine.name} sedang nonaktif atau stoknya habis.`,
        });
      }

      if (isObatPurchaseCapped(medicine.Category?.name) && Number(item.quantity) > 10) {
        await t.rollback();
        return res.status(400).json({
          message: `Batas maksimal pembelian untuk ${medicine.name} adalah 10 unit (kategori obat).`,
        });
      }

      const lockedBatches = await MedicineBatch.findAll({
        where: { medicine_id: medicine.id },
        order: [
          ["expiry_date", "ASC"],
          ["id", "ASC"],
        ],
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      const itemSubtotal = medicine.price * item.quantity;
      totalItemsPrice += itemSubtotal;

      orderItemsData.push({
        medicine_id: medicine.id,
        medicine_name: medicine.name,
        SKU_code: medicine.SKU_code || `MED-${medicine.id}`,
        quantity: item.quantity,
        price_at_purchase: medicine.price,
        subtotal: itemSubtotal,
      });

      // FEFO: potong stok dengan tanggal kedaluwarsa terdekat lebih dulu
      let remainingQtyToDeduct = item.quantity;
      const sortedBatches = lockedBatches.filter((b) => isBatchValidForDispense(b));

      for (const batch of sortedBatches) {
        if (remainingQtyToDeduct <= 0) break;

        const stockBefore = batch.stock;
        const deductedQty = Math.min(stockBefore, remainingQtyToDeduct);
        const newStock = stockBefore - deductedQty;

        batchUpdates.push({
          batch,
          newStock,
          medicineId: medicine.id,
          batchId: batch.id,
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          deductedQty,
          stockBefore,
          stockAfter: newStock,
        });

        remainingQtyToDeduct -= deductedQty;
      }

      if (remainingQtyToDeduct > 0) {
        await t.rollback();
        return res.status(400).json({ message: `Stok obat ${medicine.name} tidak mencukupi!` });
      }
    }

    // Eksekusi pemotongan stok (+ tahan reserved_stock 30 menit bila Midtrans)
    for (const update of batchUpdates) {
      const fields = { stock: update.newStock };
      if (!isCod) {
        fields.reserved_stock = (update.batch.reserved_stock || 0) + update.deductedQty;
      }
      await update.batch.update(fields, { transaction: t });
    }

    const hasDestinationCoords =
      latitude !== undefined &&
      latitude !== null &&
      longitude !== undefined &&
      longitude !== null &&
      Number.isFinite(Number(latitude)) &&
      Number.isFinite(Number(longitude));

    const shippingEstimate = await calculateShippingEstimate({
      latitude: hasDestinationCoords ? Number(latitude) : undefined,
      longitude: hasDestinationCoords ? Number(longitude) : undefined,
      subtotal: totalItemsPrice,
      transaction: t,
    });

    const authoritativeDistance = hasDestinationCoords
      ? shippingEstimate.distance_km
      : Number(distance || shippingEstimate.distance_km || 0);

    if (authoritativeDistance > maxDistanceKm) {
      await t.rollback();
      return res.status(400).json({
        message: `Jarak tempuh jalan (${authoritativeDistance} km) melebihi batas pengantaran maksimal ${maxDistanceKm} km dari Apotek Hadinata Sampit.`,
      });
    }

    // Selalu gunakan ongkir otoritatif hasil kalkulasi server (abaikan shipping_cost dari client)
    const authoritativeShippingCost = shippingEstimate.shipping_cost;

    const totalPayment = totalItemsPrice + authoritativeShippingCost;
    const codMaxAmount = waveCfg.codMaxAmount || 200000;
    if (isCod && totalPayment > codMaxAmount) {
      await t.rollback();
      return res.status(400).json({
        message: `Pembayaran COD hanya tersedia untuk total pesanan maksimal Rp ${codMaxAmount.toLocaleString("id-ID")}. Silakan gunakan pembayaran Midtrans Non-Tunai.`,
      });
    }

    const newOrder = await Order.create(
      {
        user_id: userId,
        total_items_price: totalItemsPrice,
        shipping_cost: authoritativeShippingCost,
        total_payment: totalPayment,
        order_status: isCod ? "pending" : "pending_payment",
        payment_status: "unpaid",
        payment_deadline: paymentDeadline,
        recipient_name: recipient_name || buyer?.name || "Pelanggan",
        recipient_phone: recipient_phone || buyer?.phone || "-",
        shipping_address,
      },
      { transaction: t }
    );

    const orderCode = buildOrderCode(newOrder.id, newOrder.createdAt);
    await newOrder.update({ order_code: orderCode }, { transaction: t });

    const createdItems = [];
    for (const item of orderItemsData) {
      const created = await OrderItem.create({ ...item, order_id: newOrder.id }, { transaction: t });
      createdItems.push(created);
    }

    // Catat alokasi stok per item di dalam transaksi agar tidak bisa dihapus admin saat checkout berjalan
    const itemByMedId = {};
    for (const ci of createdItems) {
      if (!itemByMedId[ci.medicine_id]) itemByMedId[ci.medicine_id] = ci;
    }
    for (const alloc of batchUpdates) {
      const targetOrderItem = itemByMedId[alloc.medicineId];
      if (targetOrderItem) {
        await OrderItemBatch.create(
          {
            order_item_id: targetOrderItem.id,
            batch_id: alloc.batchId,
            quantity: alloc.deductedQty,
          },
          { transaction: t }
        );
      }
    }

    const parsedShift =
      preferred_shift === 1 || preferred_shift === "1" || preferred_shift === 2 || preferred_shift === "2"
        ? Number(preferred_shift)
        : null;

    if (parsedShift) {
      const avail = await getShiftAvailability({ transaction: t });
      const shiftSlot = parsedShift === 1 ? avail.shift_1 : avail.shift_2;
      if (!shiftSlot.enabled) {
        await t.rollback();
        return res.status(400).json({
          message: `Maaf, jadwal pengantaran Shift ${parsedShift} sedang ditutup oleh Admin Apotek.`,
        });
      }
      if (shiftSlot.time_passed) {
        await t.rollback();
        return res.status(400).json({
          message: `Maaf, jam pengantaran Shift ${parsedShift} hari ini sudah berakhir. Silakan pilih Shift 2.`,
        });
      }
      if (shiftSlot.is_full) {
        await t.rollback();
        return res.status(400).json({
          message: `Maaf, kuota Shift ${parsedShift} (${shiftSlot.used}/${avail.quota} pesanan) sudah penuh. Pilih Shift lain atau tunggu Admin membuka/menambah kuota Shift.`,
        });
      }
    }
    const validDeliveryDate =
      preferred_delivery_date && /^\d{4}-\d{2}-\d{2}$/.test(String(preferred_delivery_date).slice(0, 10))
        ? String(preferred_delivery_date).slice(0, 10)
        : null;

    await Shipping.create(
      {
        order_id: newOrder.id,
        preferred_shift: parsedShift,
        delivery_date: validDeliveryDate,
        distance: authoritativeDistance,
        shipping_address,
        longitude: longitude ?? shippingEstimate.origin.longitude,
        latitude: latitude ?? shippingEstimate.origin.latitude,
        shipping_status: "pending",
      },
      { transaction: t }
    );

    const prefix = isCod ? "COD" : "ORDER";
    const transactionId = `${prefix}-${newOrder.id}-${Date.now()}`;
    let redirectUrl = null;
    let snapToken = null;

    if (!isCod) {
      try {
        const midtransParams = {
          transaction_details: {
            order_id: transactionId,
            gross_amount: totalPayment,
          },
          customer_details: {
            first_name: recipient_name || buyer?.name || "Pelanggan",
            email: buyer?.email,
            phone: recipient_phone || buyer?.phone,
          },
          expiry: {
            unit: "minutes",
            duration: waveCfg.midtransDeadlineMinutes,
          },
          callbacks: {
            finish: `${(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "")}/orders`,
          },
          enabled_payments:
            chosenMethod === "QRIS"
              ? ["other_qris", "gopay", "shopeepay"]
              : bankMeta
              ? bankMeta.enabled
              : ["bca_va", "bni_va", "bri_va", "echannel", "permata_va", "other_va"],
        };
        let midtransTx;
        try {
          midtransTx = await snap.createTransaction(midtransParams);
        } catch (channelErr) {
          // Fallback jika kanal enabled_payments tertentu belum aktif di Midtrans Sandbox
          const { enabled_payments: _ignored, ...fallbackParams } = midtransParams;
          midtransTx = await snap.createTransaction(fallbackParams);
          console.warn("Midtrans enabled_payments fallback used:", channelErr.message);
        }
        redirectUrl = midtransTx.redirect_url;
        snapToken = midtransTx.token || null;
      } catch (midtransError) {
        console.warn("Midtrans notice (using simulated checkout url):", midtransError.message);
        redirectUrl = `https://app.sandbox.midtrans.com/snap/v2/vtweb/simulated-order-${newOrder.id}`;
      }
    }

    await Payment.create(
      {
        order_id: newOrder.id,
        payment_method: chosenMethod,
        amount: totalPayment,
        payment_status: "pending",
        payment_deadline: paymentDeadline,
        transaction_reference: transactionId,
        qr_string: redirectUrl,
        raw_response: JSON.stringify({
          method: chosenMethod,
          bank: bankCode,
          selected_channel: isCod ? null : chosenMethod === "QRIS" ? "QRIS" : bankMeta?.sim || null,
          snap_token: snapToken,
          channel: isCod
            ? "COD (Bayar di Tempat)"
            : chosenMethod === "QRIS"
            ? "QRIS"
            : bankMeta?.label || "Transfer Bank",
        }),
      },
      { transaction: t }
    );

    await OrderStatusHistory.create(
      {
        order_id: newOrder.id,
        changed_by: userId,
        old_status: null,
        new_status: isCod ? "pending" : "pending_payment",
        notes: isCod
          ? "Pesanan COD dibuat, menunggu ACC Admin"
          : `Tagihan Midtrans dibuat (batas bayar ${waveCfg.midtransDeadlineMinutes} menit)`,
      },
      { transaction: t }
    ).catch(() => {});

    // Hapus item yang berhasil di-checkout dari keranjang pelanggan secara atomik dalam transaksi yang sama
    await CartItem.destroy({
      where: {
        user_id: userId,
        medicine_id: orderedItems.map((it) => it.medicine_id),
      },
      transaction: t,
    });

    await t.commit();

    await recordFefoStockLogsSafe({
      batchAllocations: batchUpdates,
      actorId: null,
      activityType: isCod ? "stock_out" : "reservation",
      notePrefix: isCod
        ? `Pemotongan FEFO Pesanan COD ${orderCode}`
        : `Penahanan stok FEFO (30 menit) Pesanan Midtrans ${orderCode}`,
    });

    const admins = await User.findAll({ where: { role: "admin" }, attributes: ["id"] });
    const notifPayloads = [
      {
        user_id: userId,
        title: `Pesanan Dibuat · ${orderCode}`,
        message: isCod
          ? `Pesanan COD ${orderCode} sebesar Rp ${totalPayment.toLocaleString("id-ID")} menunggu konfirmasi dari apotek.`
          : `Selesaikan pembayaran ${chosenMethod === "QRIS" ? "QRIS" : bankMeta?.label || "Transfer Bank"} untuk ${orderCode} sebesar Rp ${totalPayment.toLocaleString("id-ID")} dalam ${waveCfg.midtransDeadlineMinutes} menit sebelum stok dilepas.`,
        type: "order_status",
        order_id: newOrder.id,
      },
      ...admins.map((adm) => ({
        user_id: adm.id,
        title: `Pesanan Baru · ${orderCode}`,
        message: `${recipient_name || buyer?.name || "Pelanggan"} membuat pesanan ${orderCode} (${isCod ? "COD" : chosenMethod === "QRIS" ? "QRIS" : bankMeta?.label || "Transfer Bank"}) senilai Rp ${totalPayment.toLocaleString("id-ID")}.`,
        type: "new_order",
        order_id: newOrder.id,
      })),
    ];
    await createSafeNotifications(notifPayloads);

    items.forEach((it) => checkAndNotifyInventoryAlerts(it.medicine_id));

    return res.status(201).json({
      status: "success",
      message: "Order online berhasil dibuat",
      order_id: newOrder.id,
      order_code: orderCode,
      payment_method: chosenMethod,
      payment_deadline: paymentDeadline,
      preferred_shift: parsedShift,
      delivery_date: validDeliveryDate,
      shipping_cost: authoritativeShippingCost,
      total_payment: totalPayment,
      distance_km: authoritativeDistance,
      duration_minutes: shippingEstimate.duration_minutes,
      distance_source: shippingEstimate.source,
      redirect_url: redirectUrl,
      snap_token: snapToken,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// ==========================================
// 2. VERIFIKASI PEMBAYARAN MIDTRANS (DAN CEK BATAS 30 MENIT)
// ==========================================
exports.verifyOrderPayment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const simulateSandbox = Boolean(req.body?.simulate_sandbox);

    await releaseExpiredMidtransOrders().catch(() => {});

    const order = await Order.findByPk(id, {
      include: [{ model: Payment }],
    });

    if (!order) {
      return res.status(404).json({ message: "Data pesanan tidak ditemukan" });
    }

    if (req.user.role !== "admin" && order.user_id !== req.user.id) {
      return res.status(403).json({ message: "Anda tidak memiliki akses ke pesanan ini" });
    }

    if (order.order_status === "expired" || order.payment_status === "expired") {
      return res.status(200).json({
        status: "expired",
        payment_status: "expired",
        order_status: "expired",
        message: "Batas waktu pembayaran Midtrans (30 menit) telah habis. Stok telah dikembalikan ke apotek.",
      });
    }

    if (order.payment_status === "paid") {
      return res.status(200).json({
        status: "success",
        payment_status: "paid",
        order_status: order.order_status,
        message: "Pembayaran pesanan ini sudah terkonfirmasi LUNAS.",
      });
    }

    const payment = order.Payments && order.Payments[0];
    if (!payment) {
      return res.status(404).json({ message: "Catatan pembayaran tidak ditemukan untuk pesanan ini" });
    }

    if (payment.transaction_reference?.startsWith("COD-")) {
      return res.status(200).json({
        status: "success",
        payment_status: order.payment_status,
        order_status: order.order_status,
        message: "Pesanan COD dibayar tunai kepada kurir saat obat tiba di tujuan.",
      });
    }

    let settled = false;
    let midtransStatusLabel = "pending";
    let rawStatusPayload = null;

    try {
      const statusResponse = await snap.transaction.status(payment.transaction_reference);
      rawStatusPayload = statusResponse;
      midtransStatusLabel = statusResponse.transaction_status;

      if (
        statusResponse.transaction_status === "settlement" ||
        statusResponse.transaction_status === "capture"
      ) {
        settled = true;
      } else if (
        statusResponse.transaction_status === "cancel" ||
        statusResponse.transaction_status === "deny" ||
        statusResponse.transaction_status === "expire"
      ) {
        const wasActive =
          order.order_status !== "cancelled" &&
          order.order_status !== "expired" &&
          order.order_status !== "completed";
        const isExpire = statusResponse.transaction_status === "expire";

        await order.update({
          payment_status: isExpire ? "expired" : "failed",
          order_status: isExpire ? "expired" : "cancelled",
        });
        await payment.update({
          payment_status: isExpire ? "expired" : "failed",
          raw_response: JSON.stringify(statusResponse),
        });

        if (wasActive) {
          await restockOrderFefo({
            orderId: order.id,
            releaseReserved: true,
            notePrefix: `Restock verifikasi Midtrans (${midtransStatusLabel})`,
          });
        }

        return res.status(200).json({
          status: isExpire ? "expired" : "failed",
          payment_status: isExpire ? "expired" : "failed",
          order_status: isExpire ? "expired" : "cancelled",
          midtrans_status: midtransStatusLabel,
          message: `Transaksi Midtrans berstatus ${midtransStatusLabel}. Alokasi stok tertahan telah dikembalikan.`,
        });
      }
    } catch (midErr) {
      const isSimulatedOrder = payment.qr_string?.includes("simulated-order-");
      if ((isSimulatedOrder || simulateSandbox) && process.env.NODE_ENV !== "production") {
        settled = true;
        midtransStatusLabel = "sandbox_settlement";
        rawStatusPayload = {
          mode: "LOCAL_SANDBOX_VERIFICATION",
          selected_channel: req.body?.channel || (payment.payment_method === "QRIS" ? "QRIS" : "VA_BCA"),
          verified_at: new Date().toISOString(),
          note: midErr.message,
        };
      }
    }

    if (!settled && simulateSandbox && process.env.NODE_ENV !== "production") {
      settled = true;
      midtransStatusLabel = "sandbox_settlement";
      rawStatusPayload = {
        mode: "LOCAL_SANDBOX_SIMULATION",
        selected_channel: req.body?.channel || (payment.payment_method === "QRIS" ? "QRIS" : "VA_BCA"),
        verified_at: new Date().toISOString(),
      };
    }

    if (settled) {
      const nextOrderStatus = await markMidtransOrderPaid({
        order,
        payment,
        rawStatusPayload,
        midtransStatusLabel,
        actorId: req.user.id,
        historyNote: "Pembayaran Non-Tunai Midtrans terverifikasi LUNAS otomatis; menunggu ACC Admin",
      });

      return res.status(200).json({
        status: "success",
        payment_status: "paid",
        order_status: nextOrderStatus,
        midtrans_status: midtransStatusLabel,
        message: "Pembayaran otomatis terverifikasi lunas dan segera dikonfirmasi oleh apotek.",
      });
    }

    return res.status(200).json({
      status: "pending",
      payment_status: order.payment_status,
      order_status: order.order_status,
      midtrans_status: midtransStatusLabel,
      message: "Status Midtrans masih menunggu pembayaran sebelum batas waktu 30 menit berakhir.",
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// 3. MONITORING DATA & DAFTAR RIWAYAT
// ==========================================
const orderIncludes = [
  { model: User, as: "customer", attributes: ["id", "name", "email", "phone", "address"] },
  { model: User, as: "handled_by", attributes: ["id", "name", "email"] },
  {
    model: OrderItem,
    as: "items",
    include: [
      { model: Medicine, attributes: ["id", "name", "price", "SKU_code", "image"] },
      {
        model: OrderItemBatch,
        include: [{ model: MedicineBatch, attributes: ["id", "batch_number", "expiry_date"] }],
      },
    ],
  },
  {
    model: Shipping,
    include: [
      { model: User, as: "admin", attributes: ["id", "name", "phone", "role", "courier_status", "license_plate"] },
      { model: DeliveryBatch, as: "deliveryBatch" },
    ],
  },
  { model: Payment },
  { model: OrderStatusHistory },
];

exports.getAllOrders = async (req, res, next) => {
  try {
    await releaseExpiredMidtransOrders().catch(() => {});
    await syncPendingMidtransOrders({}, req.user?.id || null).catch(() => {});
    await evaluateWavesDispatchState().catch(() => {});
    const courierSummary = await getCourierAvailabilitySummary().catch(() => ({
      total: 0,
      available: 0,
      on_delivery: 0,
      offline: 0,
      has_available: false,
      all_on_delivery: false,
      couriers: [],
    }));
    const orders = await Order.findAll({
      include: orderIncludes,
      order: [["createdAt", "DESC"]],
    });

    return res.status(200).json({
      status: "success",
      courier_standby: courierSummary.has_available,
      courier_summary: courierSummary,
      data: orders.map(serializeOrder),
    });
  } catch (error) {
    next(error);
  }
};

exports.getMyOrders = async (req, res, next) => {
  try {
    await releaseExpiredMidtransOrders().catch(() => {});
    const userId = req.user.id;
    await syncPendingMidtransOrders({ user_id: userId }, userId).catch(() => {});
    const courierSummary = await getCourierAvailabilitySummary().catch(() => null);
    const orders = await Order.findAll({
      where: { user_id: userId },
      include: orderIncludes,
      order: [["createdAt", "DESC"]],
    });

    return res.status(200).json({
      status: "success",
      courier_standby: courierSummary ? courierSummary.has_available : true,
      courier_summary: courierSummary,
      data: orders.map((ord) => serializeOrder(ord, { isCustomerView: true })),
    });
  } catch (error) {
    next(error);
  }
};

exports.getOrderById = async (req, res, next) => {
  try {
    await releaseExpiredMidtransOrders().catch(() => {});
    const { id } = req.params;
    await syncPendingMidtransOrders({ id }, req.user?.id || null).catch(() => {});
    const order = await Order.findByPk(id, {
      include: orderIncludes,
    });

    if (!order) {
      return res.status(404).json({ message: "Data pesanan tidak ditemukan" });
    }

    if (req.user?.role === "user" && order.user_id !== req.user.id) {
      return res.status(403).json({ message: "Anda tidak memiliki akses ke pesanan ini" });
    }
    if (
      req.user?.role === "kurir" &&
      order.Shipping?.admin_id !== req.user.id &&
      !["processing", "ready_to_ship"].includes(order.order_status)
    ) {
      return res.status(403).json({ message: "Anda tidak memiliki akses ke pesanan ini" });
    }

    return res.status(200).json({
      status: "success",
      data: serializeOrder(order, { isCustomerView: req.user?.role === "user" }),
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// 4. ACC / TOLAK PESANAN OLEH ADMIN (+ MASUK ANTREAN SHIFT SAMPIT)
// ==========================================
exports.updateOrderStatus = async (req, res, next) => {
  await syncPendingMidtransOrders({ id: req.params.id }, req.user?.id || null).catch(() => {});
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { order_status, payment_status, notes } = req.body;

    const order = await Order.findByPk(id, {
      include: [
        { model: OrderItem, as: "items", include: [{ model: OrderItemBatch }] },
        { model: Payment },
      ],
      transaction: t,
    });

    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: "Data pesanan tidak ditemukan" });
    }

    // Pemisahan peran ketat: pengantaran & penyelesaian pesanan (dengan foto bukti) adalah wewenang Kurir Internal
    if (["shipping", "completed"].includes(order_status)) {
      await t.rollback();
      return res.status(403).json({
        message: "Pengantaran dan penyelesaian pesanan hanya dapat dilakukan oleh Kurir Internal beserta bukti serah terima.",
      });
    }

    const oldStatus = order.order_status;

    const ALLOWED_ADMIN_STATUS_TRANSITIONS = {
      pending: ["pending", "processing", "cancelled", "rejected"],
      pending_payment: ["pending_payment", "processing", "cancelled", "rejected"],
      paid: ["paid", "processing", "cancelled", "rejected"],
      processing: ["processing", "ready_to_ship", "cancelled"],
      ready_to_ship: ["ready_to_ship", "cancelled"],
      shipping: ["shipping"],
      completed: [],
      cancelled: [],
      rejected: [],
      expired: [],
    };
    const allowedNextStatuses = ALLOWED_ADMIN_STATUS_TRANSITIONS[oldStatus] || [];
    if (!allowedNextStatuses.includes(order_status)) {
      await t.rollback();
      return res.status(400).json({
        status: "error",
        code: "INVALID_STATUS_TRANSITION",
        message: `Status pesanan '${oldStatus}' tidak dapat diubah menjadi '${order_status}'.`,
      });
    }

    if (
      (order_status === "processing" || order_status === "ready_to_ship") &&
      !["processing", "ready_to_ship"].includes(oldStatus)
    ) {
      const orderIsCod = isCodOrder(order);
      if (!orderIsCod && order.payment_status !== "paid" && payment_status !== "paid") {
        await t.rollback();
        return res.status(400).json({
          status: "error",
          code: "PAYMENT_NOT_VERIFIED",
          message:
            "Pesanan Midtrans ini belum terverifikasi lunas. Tunggu hingga pembayaran selesai di Midtrans dan otomatis berstatus LUNAS sebelum ACC.",
        });
      }

      const courierSummary = await getCourierAvailabilitySummary(t);
      if (!courierSummary.has_available) {
        await t.rollback();
        const reasonMsg =
          courierSummary.on_delivery > 0
            ? `Belum dapat ACC pesanan: kurir sedang dalam perjalanan mengantar paket lain (${courierSummary.on_delivery} kurir di jalan). Tunggu kurir kembali dan menekan status 'Sudah di Apotek'.`
            : "Belum dapat ACC pesanan: belum ada kurir yang berada di apotek (status 'Sudah di Apotek').";
        return res.status(400).json({
          status: "error",
          code: "COURIER_NOT_AT_PHARMACY",
          courier_summary: courierSummary,
          message: reasonMsg,
        });
      }
    }

    if (
      (order_status === "cancelled" || order_status === "rejected") &&
      oldStatus !== "cancelled" &&
      oldStatus !== "rejected" &&
      oldStatus !== "expired" &&
      oldStatus !== "completed"
    ) {
      await restockOrderFefo({
        orderId: order.id,
        actorId: req.user.id,
        releaseReserved: order.payment_status !== "paid",
        notePrefix: `Pengembalian stok pembatalan/penolakan Admin`,
        transaction: t,
      });
    }

    const updatePayload = {
      order_status,
      admin_id: req.user.id,
    };

    if (payment_status) {
      updatePayload.payment_status = payment_status;
    } else if (order_status === "completed") {
      updatePayload.payment_status = "paid";
    }

    await order.update(updatePayload, { transaction: t });

    if (updatePayload.payment_status === "paid" && order.Payments && order.Payments.length > 0) {
      await finalizeReservedOrderStock({ orderId: order.id, transaction: t });
      await Payment.update(
        { payment_status: "success" },
        { where: { order_id: order.id }, transaction: t }
      );
    }

    let assignedWave = null;
    if (order_status === "processing" || order_status === "ready_to_ship") {
      assignedWave = await assignOrderToDeliveryWave({
        orderId: order.id,
        transaction: t,
      });
    }

    await OrderStatusHistory.create(
      {
        order_id: order.id,
        changed_by: req.user.id,
        old_status: oldStatus,
        new_status: order_status,
        notes:
          notes ||
          (assignedWave
            ? `Di-ACC Admin & masuk Antrean Shift ${assignedWave.batch_number} (${assignedWave.start_time}-${assignedWave.end_time}) #${assignedWave.wave_number}`
            : `Diperbarui oleh Admin (#${req.user.id})`),
      },
      { transaction: t }
    ).catch(() => {});

    await t.commit();

    const orderCode = getOrderCode(order);

    await recordActivityLog({
      admin_id: req.user.id,
      action: "UPDATE_ORDER_STATUS",
      description: `Admin memperbarui status Pesanan ${orderCode} dari '${oldStatus}' menjadi '${order_status}'`,
      entity_type: "Order",
      entity_id: order.id,
      req,
    });

    const shiftInfo = assignedWave
      ? ` (Shift ${assignedWave.batch_number}: ${assignedWave.start_time}-${assignedWave.end_time}, Urutan #${assignedWave.wave_number})`
      : "";
    const customerShiftInfo = assignedWave
      ? ` (Shift ${assignedWave.batch_number}: ${assignedWave.start_time}-${assignedWave.end_time})`
      : "";

    const statusLabels = {
      processing: `telah dikonfirmasi apotek dan masuk antrean pengantaran${customerShiftInfo}`,
      ready_to_ship: `siap diberangkatkan pada jadwal pengantaran${customerShiftInfo}`,
      shipping: "sedang dalam pengantaran menuju alamat Anda",
      completed: "telah selesai. Terima kasih telah berbelanja di Apotek Hadinata",
      cancelled: "telah dibatalkan oleh pihak Apotek",
      rejected: "ditolak oleh pihak Apotek",
    };

    const notifs = [
      {
        user_id: order.user_id,
        title: `Update Pesanan · ${orderCode}`,
        message: `Pesanan ${orderCode} ${statusLabels[order_status] || `berubah status menjadi ${order_status}`}.`,
        type: "order_status",
        order_id: order.id,
      },
    ];

    if (order_status === "ready_to_ship") {
      const couriers = await User.findAll({ where: { role: "kurir" }, attributes: ["id"] });
      couriers.forEach((c) => {
        notifs.push({
          user_id: c.id,
          title: `Siap Diantar · ${orderCode}`,
          message: `Admin selesai menyiapkan obat untuk pesanan ${orderCode}${shiftInfo}. Silakan ambil paket di apotek.`,
          type: "order_status",
          order_id: order.id,
        });
      });
    }

    await createSafeNotifications(notifs);

    return res.status(200).json({
      status: "success",
      message: `Status pesanan berhasil diubah menjadi ${order_status}`,
      data: order,
      delivery_batch: assignedWave,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// ==========================================
// 5. PEMBATALAN MANDIRI (HANYA SEBELUM LUNAS & SEBELUM ACC)
// ==========================================
exports.cancelMyOrder = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const order = await Order.findOne({
      where: { id, user_id: userId },
      include: [{ model: Payment }],
      transaction: t,
    });

    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: "Pesanan tidak ditemukan atau bukan milik Anda." });
    }

    if (order.payment_status === "paid") {
      await t.rollback();
      return res.status(400).json({
        message:
          "Pesanan yang sudah lunas tidak dapat dibatalkan sepihak dan tidak tersedia fitur pengembalian (retur). Hubungi Admin via Chat jika butuh bantuan.",
      });
    }

    if (order.order_status !== "pending" && order.order_status !== "pending_payment") {
      await t.rollback();
      return res.status(400).json({
        message: `Pesanan berstatus '${order.order_status}' tidak dapat dibatalkan secara mandiri. Silakan hubungi Admin via Chat.`,
      });
    }

    const prevStatus = order.order_status;
    await order.update({ order_status: "cancelled" }, { transaction: t });

    if (order.Payments && order.Payments.length > 0) {
      await Payment.update(
        { payment_status: "failed" },
        { where: { order_id: order.id }, transaction: t }
      );
    }

    await OrderStatusHistory.create(
      {
        order_id: order.id,
        changed_by: userId,
        old_status: prevStatus,
        new_status: "cancelled",
        notes: req.body?.reason || "Pembatalan mandiri sebelum pembayaran / ACC",
      },
      { transaction: t }
    ).catch(() => {});

    await t.commit();

    await restockOrderFefo({
      orderId: order.id,
      actorId: null,
      releaseReserved: true,
      notePrefix: "Pembatalan mandiri oleh Pelanggan sebelum lunas",
    });

    const orderCode = getOrderCode(order);
    const admins = await User.findAll({ where: { role: "admin" }, attributes: ["id"] });
    await createSafeNotifications(
      admins.map((adm) => ({
        user_id: adm.id,
        title: `Dibatalkan Pelanggan · ${orderCode}`,
        message: `Pelanggan membatalkan pesanan ${orderCode} sebelum pembayaran/ACC. Stok dikembalikan ke kloter FEFO.`,
        type: "order_status",
        order_id: order.id,
      }))
    );

    return res.status(200).json({
      status: "success",
      message: "Pesanan berhasil dibatalkan dan alokasi stok telah dikembalikan ke apotek.",
      data: {
        id: order.id,
        order_code: orderCode,
        order_status: "cancelled",
      },
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// ==========================================
// 6. KONFIRMASI PENGEMBALIAN PAKET GAGAL OLEH ADMIN (RESTOCK FEFO + COD REMIT)
// ==========================================
exports.confirmFailedPackageReturn = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const order = await Order.findByPk(id, {
      include: [{ model: Shipping }],
      transaction: t,
    });

    if (!order || !order.Shipping) {
      await t.rollback();
      return res.status(404).json({ message: "Data pesanan atau pengiriman tidak ditemukan." });
    }

    if (order.Shipping.shipping_status !== "failed") {
      await t.rollback();
      return res.status(400).json({
        message: "Konfirmasi kembali hanya berlaku untuk pengantaran berstatus gagal (failed).",
      });
    }

    if (order.Shipping.return_confirmed_at) {
      await t.rollback();
      return res.status(400).json({
        message: "Pengembalian paket gagal untuk pesanan ini sudah dikonfirmasi sebelumnya.",
      });
    }

    await restockOrderFefo({
      orderId: order.id,
      actorId: req.user.id,
      notePrefix: "Konfirmasi penerimaan fisik paket gagal kembali oleh Admin",
      transaction: t,
    });

    await order.Shipping.update(
      {
        return_confirmed_at: new Date(),
        return_confirmed_by: req.user.id,
        cod_remitted: true,
      },
      { transaction: t }
    );

    await OrderStatusHistory.create(
      {
        order_id: order.id,
        changed_by: req.user.id,
        old_status: order.order_status,
        new_status: order.order_status,
        notes: "Admin mengonfirmasi penerimaan paket gagal antar & memulihkan stok FEFO",
      },
      { transaction: t }
    ).catch(() => {});

    await t.commit();

    const orderCode = getOrderCode(order);
    await recordActivityLog({
      admin_id: req.user.id,
      action: "CONFIRM_FAILED_RETURN",
      description: `Admin mengonfirmasi paket gagal kembali untuk Pesanan ${orderCode} & memulihkan stok FEFO`,
      entity_type: "Order",
      entity_id: order.id,
      req,
    });

    return res.status(200).json({
      status: "success",
      message: `Paket gagal pesanan ${orderCode} dikonfirmasi kembali ke apotek dan stok FEFO telah dipulihkan.`,
      data: order.Shipping,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};
