"use strict";
const { Notification, Order, sequelize } = require("../models");
const { getOrderCode } = require("../utils/orderCode");

const replaceLegacyOrderRef = (text, orderId, orderCode) => {
  if (!text || !orderId || !orderCode) return text;
  const raw = String(text);
  if (raw.includes(orderCode)) return raw;

  const escapedId = String(orderId).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return raw
    .replace(
      new RegExp(`Pesanan\\s+Online\\s+Baru\\s*#?${escapedId}\\b`, "gi"),
      `Pesanan Baru · ${orderCode}`
    )
    .replace(
      new RegExp(`Pembayaran\\s+Lunas\\s*#?${escapedId}\\s*Siap\\s+ACC`, "gi"),
      `Pembayaran Lunas · ${orderCode}`
    )
    .replace(
      new RegExp(`·\\s*Pesanan\\s*#?${escapedId}\\b`, "gi"),
      `· ${orderCode}`
    )
    .replace(
      new RegExp(`(?<!Urutan\\s)\\b(Pesanan)\\s*#?${escapedId}\\b`, "gi"),
      `$1 ${orderCode}`
    )
    .replace(new RegExp(`(?<!Urutan\\s)#${escapedId}\\b`, "g"), orderCode);
};

const serializeNotification = (notifInstance) => {
  const plain = notifInstance.toJSON ? notifInstance.toJSON() : { ...notifInstance };
  const orderCode = plain.Order ? getOrderCode(plain.Order) : null;
  let title = plain.title;
  let message = plain.message;

  if (orderCode && plain.order_id) {
    title = replaceLegacyOrderRef(title, plain.order_id, orderCode);
    message = replaceLegacyOrderRef(message, plain.order_id, orderCode);
    if (
      (plain.type === "order_status" || plain.type === "new_order") &&
      title &&
      !String(title).includes(orderCode)
    ) {
      title = `${title} · ${orderCode}`;
    }
  }

  delete plain.Order;
  return {
    ...plain,
    order_code: orderCode,
    title,
    message,
  };
};

exports.serializeNotification = serializeNotification;

// 1. Ambil Semua Notifikasi Milik User yang Sedang Login (Read)
exports.getMyNotifications = async (req, res, next) => {
  try {
    const userId = req.user.id;

    // Mengambil notifikasi yang ditujukan khusus untuk user_id tersebut
    // Diurutkan dari yang paling baru masuk (terbaru ke terlama)
    const notifications = await Notification.findAll({
      where: { user_id: userId },
      include: [{ model: Order, attributes: ["id", "order_code", "createdAt"] }],
      order: [["createdAt", "DESC"]],
    });

    return res.status(200).json({
      status: "success",
      data: notifications.map(serializeNotification),
    });
  } catch (error) {
    next(error);
  }
};

// 2. Tandai Satu Notifikasi Sudah Dibaca (Update Status - Mark as Read)
exports.markAsRead = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const userId = req.user.id;
    const { id } = req.params; // ID Notifikasi

    const notification = await Notification.findOne({
      where: { id, user_id: userId },
      transaction: t,
    });

    if (!notification) {
      await t.rollback();
      return res.status(404).json({ message: "Notifikasi tidak ditemukan" });
    }

    await notification.update({ is_read: true }, { transaction: t });
    await t.commit();

    return res.status(200).json({
      status: "success",
      message: "Notifikasi berhasil ditandai sebagai telah dibaca",
      data: notification,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 3. Tandai Semua Notifikasi Sudah Dibaca Sekaligus (Bulk Update)
exports.markAllAsRead = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const userId = req.user.id;

    // Mengubah status semua notifikasi milik user tersebut yang masih bernilai false
    await Notification.update(
      { is_read: true },
      {
        where: { user_id: userId, is_read: false },
        transaction: t,
      },
    );

    await t.commit();

    return res.status(200).json({
      status: "success",
      message: "Semua notifikasi berhasil ditandai sebagai telah dibaca",
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 4. Hapus Satu Notifikasi (Delete)
exports.deleteNotification = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const userId = req.user.id;
    const { id } = req.params;

    const notification = await Notification.findOne({
      where: { id, user_id: userId },
      transaction: t,
    });

    if (!notification) {
      await t.rollback();
      return res.status(404).json({ message: "Notifikasi tidak ditemukan" });
    }

    await notification.destroy({ transaction: t });
    await t.commit();

    return res.status(200).json({
      status: "success",
      message: "Notifikasi berhasil dihapus",
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 5. Hapus Semua Notifikasi Milik User yang Sedang Login (Bulk Delete)
exports.deleteAllNotifications = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const userId = req.user.id;
    const deletedCount = await Notification.destroy({
      where: { user_id: userId },
      transaction: t,
    });
    await t.commit();

    return res.status(200).json({
      status: "success",
      message: "Semua notifikasi berhasil dihapus",
      deletedCount,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};
