"use strict";

const crypto = require("crypto");
const { Order, Payment, User, Notification, OrderStatusHistory } = require("../models");
const { restockOrderFefo, finalizeReservedOrderStock } = require("../utils/fefoRestock");
const { getOrderCode } = require("../utils/orderCode");

exports.handleMidtransNotification = async (req, res, next) => {
  try {
    const statusResponse = req.body;

    const transactionStatus = statusResponse.transaction_status;
    const fraudStatus = statusResponse.fraud_status;
    const midtransOrderId = statusResponse.order_id; // Format: ORDER-{id}-{timestamp}

    // 1. Validasi Wajib SHA-512 Signature Key Resmi Midtrans
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (serverKey) {
      if (
        !statusResponse.signature_key ||
        !statusResponse.status_code ||
        !statusResponse.gross_amount ||
        !midtransOrderId
      ) {
        return res.status(401).json({
          status: "error",
          message: "Signature key atau parameter verifikasi Midtrans tidak lengkap.",
        });
      }
      const payloadString = `${midtransOrderId}${statusResponse.status_code}${statusResponse.gross_amount}${serverKey}`;
      const calculatedSignature = crypto.createHash("sha512").update(payloadString).digest("hex");

      if (calculatedSignature !== statusResponse.signature_key) {
        return res.status(401).json({
          status: "error",
          message: "Signature key Midtrans tidak valid.",
        });
      }
    }

    const dbOrderId = midtransOrderId?.split("-")?.[1];
    if (!dbOrderId) {
      return res.status(400).json({ message: "Format Order ID Midtrans tidak valid." });
    }

    const order = await Order.findByPk(dbOrderId);
    const payment = await Payment.findOne({ where: { transaction_reference: midtransOrderId } });

    if (!order || !payment) {
      return res.status(404).json({ message: "Data transaksi tidak ditemukan di sistem internal." });
    }

    // 2. Penentuan Status Pembayaran Midtrans
    if (transactionStatus === "settlement" || transactionStatus === "capture") {
      if (fraudStatus === "challenge") {
        await order.update({ payment_status: "unpaid", order_status: "pending_payment" });
      } else {
        const wasAlreadyPaid = order.payment_status === "paid";
        const prevStatus = order.order_status;
        const nextOrderStatus =
          order.order_status === "pending" || order.order_status === "pending_payment"
            ? "paid"
            : order.order_status;

        await finalizeReservedOrderStock({ orderId: order.id });
        await order.update({ payment_status: "paid", order_status: nextOrderStatus });
        await payment.update({ payment_status: "success", raw_response: JSON.stringify(statusResponse) });

        if (!wasAlreadyPaid) {
          await OrderStatusHistory.create({
            order_id: order.id,
            changed_by: order.user_id,
            old_status: prevStatus,
            new_status: nextOrderStatus,
            notes: "Pembayaran Non-Tunai Midtrans otomatis terverifikasi LUNAS via webhook; menunggu ACC Admin",
          }).catch(() => {});

          const orderCode = getOrderCode(order);
          const admins = await User.findAll({ where: { role: "admin" }, attributes: ["id"] });
          await Notification.bulkCreate([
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
          ]).catch(() => {});
        }
      }
    } else if (
      transactionStatus === "cancel" ||
      transactionStatus === "deny" ||
      transactionStatus === "expire"
    ) {
      const wasActive =
        order.order_status !== "cancelled" &&
        order.order_status !== "expired" &&
        order.order_status !== "completed";

      const isExpire = transactionStatus === "expire";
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
          notePrefix: `Restock otomatis webhook Midtrans (${transactionStatus})`,
        });
      }
    }

    return res.status(200).json({ status: "OK", message: "Webhook Midtrans berhasil diproses." });
  } catch (error) {
    next(error);
  }
};
