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
    where: { delivery_batch_id: deliveryBatchId },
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
 * Mengevaluasi pemicu keberangkatan pada semua antrean Shift collecting/waiting_courier:
 * 1) timer_30m tercapai sejak wave_started_at
 * 2) quota_full tercapai (>= dispatchPacketThreshold [5 paket] atau >= capacity shift)
 * 3) shift_close tercapai (>= end_time pada delivery_date)
 */
const evaluateWavesDispatchState = async ({ transaction = null } = {}) => {
  const cfg = await loadWaveSettings(transaction);
  const now = new Date();
  const courierStandby = await hasAvailableCourier(transaction);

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
    const count = activeShippings.length;
    if (count === 0) {
      await wave.update({ status: "done" }, { transaction });
      continue;
    }

    if (wave.status === "dispatching") continue;

    let trigger = wave.dispatch_trigger || null;

    if (!trigger) {
      if (count >= wave.capacity || count >= cfg.dispatchPacketThreshold) {
        trigger = "quota_full";
      } else if (wave.wave_started_at) {
        const deadlineMs = new Date(wave.wave_started_at).getTime() + cfg.waitMinutes * 60 * 1000;
        if (now.getTime() >= deadlineMs) {
          trigger = "timer_30m";
        }
      }

      if (!trigger && wave.end_time) {
        const todayStr = formatDateLocal(now);
        const nowMins = now.getHours() * 60 + now.getMinutes();
        const endMins = parseTimeMinutes(wave.end_time, 16 * 60 + 30);
        if (wave.delivery_date < todayStr || (wave.delivery_date === todayStr && nowMins >= endMins)) {
          trigger = "shift_close";
        }
      }
    }

    if (trigger) {
      const nextStatus = courierStandby ? "ready" : "waiting_courier";
      if (wave.dispatch_trigger !== trigger || wave.status !== nextStatus) {
        await wave.update({ dispatch_trigger: trigger, status: nextStatus }, { transaction });
      }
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

  const existingWaves = await DeliveryBatch.findAll({
    where: {
      delivery_date: target.deliveryDate,
      batch_number: target.batchNumber,
    },
    include: [{ model: Shipping, as: "shippings" }],
    order: [["wave_number", "ASC"]],
    transaction,
  });

  let batch = existingWaves.find(
    (w) => w.status === "collecting" && (w.shippings || []).length < (w.capacity || cfg.maxQuota)
  );

  if (!batch) {
    const nextWaveNum = existingWaves.reduce((max, w) => Math.max(max, w.wave_number || 1), 0) + 1;
    batch = await DeliveryBatch.create(
      {
        delivery_date: target.deliveryDate,
        batch_number: target.batchNumber,
        wave_number: nextWaveNum,
        start_time: target.startTime,
        end_time: target.endTime,
        capacity: cfg.maxQuota,
        wave_started_at: now,
        status: "collecting",
      },
      { transaction }
    );
  } else if (!batch.wave_started_at) {
    await batch.update({ wave_started_at: now }, { transaction });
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

      await Notification.create(
        {
          user_id: freshOrder.user_id,
          title: `Pesanan #${freshOrder.id} Kedaluwarsa`,
          message: `Batas waktu pembayaran Midtrans 30 menit untuk pesanan #${freshOrder.id} telah berakhir. Stok obat telah dikembalikan ke apotek.`,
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

const getShiftAvailability = async ({ transaction = null } = {}) => {
  const cfg = await loadWaveSettings(transaction);
  const now = new Date();
  const todayStr = formatDateLocal(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatDateLocal(tomorrow);

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const s1EndMins = parseTimeMinutes(cfg.shift1End, 11 * 60);
  const cutoffMins = parseTimeMinutes(cfg.orderCutoffTime, 16 * 60);

  const s1TodayOpen = nowMins < s1EndMins;
  const s2TodayOpen = nowMins < cutoffMins;
  const isAfterCutoff = !s2TodayOpen;

  const s1Date = s1TodayOpen ? todayStr : tomorrowStr;
  const s2Date = s2TodayOpen ? todayStr : tomorrowStr;

  const [s1Used, s2Used] = await Promise.all([
    countShiftOrders({ shiftNumber: 1, deliveryDate: s1Date, transaction }),
    countShiftOrders({ shiftNumber: 2, deliveryDate: s2Date, transaction }),
  ]);

  const s1TimePassed = !s1TodayOpen && !isAfterCutoff;

  return {
    quota: cfg.maxQuota,
    is_after_cutoff: isAfterCutoff,
    shift_1: {
      date: s1Date,
      used: s1Used,
      remaining: Math.max(0, cfg.maxQuota - s1Used),
      enabled: cfg.shift1Enabled,
      time_passed: s1TimePassed,
      is_full: s1Used >= cfg.maxQuota,
      available: cfg.shift1Enabled && s1Used < cfg.maxQuota && !s1TimePassed,
    },
    shift_2: {
      date: s2Date,
      used: s2Used,
      remaining: Math.max(0, cfg.maxQuota - s2Used),
      enabled: cfg.shift2Enabled,
      time_passed: false,
      is_full: s2Used >= cfg.maxQuota,
      available: cfg.shift2Enabled && s2Used < cfg.maxQuota,
    },
  };
};

module.exports = {
  loadWaveSettings,
  determineTargetShift,
  getCourierAvailabilitySummary,
  hasAvailableCourier,
  countShiftOrders,
  getShiftAvailability,
  recalculateWaveRouteOrder,
  evaluateWavesDispatchState,
  assignOrderToDeliveryWave,
  releaseExpiredMidtransOrders,
};

