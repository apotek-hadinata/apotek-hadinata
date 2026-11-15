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
const { restockOrderFefo } = require("../utils/fefoRestock");
const {
  assignOrderToDeliveryWave,
  evaluateWavesDispatchState,
} = require("../utils/deliveryWaveService");

const serializeShipment = (shipInstance) => {
  const plain = shipInstance.toJSON ? shipInstance.toJSON() : shipInstance;
  if (plain.Order) {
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

// 1. Toggle Status Kesiapan Kurir ('available' = Sudah di Apotek, 'on_delivery' = Sedang di Jalan)
exports.updateCourierStatus = async (req, res, next) => {
  try {
    const courierId = req.user.id;
    const { courier_status } = req.body;

    if (!["available", "on_delivery"].includes(courier_status)) {
      return res.status(400).json({
        message: "Status kesiapan kurir hanya boleh 'available' (Sudah di Apotek) atau 'on_delivery' (Sedang di Jalan).",
      });
    }

    const courier = await User.findByPk(courierId);
    if (!courier) {
      return res.status(404).json({ message: "Akun kurir tidak ditemukan" });
    }

    await courier.update({ courier_status });

    // Jika kurir mengetuk 'Sudah di Apotek', gelombang yang tertahan menunggu kurir otomatis dibuka
    await evaluateWavesDispatchState();

    return res.status(200).json({
      status: "success",
      courier_status: courier.courier_status,
      message:
        courier_status === "available"
          ? "Status diperbarui: Sudah di Apotek (siap mengambil gelombang pengantaran)."
          : "Status diperbarui: Sedang di Jalan.",
    });
  } catch (error) {
    next(error);
  }
};

// 2. Mengambil Antrean Gelombang & Pesanan Siap Dikirim (Urut Rute Terdekat)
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

    const serializedWaves = waves.map((w) => {
      const plain = w.toJSON ? w.toJSON() : w;
      plain.shippings = (plain.shippings || [])
        .map(serializeShipment)
        .sort((a, b) => (a.route_order || 1) - (b.route_order || 1));
      return plain;
    });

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

// 4. Mengambil Seluruh Gelombang Siap Antar (Claim Wave)
exports.claimDeliveryWave = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    await evaluateWavesDispatchState({ transaction: t });

    const { batchId } = req.params;
    const courierId = req.user.id;
    const courier = await User.findByPk(courierId, { transaction: t });

    if (courier?.courier_status === "on_delivery") {
      await t.rollback();
      return res.status(400).json({
        message: "Ubah status kesiapan menjadi 'Sudah di Apotek' terlebih dahulu sebelum mengambil gelombang baru.",
      });
    }

    const wave = await DeliveryBatch.findByPk(batchId, {
      include: [{ model: Shipping, as: "shippings", include: [{ model: Order }] }],
      transaction: t,
    });

    if (!wave) {
      await t.rollback();
      return res.status(404).json({ message: "Gelombang pengantaran tidak ditemukan." });
    }

    const claimableShippings = (wave.shippings || []).filter(
      (s) => s.shipping_status === "pending" && s.admin_id === null
    );

    if (claimableShippings.length === 0) {
      await t.rollback();
      return res.status(400).json({ message: "Tidak ada paket tersedia dalam gelombang ini." });
    }

    const now = new Date();
    for (const s of claimableShippings) {
      await s.update(
        {
          admin_id: courierId,
          shipping_status: "shipping",
          shipped_at: now,
        },
        { transaction: t }
      );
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
          notes: `Gelombang #${wave.wave_number} Shift ${wave.batch_number} dibawa kurir ${courier?.name || ""}`,
        },
        { transaction: t }
      ).catch(() => {});
    }

    await wave.update({ status: "dispatching" }, { transaction: t });
    if (courier) {
      await courier.update({ courier_status: "on_delivery" }, { transaction: t });
    }

    await t.commit();

    for (const s of claimableShippings) {
      if (s.Order?.user_id) {
        await createSafeNotification({
          user_id: s.Order.user_id,
          title: `Pesanan #${s.order_id} Sedang Diantar`,
          message: `Kurir ${courier?.name || "Apotek Hadinata"} sedang mengantar gelombang Shift ${wave.batch_number} (urutan rute #${s.route_order}).`,
          type: "order_status",
          order_id: s.order_id,
        });
      }
    }

    return res.status(200).json({
      status: "success",
      message: `Gelombang #${wave.wave_number} Shift ${wave.batch_number} (${claimableShippings.length} paket) berhasil diambil!`,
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

    const courier = await User.findByPk(courierId, { transaction: t });
    if (courier?.courier_status === "on_delivery") {
      await t.rollback();
      return res.status(400).json({
        message: "Status Anda masih 'Sedang di Jalan'. Ketuk 'Sudah di Apotek' dulu sebelum mengambil tugas baru.",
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
    const todayStr = now.toISOString().slice(0, 10);

    await shipping.update(
      {
        admin_id: courierId,
        shipping_status: "shipping",
        shipped_at: now,
        delivery_batch_id: deliveryBatch?.id || shipping.delivery_batch_id,
        delivery_date: deliveryBatch?.delivery_date || todayStr,
      },
      { transaction: t }
    );

    if (deliveryBatch) {
      await deliveryBatch.update({ status: "dispatching" }, { transaction: t });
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

    await t.commit();

    if (shipping.Order?.user_id) {
      await createSafeNotification({
        user_id: shipping.Order.user_id,
        title: `Pesanan #${shipping.order_id} Sedang Diantar`,
        message: `Kurir ${courier?.name || "Apotek Hadinata"} sedang mengantarkan paket obat ke alamat Anda (Shift ${deliveryBatch?.batch_number || 1}).`,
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

// 6. Memperbarui Status Pengiriman (Delivered + Pelunasan COD / Failed + Restock FEFO)
exports.updateShippingStatus = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const courierId = req.user.id;
    const { shipping_status, failure_reason } = req.body;

    const allowedStatuses = ["shipping", "delivered", "failed"];
    if (!allowedStatuses.includes(shipping_status)) {
      await t.rollback();
      return res.status(400).json({ message: "Status pengiriman tidak valid" });
    }

    const shipping = await Shipping.findOne({
      where: { id, admin_id: courierId },
      include: [{ model: Order }],
      transaction: t,
    });

    if (!shipping) {
      await t.rollback();
      return res.status(404).json({
        message: "Data pengiriman tidak ditemukan atau Anda bukan kurir penanggung jawab",
      });
    }

    const prevOrderStatus = shipping.Order?.order_status;
    const updateFields = { shipping_status };
    if (shipping_status === "delivered") {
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
          notes: "Pesanan diterima pelanggan & pelunasan COD terkonfirmasi oleh Kurir",
        },
        { transaction: t }
      ).catch(() => {});
    } else if (
      shipping_status === "failed" &&
      prevOrderStatus !== "cancelled" &&
      prevOrderStatus !== "completed"
    ) {
      await restockOrderFefo({
        orderId: shipping.order_id,
        actorId: courierId,
        notePrefix: `Pengembalian stok gagal antar Kurir${failure_reason ? ` (${failure_reason})` : ""}`,
        transaction: t,
      });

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
          notes: `Gagal antar oleh Kurir${failure_reason ? `: ${failure_reason}` : ""} — stok dikembalikan FEFO`,
        },
        { transaction: t }
      ).catch(() => {});
    }

    // Jika semua pengiriman di gelombang sudah selesai/gagal, tutup gelombang menjadi 'done'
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

    // Jika seluruh tugas pengantaran yang dipegang kurir telah selesai/gagal, pulihkan kesiapan kurir
    const activeShipmentsCount = await Shipping.count({
      where: {
        admin_id: courierId,
        shipping_status: "shipping",
      },
      transaction: t,
    });
    if (activeShipmentsCount === 0) {
      await User.update(
        { courier_status: "available" },
        { where: { id: courierId }, transaction: t }
      );
    }

    await t.commit();

    if (shipping.Order?.user_id) {
      await createSafeNotification({
        user_id: shipping.Order.user_id,
        title:
          shipping_status === "delivered"
            ? `Pesanan #${shipping.order_id} Telah Tiba!`
            : `Pengantaran Pesanan #${shipping.order_id} Gagal`,
        message:
          shipping_status === "delivered"
            ? `Paket obat pesanan #${shipping.order_id} telah diterima di tujuan. Semoga lekas pulih!`
            : `Kurir melaporkan kendala pengantaran pada pesanan #${shipping.order_id}${failure_reason ? ` (${failure_reason})` : ""}. Stok obat telah dikembalikan ke apotek.`,
        type: "order_status",
        order_id: shipping.order_id,
      });
    }

    return res.status(200).json({
      status: "success",
      message: `Status pengiriman berhasil diperbarui menjadi: ${shipping_status}`,
      data: shipping,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 7. Rekap Gelombang Keberangkatan Harian (DeliveryBatches)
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
              attributes: ["id", "recipient_name", "total_payment", "order_status", "payment_status"],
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
