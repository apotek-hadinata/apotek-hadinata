"use strict";

const { Op } = require("sequelize");
const {
  Order,
  Payment,
  Shipping,
  DeliveryBatch,
  SystemSetting,
  User,
  Notification,
  OrderStatusHistory,
  sequelize,
} = require("../models");
const { restockOrderFefo } = require("./fefoRestock");
const { getOrderCode } = require("./orderCode");

const parseTimeMinutes = (hhmm, fallback) => {
  if (!hhmm || typeof hhmm !== "string" || !hhmm.includes(":")) return fallback;
  const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  return h * 60 + m;
};

const formatDateLocal = (d) => {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${dy}`;
};

const loadWaveSettings = async (transaction = null) => {
  const rows = await SystemSetting.findAll({ transaction });
  const map = {};
  for (const r of rows) {
    map[r.setting_key] = r.setting_value;
  }

  return {
    maxQuota: Math.max(1, parseInt(map.delivery_batch_max_quota || "10", 10) || 10),
    dispatchPacketThreshold: Math.max(
      1,
      parseInt(map.delivery_dispatch_min_packets || "5", 10) || 5
    ),
    waitMinutes: Math.max(1, parseInt(map.delivery_wave_wait_minutes || "30", 10) || 30),
    shift1Start: map.shift_1_start || "07:00",
    shift1End: map.shift_1_end || "11:00",
    shift2Start: map.shift_2_start || "13:00",
    shift2End: map.shift_2_end || "16:30",
    shift1Enabled: map.shift_1_enabled !== "false",
    shift2Enabled: map.shift_2_enabled !== "false",
    orderCutoffTime: map.order_cutoff_time || "16:00",
    codMaxAmount: Math.max(1, parseInt(map.cod_max_amount || "200000", 10) || 200000),
    maxDeliveryDistanceKm: Math.max(
      1,
      parseFloat(map.max_delivery_distance_km || "25") || 25
    ),
    midtransDeadlineMinutes: Math.max(
      1,
      parseInt(map.midtrans_payment_deadline_minutes || "30", 10) || 30
    ),
  };
};

/**
 * Menentukan target Shift & Tanggal Pengantaran di Sampit:
 * - Shift 1 (07:00–11:00)
 * - Jeda 11:00–13:00 -> otomatis masuk Shift 2 hari ini (13:00–16:30)
 * - Shift 2 (13:00–16:30, batas terima pesanan 16:00)
 * - Lewat 16:00 -> otomatis masuk Shift 1 keesokan hari (07:00–11:00)
 */
const determineTargetShift = (now = new Date(), cfg = {}) => {
  const s1Start = cfg.shift1Start || "07:00";
  const s1End = cfg.shift1End || "11:00";
  const s2Start = cfg.shift2Start || "13:00";
  const s2End = cfg.shift2End || "16:30";
  const orderCutoff = cfg.orderCutoffTime || "16:00";

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const s1EndMins = parseTimeMinutes(s1End, 11 * 60);
  const orderCutoffMins = parseTimeMinutes(orderCutoff, 16 * 60);

  if (nowMins < s1EndMins) {
    return {
      deliveryDate: formatDateLocal(now),
      batchNumber: 1,
      startTime: s1Start,
      endTime: s1End,
    };
  }
  if (nowMins < orderCutoffMins) {
    return {
      deliveryDate: formatDateLocal(now),
      batchNumber: 2,
      startTime: s2Start,
      endTime: s2End,
    };
  }

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return {
    deliveryDate: formatDateLocal(tomorrow),
    batchNumber: 1,
    startTime: s1Start,
    endTime: s1End,
  };
};

/**
 * Mengurutkan rute pengantaran dalam 1 antrean tugas pengantaran Shift dari jarak terdekat ke terjauh.
 */
const recalculateWaveRouteOrder = async (deliveryBatchId, transaction = null) => {
  const shippings = await Shipping.findAll({
    where: {
      delivery_batch_id: deliveryBatchId,
      shipping_status: ["pending", "assigned", "shipping"],
    },
    order: [
      ["distance", "ASC"],
      ["id", "ASC"],
    ],
    transaction,
  });

  for (let i = 0; i < shippings.length; i++) {
    const orderNum = i + 1;
    if (shippings[i].route_order !== orderNum) {
      await shippings[i].update({ route_order: orderNum }, { transaction });
    }
  }
};

/**
 * Mengurutkan urutan tujuan (1, 2, 3...) dari paket aktif yang sedang dibawa satu kurir (jarak terdekat dulu).
 */
const recalculateCourierRouteOrder = async (courierId, transaction = null) => {
  if (!courierId) return;
  const activeShippings = await Shipping.findAll({
    where: {
      admin_id: courierId,
      shipping_status: ["assigned", "shipping"],
    },
    order: [
      ["distance", "ASC"],
      ["id", "ASC"],
    ],
    transaction,
  });

  for (let i = 0; i < activeShippings.length; i++) {
    const orderNum = i + 1;
    if (activeShippings[i].route_order !== orderNum) {
      await activeShippings[i].update({ route_order: orderNum }, { transaction });
    }
  }
};

const getCourierAvailabilitySummary = async (transaction = null) => {
  const couriers = await User.findAll({
    where: { role: "kurir", is_active: true },
    attributes: ["id", "name", "courier_status", "license_plate", "is_active"],
    transaction,
  });
  let available = 0;
  let onDelivery = 0;
  let offline = 0;
  for (const c of couriers) {
    if (c.courier_status === "available") available += 1;
    else if (c.courier_status === "on_delivery") onDelivery += 1;
    else offline += 1;
  }
  return {
    total: couriers.length,
    available,
    on_delivery: onDelivery,
    offline,
    has_available: available > 0,
    all_on_delivery: couriers.length > 0 && available === 0 && onDelivery > 0,
    couriers: couriers.map((c) => ({
      id: c.id,
      name: c.name,
      courier_status: c.courier_status || "offline",
      license_plate: c.license_plate || null,
    })),
  };
};

const hasAvailableCourier = async (transaction = null) => {
  const summary = await getCourierAvailabilitySummary(transaction);
  return summary.has_available;
};

/**
 * Menyinkronkan status antrean Shift (1 Shift = 1 Antrean, tanpa pecah kloter timer 30 menit):
 * - done: seluruh paket sudah selesai / dibatalkan
 * - ready: ada paket siap diantar (ready_to_ship) menunggu diambil kurir
 * - dispatching: ada paket sedang diantar kurir dan tidak ada paket pending siap antar
 * - collecting: ada paket sedang disiapkan/dikemas Admin
 */
const evaluateWavesDispatchState = async ({ transaction = null } = {}) => {
  const openWaves = await DeliveryBatch.findAll({
    where: { status: ["collecting", "waiting_courier", "ready", "dispatching"] },
    include: [
      {
        model: Shipping,
        as: "shippings",
        include: [{ model: Order, attributes: ["id", "order_status"] }],
      },
    ],
    transaction,
  });

  for (const wave of openWaves) {
    const activeShippings = (wave.shippings || []).filter(
      (s) =>
        ["pending", "assigned", "shipping"].includes(s.shipping_status) &&
        !["cancelled", "expired", "rejected", "completed"].includes(s.Order?.order_status)
    );
    if (activeShippings.length === 0) {
      if (wave.status !== "done") {
        await wave.update({ status: "done" }, { transaction });
      }
      continue;
    }

    const hasReadyPending = activeShippings.some(
      (s) => s.shipping_status === "pending" && s.Order?.order_status === "ready_to_ship"
    );
    const hasInTransit = activeShippings.some((s) => ["assigned", "shipping"].includes(s.shipping_status));

    const nextStatus = hasReadyPending ? "ready" : hasInTransit ? "dispatching" : "collecting";
    if (wave.status !== nextStatus) {
      await wave.update({ status: nextStatus, dispatch_trigger: null }, { transaction });
    }
  }
};

/**
 * Menambahkan pesanan yang baru di-ACC Admin ke antrean tugas pengantaran Shift Sampit.
 */
const assignOrderToDeliveryWave = async ({ orderId, transaction = null }) => {
  const shipping = await Shipping.findOne({ where: { order_id: orderId }, transaction });
  if (!shipping) return null;

  if (shipping.delivery_batch_id) {
    const existingBatch = await DeliveryBatch.findByPk(shipping.delivery_batch_id, { transaction });
    if (existingBatch) {
      await evaluateWavesDispatchState({ transaction });
      return existingBatch;
    }
  }

  const cfg = await loadWaveSettings(transaction);
  const now = new Date();
  let target = determineTargetShift(now, cfg);

  if (shipping.preferred_shift === 1 || shipping.preferred_shift === 2) {
    const shiftNum = Number(shipping.preferred_shift);
    const sStart = shiftNum === 1 ? cfg.shift1Start : cfg.shift2Start;
    const sEnd = shiftNum === 1 ? cfg.shift1End : cfg.shift2End;
    const cutoffStr = shiftNum === 1 ? cfg.shift1End : cfg.orderCutoffTime;
    const todayStr = formatDateLocal(now);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const cutoffMins = parseTimeMinutes(cutoffStr, shiftNum === 1 ? 11 * 60 : 16 * 60);

    let chosenDate = shipping.delivery_date || todayStr;
    if (chosenDate < todayStr || (chosenDate === todayStr && nowMins >= cutoffMins)) {
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      chosenDate = formatDateLocal(tomorrow);
    }

    target = {
      deliveryDate: chosenDate,
      batchNumber: shiftNum,
      startTime: sStart,
      endTime: sEnd,
    };
  }

  // Model 1 Shift = 1 Antrean (tidak memecah kloter/wave baru dalam shift yang sama)
  let batch = await DeliveryBatch.findOne({
    where: {
      delivery_date: target.deliveryDate,
      batch_number: target.batchNumber,
    },
    order: [["id", "ASC"]],
    transaction,
  });

  if (!batch) {
    batch = await DeliveryBatch.create(
      {
        delivery_date: target.deliveryDate,
        batch_number: target.batchNumber,
        wave_number: 1,
        start_time: target.startTime,
        end_time: target.endTime,
        capacity: cfg.maxQuota,
        wave_started_at: now,
        status: "collecting",
      },
      { transaction }
    );
  } else {
    const patch = {};
    if (!batch.wave_started_at) patch.wave_started_at = now;
    if (batch.status === "done") patch.status = "collecting";
    if (batch.capacity !== cfg.maxQuota) patch.capacity = cfg.maxQuota;
    if (Object.keys(patch).length > 0) {
      await batch.update(patch, { transaction });
    }
  }

  await shipping.update(
    {
      delivery_batch_id: batch.id,
      delivery_date: target.deliveryDate,
    },
    { transaction }
  );

  await recalculateWaveRouteOrder(batch.id, transaction);
  await evaluateWavesDispatchState({ transaction });

  return batch;
};

/**
 * Melepaskan otomatis pesanan Midtrans yang melewati batas pembayaran 30 menit:
 * - status order & payment -> 'expired'
 * - reserved_stock dikurangi dan stock dikembalikan ke kloter batch asal
 */
const releaseExpiredMidtransOrders = async () => {
  const now = new Date();
  const expiredOrders = await Order.findAll({
    where: {
      payment_status: "unpaid",
      order_status: ["pending", "pending_payment"],
      payment_deadline: { [Op.ne]: null, [Op.lte]: now },
    },
    include: [{ model: Payment }],
  });

  for (const ord of expiredOrders) {
    const t = await sequelize.transaction();
    try {
      const freshOrder = await Order.findByPk(ord.id, { transaction: t });
      if (
        !freshOrder ||
        freshOrder.payment_status !== "unpaid" ||
        !["pending", "pending_payment"].includes(freshOrder.order_status)
      ) {
        await t.rollback();
        continue;
      }

      const oldStatus = freshOrder.order_status;
      await freshOrder.update(
        { order_status: "expired", payment_status: "expired" },
        { transaction: t }
      );
      await Payment.update(
        { payment_status: "expired" },
        { where: { order_id: freshOrder.id }, transaction: t }
      );

      await restockOrderFefo({
        orderId: freshOrder.id,
        actorId: null,
        notePrefix: "Pembatalan otomatis melewati batas bayar Midtrans 30 menit",
        releaseReserved: true,
        transaction: t,
      });

      await OrderStatusHistory.create(
        {
          order_id: freshOrder.id,
          changed_by: null,
          old_status: oldStatus,
          new_status: "expired",
          notes: "Melewati batas waktu pembayaran Midtrans 30 menit",
        },
        { transaction: t }
      ).catch(() => {});

      const expiredOrderCode = getOrderCode(freshOrder);
      await Notification.create(
        {
          user_id: freshOrder.user_id,
          title: `Pesanan Kedaluwarsa · ${expiredOrderCode}`,
          message: `Batas waktu pembayaran 30 menit untuk pesanan ${expiredOrderCode} telah berakhir. Pesanan dibatalkan otomatis.`,
          type: "order_status",
          order_id: freshOrder.id,
        },
        { transaction: t }
      ).catch(() => {});

      await t.commit();
    } catch (err) {
      await t.rollback();
      console.warn("Expired Midtrans cleanup warning:", err.message);
    }
  }

  return expiredOrders.length;
};

const countShiftOrders = async ({ shiftNumber, deliveryDate, transaction = null }) => {
  const rows = await Shipping.findAll({
    include: [
      {
        model: Order,
        required: true,
        attributes: ["id", "order_status"],
        where: {
          order_status: { [Op.notIn]: ["cancelled", "rejected", "expired"] },
        },
      },
      {
        model: DeliveryBatch,
        as: "deliveryBatch",
        required: false,
        attributes: ["id", "batch_number", "delivery_date"],
      },
    ],
    transaction,
  });

  let count = 0;
  for (const s of rows) {
    const rowShift = s.deliveryBatch?.batch_number || s.preferred_shift;
    const rowDate = s.deliveryBatch?.delivery_date || s.delivery_date;
    if (Number(rowShift) === Number(shiftNumber) && (!rowDate || rowDate === deliveryDate)) {
      count += 1;
    }
  }
  return count;
};

const isWithinOrderingHours = (now = new Date(), cfg = {}) => {
  const s1Start = cfg.shift1Start || "07:00";
  const orderCutoff = cfg.orderCutoffTime || "16:00";
  const s1StartMins = parseTimeMinutes(s1Start, 7 * 60);
  const cutoffMins = parseTimeMinutes(orderCutoff, 16 * 60);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const isBeforeOpen = nowMins < s1StartMins;
  const isAfterCutoff = nowMins >= cutoffMins;
  return {
    isBeforeOpen,
    isAfterCutoff,
    isOrderingOpen: !isBeforeOpen && !isAfterCutoff,
    nowMins,
    s1StartMins,
    cutoffMins,
    windowLabel: `${s1Start.replace(":", ".")} – ${orderCutoff.replace(":", ".")} WIB`,
  };
};

const getShiftAvailability = async ({ transaction = null } = {}) => {
  const cfg = await loadWaveSettings(transaction);
  const now = new Date();
  const todayStr = formatDateLocal(now);

  const hourState = isWithinOrderingHours(now, cfg);
  const s1EndMins = parseTimeMinutes(cfg.shift1End, 11 * 60);

  const [s1Used, s2Used] = await Promise.all([
    countShiftOrders({ shiftNumber: 1, deliveryDate: todayStr, transaction }),
    countShiftOrders({ shiftNumber: 2, deliveryDate: todayStr, transaction }),
  ]);

  const s1TimePassed = hourState.isBeforeOpen || hourState.nowMins >= s1EndMins || hourState.isAfterCutoff;
  const s2TimePassed = !hourState.isOrderingOpen;

  return {
    quota: cfg.maxQuota,
    is_ordering_open: hourState.isOrderingOpen,
    is_before_open: hourState.isBeforeOpen,
    is_after_cutoff: hourState.isAfterCutoff,
    ordering_window: hourState.windowLabel,
    shift_1: {
      date: todayStr,
      used: s1Used,
      remaining: Math.max(0, cfg.maxQuota - s1Used),
      enabled: cfg.shift1Enabled,
      time_passed: s1TimePassed,
      is_full: s1Used >= cfg.maxQuota,
      available: cfg.shift1Enabled && s1Used < cfg.maxQuota && !s1TimePassed,
    },
    shift_2: {
      date: todayStr,
      used: s2Used,
      remaining: Math.max(0, cfg.maxQuota - s2Used),
      enabled: cfg.shift2Enabled,
      time_passed: s2TimePassed,
      is_full: s2Used >= cfg.maxQuota,
      available: cfg.shift2Enabled && s2Used < cfg.maxQuota && !s2TimePassed,
    },
  };
};

module.exports = {
  loadWaveSettings,
  isWithinOrderingHours,
  determineTargetShift,
  getCourierAvailabilitySummary,
  hasAvailableCourier,
  countShiftOrders,
  getShiftAvailability,
  recalculateWaveRouteOrder,
  recalculateCourierRouteOrder,
  evaluateWavesDispatchState,
  assignOrderToDeliveryWave,
  releaseExpiredMidtransOrders,
  formatDateLocal,
};

