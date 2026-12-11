"use strict";

/**
 * Bangun kode pesanan standar Apotek Hadinata: HDN-YYMMDD-0001
 */
const buildOrderCode = (id, createdAt = new Date()) => {
  const numId = Number(id);
  if (!Number.isFinite(numId) || numId <= 0) return "-";

  const dateObj = createdAt ? new Date(createdAt) : new Date();
  const safeDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const yy = String(safeDate.getFullYear()).slice(-2);
  const mm = String(safeDate.getMonth() + 1).padStart(2, "0");
  const dd = String(safeDate.getDate()).padStart(2, "0");
  const seq = String(Math.trunc(numId)).padStart(4, "0");

  return `HDN-${yy}${mm}${dd}-${seq}`;
};

/**
 * Ambil order_code dari objek Order atau fallback deterministik dari id & createdAt.
 */
const getOrderCode = (orderOrId) => {
  if (!orderOrId) return "-";
  if (typeof orderOrId === "object") {
    if (typeof orderOrId.order_code === "string" && orderOrId.order_code.trim()) {
      return orderOrId.order_code.trim();
    }
    if (orderOrId.id) {
      return buildOrderCode(orderOrId.id, orderOrId.createdAt);
    }
    return "-";
  }
  const numId = Number(orderOrId);
  if (!Number.isFinite(numId) || numId <= 0) return String(orderOrId);
  return `HDN-${String(Math.trunc(numId)).padStart(4, "0")}`;
};

module.exports = {
  buildOrderCode,
  getOrderCode,
};
