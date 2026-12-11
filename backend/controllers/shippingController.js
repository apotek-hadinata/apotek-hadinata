"use strict";
const {
  Shipping,
  Order,
  OrderItem,
  Payment,
  Medicine,
  User,
  Notification,
  DeliveryBatch,
  OrderStatusHistory,
  sequelize,
} = require("../models");
const { Op } = require("sequelize");
const { restockOrderFefo } = require("../utils/fefoRestock");
const {
  assignOrderToDeliveryWave,
  evaluateWavesDispatchState,
  recalculateCourierRouteOrder,
  formatDateLocal,
} = require("../utils/deliveryWaveService");
const { sendWhatsAppMessage, formatReceiptWhatsAppMessage } = require("../utils/whatsappService");
const { getOrderCode } = require("../utils/orderCode");
const {
  calculateShippingEstimate,
  searchAddressSampit,
  reverseGeocodeCoords,
} = require("../utils/shippingCalculator");

const serializeShipment = (shipInstance) => {
  const plain = shipInstance.toJSON ? shipInstance.toJSON() : shipInstance;
  if (plain.Order) {
    plain.Order.order_code = plain.Order.order_code || getOrderCode(plain.Order);
    plain.Order.User = plain.Order.customer || plain.Order.User || null;
    plain.Order.OrderItems = plain.Order.items || plain.Order.OrderItems || [];
  }
  return plain;
};

const createSafeNotification = async (payload) => {
  try {
    await Notification.create(payload);
  } catch (err) {
    console.warn("Shipping notification warning:", err.message);
  }
};

const shipmentOrderInclude = {
  model: Order,
  include: [
    { model: User, as: "customer", attributes: ["id", "name", "phone", "address"] },
    {
      model: OrderItem,
      as: "items",
      include: [{ model: Medicine, attributes: ["id", "name", "price"] }],
    },
    { model: Payment },
  ],
};

// 0A. Estimasi Jarak Jalan Raya (OSRM) & Ongkos Kirim Dinamis (Tarif Dasar + Per KM)
exports.estimateShipping = async (req, res, next) => {
  try {
    const { latitude, longitude, subtotal } = req.body || {};
    const estimate = await calculateShippingEstimate({
      latitude,
      longitude,
      subtotal: Number(subtotal || 0),
    });

    return res.status(200).json({
      status: "success",
      data: estimate,
    });
  } catch (error) {
    next(error);
  }
};

// 0B. Pencarian Alamat & Reverse Geocode Wilayah Sampit (OpenStreetMap Nominatim)
exports.geocodeAddress = async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();
    if (q.length < 3) {
      return res.status(200).json({ status: "success", data: [] });
    }
    const results = await searchAddressSampit(q);
    return res.status(200).json({ status: "success", data: results });
  } catch (error) {
    next(error);
  }
};

exports.reverseGeocode = async (req, res, next) => {
  try {
    const { lat, lng } = req.query;
    const address = await reverseGeocodeCoords(lat, lng);
    return res.status(200).json({
      status: "success",
      data: { address },
    });
  } catch (error) {
    next(error);
  }
};

// 0. Unggah Foto Bukti Serah Terima / Gagal Kirim Kurir (Multer)
exports.uploadDeliveryProof = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        status: "error",
        message: "Pilih file foto bukti pengantaran terlebih dahulu (JPG, PNG, WEBP maks. 4MB).",
      });
    }
    const baseUrl = `${req.protocol}://${req.get("host")}`;
    const imageUrl = `${baseUrl}/uploads/deliveries/${req.file.filename}`;
    return res.status(201).json({
      status: "success",
      message: "Foto bukti pengantaran berhasil diunggah",
      imageUrl,
      filename: req.file.filename,
    });
  } catch (error) {
    next(error);
  }
};

// 1. Toggle Status Kesiapan Kurir ('offline' = Belum Siap, 'available' = Sudah di Apotek, 'on_delivery' = Sedang di Jalan)
exports.updateCourierStatus = async (req, res, next) => {
  try {
    const courierId = req.user.id;
    const { courier_status } = req.body;

    if (!["offline", "available", "on_delivery"].includes(courier_status)) {
      return res.status(400).json({
        message:
          "Status kesiapan kurir hanya boleh 'offline' (Offline / Istirahat), 'available' (Standby di Apotek), atau 'on_delivery' (Sedang di Jalan).",
      });
    }

    const courier = await User.findByPk(courierId);
    if (!courier) {
      return res.status(404).json({ message: "Akun kurir tidak ditemukan" });
    }

    if (courier_status === "offline") {
      const activeCount = await Shipping.count({
        where: { admin_id: courierId, shipping_status: "shipping" },
      });
      if (activeCount > 0) {
        return res.status(400).json({
          message:
            "Tidak dapat beralih ke 'Offline / Istirahat' saat Anda masih memiliki paket yang sedang diantar.",
        });
      }
    }

    await courier.update({ courier_status });

    // Jika kurir mengetuk 'Sudah di Apotek', tugas pengantaran Shift yang tertahan menunggu kurir otomatis dibuka
    await evaluateWavesDispatchState();

    // Jika kurir baru kembali/standby di Apotek dan ada pesanan menunggu ACC, kirim notifikasi ke Admin
    if (courier_status === "available") {
      try {
        const waitingAccCount = await Order.count({
          where: { order_status: ["pending", "paid"] },
        });
        if (waitingAccCount > 0) {
          const admins = await User.findAll({
            where: { role: "admin" },
            attributes: ["id"],
          });
          for (const adm of admins) {
            await createSafeNotification({
              user_id: adm.id,
              title: "Kurir Siap di Apotek",
              message: `${courier.name || "Kurir Apotek"} sudah siap di apotek. Ada ${waitingAccCount} pesanan yang menunggu persetujuan.`,
              type: "new_order",
            });
          }
        }
      } catch (notifErr) {
        console.warn("Courier standby admin alert warning:", notifErr.message);
      }
    }

    const statusText =
      courier_status === "available"
        ? "Standby di Apotek (siap mengambil paket yang sudah disiapkan Admin)."
        : courier_status === "offline"
        ? "Offline / Istirahat."
        : "Sedang di Jalan.";

    return res.status(200).json({
      status: "success",
      courier_status: courier.courier_status,
      message: `Status diperbarui: ${statusText}`,
    });
  } catch (error) {
    next(error);
  }
};

// 2. Mengambil Antrean Tugas Shift & Pesanan Siap Dikirim (Urut Rute Terdekat)
exports.getAvailableJobs = async (req, res, next) => {
  try {
    await evaluateWavesDispatchState();

    const courier = await User.findByPk(req.user.id, {
      attributes: ["id", "name", "courier_status"],
    });

    const jobs = await Shipping.findAll({
      where: { shipping_status: "pending", admin_id: null },
      include: [
        {
          ...shipmentOrderInclude,
          where: { order_status: ["processing", "ready_to_ship"] },
        },
        { model: DeliveryBatch, as: "deliveryBatch" },
      ],
      order: [
        ["route_order", "ASC"],
        ["distance", "ASC"],
        ["createdAt", "ASC"],
      ],
    });

    const waves = await DeliveryBatch.findAll({
      where: { status: ["collecting", "ready", "waiting_courier", "dispatching"] },
      include: [
        {
          model: Shipping,
          as: "shippings",
          include: [shipmentOrderInclude],
        },
      ],
      order: [
        ["delivery_date", "ASC"],
        ["batch_number", "ASC"],
        ["wave_number", "ASC"],
      ],
    });

    const serializedWaves = waves
      .map((w) => {
        const plain = w.toJSON ? w.toJSON() : w;
        const activeShippings = (plain.shippings || [])
          .filter(
            (s) =>
              s.shipping_status === "pending" &&
              s.admin_id === null &&
              ["processing", "ready_to_ship"].includes(s.Order?.order_status)
          )
          .map(serializeShipment)
          .sort((a, b) => (a.route_order || 1) - (b.route_order || 1));

        plain.shippings = activeShippings;
        plain.ready_count = activeShippings.filter((s) => s.Order?.order_status === "ready_to_ship").length;
        plain.preparing_count = activeShippings.filter((s) => s.Order?.order_status === "processing").length;
        return plain;
      })
      .filter((w) => w.shippings.length > 0);

    return res.status(200).json({
      status: "success",
      courier_status: courier?.courier_status || "available",
      waves: serializedWaves,
      data: jobs.map(serializeShipment),
    });
  } catch (error) {
    next(error);
  }
};

// 3. Mengambil Daftar Pengiriman Saya (Aktif + Riwayat Pengantaran Kurir)
exports.getMyShipments = async (req, res, next) => {
  try {
    const courierId = req.user.id;
    const courier = await User.findByPk(courierId, {
      attributes: ["id", "courier_status"],
    });

    const shipments = await Shipping.findAll({
      where: { admin_id: courierId },
      include: [
        shipmentOrderInclude,
        { model: DeliveryBatch, as: "deliveryBatch" },
      ],
      order: [
        ["route_order", "ASC"],
        ["updatedAt", "DESC"],
      ],
    });

    return res.status(200).json({
      status: "success",
      courier_status: courier?.courier_status || "available",
      data: shipments.map(serializeShipment),
    });
  } catch (error) {
    next(error);
  }
};

// 4. Mengambil Seluruh Paket Antrean Shift Siap Antar
exports.claimDeliveryWave = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    await evaluateWavesDispatchState({ transaction: t });

    const { batchId } = req.params;
    const courierId = req.user.id;
    const courier = await User.findByPk(courierId, { transaction: t });

    if (!courier || courier.courier_status === "offline") {
      await t.rollback();
      return res.status(400).json({
        message: "Aktifkan status kehadiran menjadi 'Standby di Apotek' terlebih dahulu sebelum mengambil tugas antar.",
      });
    }

    const wave = await DeliveryBatch.findByPk(batchId, {
      include: [{ model: Shipping, as: "shippings", include: [{ model: Order }] }],
      transaction: t,
    });

    if (!wave) {
      await t.rollback();
      return res.status(404).json({ message: "Antrean pengantaran Shift tidak ditemukan." });
    }

    const todayLocalStr = formatDateLocal(new Date());
    if (wave.delivery_date && wave.delivery_date > todayLocalStr) {
      await t.rollback();
      return res.status(400).json({
        message: `Antrean ini dijadwalkan untuk tanggal ${wave.delivery_date}, belum dapat diambil hari ini.`,
      });
    }

    const pendingShippings = (wave.shippings || []).filter(
      (s) => s.shipping_status === "pending" && s.admin_id === null
    );
    const claimableShippings = pendingShippings.filter(
      (s) => s.Order?.order_status === "ready_to_ship"
    );

    if (claimableShippings.length === 0) {
      await t.rollback();
      const stillPreparing = pendingShippings.some((s) => s.Order?.order_status === "processing");
      return res.status(400).json({
        code: stillPreparing ? "ORDER_NOT_READY_TO_SHIP" : "NO_CLAIMABLE_PACKAGES",
        message: stillPreparing
          ? "Pesanan pada Shift ini masih sedang disiapkan oleh Admin Apotek. Tunggu hingga Admin menandai 'Siap Diantar'."
          : "Tidak ada paket siap antar pada antrean Shift ini.",
      });
    }

    const now = new Date();
    const actuallyClaimed = [];
    for (const s of claimableShippings) {
      // Atomic conditional update: mencegah 2 kurir mengambil paket yang sama bersamaan
      const [affected] = await Shipping.update(
        {
          admin_id: courierId,
          shipping_status: "shipping",
          shipped_at: now,
        },
        {
          where: { id: s.id, shipping_status: "pending", admin_id: null },
          transaction: t,
        }
      );
      if (affected === 0) continue;
      actuallyClaimed.push(s);
      await Order.update(
        { order_status: "shipping" },
        { where: { id: s.order_id }, transaction: t }
      );
      await OrderStatusHistory.create(
        {
          order_id: s.order_id,
          changed_by: courierId,
          old_status: s.Order?.order_status || "processing",
          new_status: "shipping",
          notes: `Tugas Shift ${wave.batch_number} (#${wave.wave_number}) dibawa kurir ${courier?.name || ""}`,
        },
        { transaction: t }
      ).catch(() => {});
    }

    if (actuallyClaimed.length === 0) {
      await t.rollback();
      return res.status(409).json({
        message: "Seluruh paket siap antar pada Shift ini baru saja diambil oleh kurir lain.",
      });
    }

    const remainingPendingInWave = await Shipping.count({
      where: { delivery_batch_id: wave.id, shipping_status: "pending", admin_id: null },
      transaction: t,
    });
    if (remainingPendingInWave === 0) {
      await wave.update({ status: "dispatching" }, { transaction: t });
    }
    if (courier) {
      await courier.update({ courier_status: "on_delivery" }, { transaction: t });
    }

    await recalculateCourierRouteOrder(courierId, t);
    await evaluateWavesDispatchState({ transaction: t });

    await t.commit();

    for (const s of actuallyClaimed) {
      if (s.Order?.user_id) {
        const orderCode = getOrderCode(s.Order);
        await createSafeNotification({
          user_id: s.Order.user_id,
          title: `Pesanan Sedang Diantar · ${orderCode}`,
          message: `Kurir ${courier?.name || "Apotek Hadinata"} sedang mengantar pesanan ${orderCode}.`,
          type: "order_status",
          order_id: s.order_id,
        });
      }
    }

    return res.status(200).json({
      status: "success",
      message: `Tugas Shift ${wave.batch_number} #${wave.wave_number} (${actuallyClaimed.length} paket) berhasil diambil!`,
      courier_status: "on_delivery",
      data: wave,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 5. Mengambil Alih Satu Pesanan untuk Dikirim (Single Pickup)
exports.pickupOrder = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const courierId = req.user.id;

    const shipping = await Shipping.findByPk(id, {
      include: [{ model: Order }],
      transaction: t,
    });

    if (!shipping) {
      await t.rollback();
      return res.status(404).json({ message: "Data pengiriman tidak ditemukan" });
    }

    if (shipping.shipping_status !== "pending" || shipping.admin_id !== null) {
      await t.rollback();
      return res.status(400).json({ message: "Pesanan sudah diambil oleh kurir lain atau tidak tersedia" });
    }

    if (shipping.Order?.order_status !== "ready_to_ship") {
      const orderCode = getOrderCode(shipping.Order || shipping.order_id);
      await t.rollback();
      return res.status(400).json({
        code: "ORDER_NOT_READY_TO_SHIP",
        message:
          shipping.Order?.order_status === "processing"
            ? `Pesanan ${orderCode} masih sedang disiapkan/dikemas oleh Admin Apotek. Tunggu hingga Admin menandai 'Siap Diantar'.`
            : `Pesanan ${orderCode} belum berstatus siap diantar oleh Admin.`,
      });
    }

    const courier = await User.findByPk(courierId, { transaction: t });
    if (!courier || courier.courier_status === "offline") {
      await t.rollback();
      return res.status(400).json({
        message: "Aktifkan status 'Standby di Apotek' terlebih dahulu sebelum mengambil tugas baru.",
      });
    }

    const activeCarriedCount = await Shipping.count({
      where: {
        admin_id: courierId,
        shipping_status: { [Op.in]: ["assigned", "shipping", "in_transit"] },
      },
      transaction: t,
    });
    if (activeCarriedCount >= 10) {
      await t.rollback();
      return res.status(400).json({
        message: "Batas maksimal pengantaran aktif kurir adalah 10 paket sekaligus.",
      });
    }

    let deliveryBatch = shipping.delivery_batch_id
      ? await DeliveryBatch.findByPk(shipping.delivery_batch_id, { transaction: t })
      : null;

    if (!deliveryBatch) {
      deliveryBatch = await assignOrderToDeliveryWave({
        orderId: shipping.order_id,
        transaction: t,
      });
    }

    const now = new Date();
    const todayStr = formatDateLocal(now);
    const scheduledDate = deliveryBatch?.delivery_date || shipping.delivery_date || todayStr;
    if (scheduledDate > todayStr) {
      await t.rollback();
      return res.status(400).json({
        message: `Pesanan ini dijadwalkan untuk tanggal ${scheduledDate}, belum dapat diambil hari ini.`,
      });
    }

    // Atomic lock agar 2 kurir tidak bisa mengambil paket yang sama bersamaan
    const [claimedRows] = await Shipping.update(
      {
        admin_id: courierId,
        shipping_status: "shipping",
        shipped_at: now,
        delivery_batch_id: deliveryBatch?.id || shipping.delivery_batch_id,
        delivery_date: deliveryBatch?.delivery_date || todayStr,
      },
      {
        where: { id: shipping.id, shipping_status: "pending", admin_id: null },
        transaction: t,
      }
    );

    if (claimedRows === 0) {
      await t.rollback();
      return res.status(409).json({
        message: "Paket ini baru saja diambil oleh kurir lain.",
      });
    }

    if (deliveryBatch) {
      const remainingPending = await Shipping.count({
        where: { delivery_batch_id: deliveryBatch.id, shipping_status: "pending", admin_id: null },
        transaction: t,
      });
      if (remainingPending === 0) {
        await deliveryBatch.update({ status: "dispatching" }, { transaction: t });
      }
    }

    if (courier) {
      await courier.update({ courier_status: "on_delivery" }, { transaction: t });
    }

    await Order.update(
      { order_status: "shipping" },
      { where: { id: shipping.order_id }, transaction: t }
    );

    await OrderStatusHistory.create(
      {
        order_id: shipping.order_id,
        changed_by: courierId,
        old_status: shipping.Order?.order_status || "processing",
        new_status: "shipping",
        notes: `Pesanan diambil kurir ${courier?.name || ""} (Shift ${deliveryBatch?.batch_number || 1})`,
      },
      { transaction: t }
    ).catch(() => {});

    await recalculateCourierRouteOrder(courierId, t);
    await evaluateWavesDispatchState({ transaction: t });

    await t.commit();

    if (shipping.Order?.user_id) {
      const orderCode = getOrderCode(shipping.Order);
      await createSafeNotification({
        user_id: shipping.Order.user_id,
        title: `Pesanan Sedang Diantar · ${orderCode}`,
        message: `Kurir ${courier?.name || "Apotek Hadinata"} sedang mengantarkan pesanan ${orderCode} ke alamat Anda.`,
        type: "order_status",
        order_id: shipping.order_id,
      });
    }

    return res.status(200).json({
      status: "success",
      message: `Pesanan berhasil diambil! Masuk Shift ${deliveryBatch?.batch_number || 1}. Status kurir: Sedang di Jalan.`,
      data: shipping,
      delivery_batch: deliveryBatch,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 6. Memperbarui Status Pengiriman (Delivered + Foto Bukti + Nota WA / Failed + Konfirmasi Kembali oleh Admin)
exports.updateShippingStatus = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const courierId = req.user.id;
    const { shipping_status, failure_reason, proof_photo, recipient_received_by } = req.body;

    const allowedStatuses = ["shipping", "delivered", "failed"];
    if (!allowedStatuses.includes(shipping_status)) {
      await t.rollback();
      return res.status(400).json({ message: "Status pengiriman tidak valid" });
    }

    const shipping = await Shipping.findOne({
      where: { id, admin_id: courierId },
      include: [{ model: Order, include: [{ model: User, as: "customer", attributes: ["id", "name", "phone"] }] }],
      transaction: t,
    });

    if (!shipping) {
      await t.rollback();
      return res.status(404).json({
        message: "Data pengiriman tidak ditemukan atau Anda bukan kurir penanggung jawab",
      });
    }

    const courierUser = await User.findByPk(courierId, { attributes: ["id", "name"], transaction: t });
    const prevOrderStatus = shipping.Order?.order_status;
    const updateFields = { shipping_status };
    if (proof_photo !== undefined) updateFields.proof_photo = proof_photo ? String(proof_photo).trim() : null;
    if (recipient_received_by !== undefined) {
      updateFields.recipient_received_by = recipient_received_by ? String(recipient_received_by).trim() : null;
    }
    if (failure_reason !== undefined) {
      updateFields.failure_reason = failure_reason ? String(failure_reason).trim() : null;
    }
    if (shipping_status === "delivered") {
      if (!updateFields.proof_photo) {
        await t.rollback();
        return res.status(400).json({
          message: "Foto bukti serah terima wajib diunggah sebelum menyelesaikan pengantaran.",
        });
      }
      updateFields.delivered_at = new Date();
    }

    await shipping.update(updateFields, { transaction: t });

    if (shipping_status === "delivered") {
      await Order.update(
        { order_status: "completed", payment_status: "paid" },
        { where: { id: shipping.order_id }, transaction: t }
      );
      await Payment.update(
        { payment_status: "success" },
        { where: { order_id: shipping.order_id }, transaction: t }
      );
      await OrderStatusHistory.create(
        {
          order_id: shipping.order_id,
          changed_by: courierId,
          old_status: prevOrderStatus,
          new_status: "completed",
          notes: `Pesanan diterima${recipient_received_by ? ` oleh ${recipient_received_by}` : ""} dengan foto bukti pengantaran`,
        },
        { transaction: t }
      ).catch(() => {});
    } else if (
      shipping_status === "failed" &&
      prevOrderStatus !== "cancelled" &&
      prevOrderStatus !== "completed"
    ) {
      await Order.update(
        { order_status: "cancelled" },
        { where: { id: shipping.order_id }, transaction: t }
      );
      await OrderStatusHistory.create(
        {
          order_id: shipping.order_id,
          changed_by: courierId,
          old_status: prevOrderStatus,
          new_status: "cancelled",
          notes: `Gagal antar oleh Kurir${failure_reason ? `: ${failure_reason}` : ""} — menunggu konfirmasi pengembalian paket fisik oleh Admin`,
        },
        { transaction: t }
      ).catch(() => {});
    }

    // Jika semua pengiriman di antrean shift sudah selesai/gagal, tutup menjadi 'done'
    if (shipping.delivery_batch_id) {
      const remainingOpen = await Shipping.count({
        where: {
          delivery_batch_id: shipping.delivery_batch_id,
          shipping_status: ["pending", "assigned", "shipping"],
        },
        transaction: t,
      });
      if (remainingOpen === 0) {
        await DeliveryBatch.update(
          { status: "done" },
          { where: { id: shipping.delivery_batch_id }, transaction: t }
        );
      }
    }

    await recalculateCourierRouteOrder(courierId, t);
    await evaluateWavesDispatchState({ transaction: t });

    // Hitung sisa paket aktif kurir; jika sudah 0, kurir TETAP 'on_delivery' (perjalanan kembali ke apotek)
    // sampai kurir secara eksplisit menekan 'Saya Sudah Tiba di Apotek' -> 'available'
    const activeShipmentsCount = await Shipping.count({
      where: {
        admin_id: courierId,
        shipping_status: "shipping",
      },
      transaction: t,
    });
    const nextCourierStatus = courierUser?.courier_status === "offline" ? "offline" : "on_delivery";

    await t.commit();

    let waReceipt = null;
    if (shipping_status === "delivered" && shipping.Order) {
      const phone = shipping.Order.recipient_phone || shipping.Order.customer?.phone;
      if (phone) {
        waReceipt = await sendWhatsAppMessage({
          target: phone,
          message: formatReceiptWhatsAppMessage(shipping.Order, courierUser?.name || "Kurir Internal"),
        });
      }
    }

    const orderCode = getOrderCode(shipping.Order || shipping.order_id);

    if (shipping.Order?.user_id) {
      await createSafeNotification({
        user_id: shipping.Order.user_id,
        title:
          shipping_status === "delivered"
            ? `Pesanan Tiba · ${orderCode}`
            : `Pengantaran Gagal · ${orderCode}`,
        message:
          shipping_status === "delivered"
            ? `Pesanan ${orderCode} telah diterima${recipient_received_by ? ` oleh ${recipient_received_by}` : ""}. Terima kasih telah berbelanja di Apotek Hadinata.`
            : `Kurir melaporkan kendala pengantaran pada pesanan ${orderCode}${failure_reason ? ` (${failure_reason})` : ""}. Paket sedang dikembalikan ke apotek.`,
        type: "order_status",
        order_id: shipping.order_id,
      });
    }

    if (shipping_status === "failed") {
      const admins = await User.findAll({ where: { role: "admin" }, attributes: ["id"] });
      for (const adm of admins) {
        await createSafeNotification({
          user_id: adm.id,
          title: `Pengantaran Gagal · ${orderCode}`,
          message: `Kurir ${courierUser?.name || "Apotek"} melaporkan kendala pengantaran pada pesanan ${orderCode}${failure_reason ? ` (${failure_reason})` : ""}. Konfirmasi pengembalian paket di menu Pesanan untuk memulihkan stok.`,
          type: "order_status",
          order_id: shipping.order_id,
        });
      }
    }

    return res.status(200).json({
      status: "success",
      courier_status: nextCourierStatus,
      active_deliveries_count: activeShipmentsCount,
      message:
        shipping_status === "delivered"
          ? activeShipmentsCount === 0
            ? "Pengantaran selesai & nota dikirim via WhatsApp. Tekan 'Saya Sudah Tiba di Apotek' setibanya kembali di apotek."
            : "Pengantaran selesai & nota digital dikirim via WhatsApp."
          : "Status gagal antar dicatat. Silakan serahkan paket kembali & setoran COD ke Admin di apotek.",
      data: shipping,
      wa_receipt: waReceipt,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 7. Rekap Jadwal Shift Pengantaran Harian (DeliveryBatches)
exports.getDeliveryBatches = async (req, res, next) => {
  try {
    await evaluateWavesDispatchState();
    const batches = await DeliveryBatch.findAll({
      include: [
        {
          model: Shipping,
          as: "shippings",
          include: [
            {
              model: Order,
              attributes: ["id", "order_code", "createdAt", "recipient_name", "total_payment", "order_status", "payment_status"],
            },
          ],
        },
      ],
      order: [
        ["delivery_date", "DESC"],
        ["batch_number", "ASC"],
        ["wave_number", "DESC"],
      ],
      limit: 20,
    });

    return res.status(200).json({
      status: "success",
      data: batches,
    });
  } catch (error) {
    next(error);
  }
};
