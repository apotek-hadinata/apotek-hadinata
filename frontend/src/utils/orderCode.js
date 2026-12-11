/**
 * Format kode pesanan standar Apotek Hadinata: HDN-YYMMDD-0001
 */
export const formatOrderCode = (orderOrId, fallbackCreatedAt = null) => {
  if (!orderOrId) return "-";

  if (typeof orderOrId === "object") {
    if (typeof orderOrId.order_code === "string" && orderOrId.order_code.trim()) {
      return orderOrId.order_code.trim();
    }
    const numId = Number(orderOrId.id ?? orderOrId.order_id);
    if (!Number.isFinite(numId) || numId <= 0) return "-";

    const rawDate = orderOrId.createdAt || fallbackCreatedAt;
    if (!rawDate) {
      return `HDN-${String(Math.trunc(numId)).padStart(4, "0")}`;
    }
    const d = new Date(rawDate);
    if (Number.isNaN(d.getTime())) {
      return `HDN-${String(Math.trunc(numId)).padStart(4, "0")}`;
    }
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `HDN-${yy}${mm}${dd}-${String(Math.trunc(numId)).padStart(4, "0")}`;
  }

  const numId = Number(orderOrId);
  if (!Number.isFinite(numId) || numId <= 0) return String(orderOrId);
  if (fallbackCreatedAt) {
    return formatOrderCode({ id: numId, createdAt: fallbackCreatedAt });
  }
  return `HDN-${String(Math.trunc(numId)).padStart(4, "0")}`;
};

const normalizePhoneDigits = (value = "") => {
  const digits = String(value || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("62")) return `0${digits.slice(2)}`;
  return digits;
};

/**
 * Pencarian pesanan admin: kode pesanan (HDN-...), nomor urut exact, nama, nomor HP, alamat, atau referensi pembayaran.
 */
export const matchesOrderSearch = (order, rawQuery = "") => {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) return true;

  const orderCode = formatOrderCode(order).toLowerCase();
  const customerName = String(
    order?.recipient_name || order?.customer?.name || order?.User?.name || ""
  ).toLowerCase();
  const address = String(
    order?.shipping_address || order?.Shipping?.shipping_address || ""
  ).toLowerCase();
  const phoneRaw = String(
    order?.recipient_phone || order?.customer?.phone || order?.User?.phone || ""
  );
  const txRef = String(order?.Payments?.[0]?.transaction_reference || "").toLowerCase();

  // Jika input murni angka (misal "5", "0015", atau "0812..."):
  // - < 4 digit: wajib cocok persis dengan id pesanan agar cari "2" tidak memunculkan 12, 20, 21, atau nomor HP
  // - >= 4 digit: cocokkan exact id, potongan kode pesanan (tanggal/urutan), atau nomor HP
  if (/^\d+$/.test(q)) {
    const numQuery = Number(q);
    if (Number(order?.id) === numQuery) return true;
    if (q.length >= 4) {
      if (orderCode.includes(q)) return true;
      const phoneNorm = normalizePhoneDigits(phoneRaw);
      const qNorm = normalizePhoneDigits(q);
      if (phoneNorm && (phoneNorm.includes(qNorm) || phoneRaw.replace(/[^0-9]/g, "").includes(q))) {
        return true;
      }
    }
    return false;
  }

  if (orderCode.includes(q) || customerName.includes(q) || address.includes(q) || txRef.includes(q)) {
    return true;
  }

  // Pencarian nomor HP dengan format bertanda hubung/spasi/+62 (misal "+62 812-3456")
  const qDigits = normalizePhoneDigits(q);
  if (qDigits.length >= 4) {
    const phoneNorm = normalizePhoneDigits(phoneRaw);
    if (phoneNorm && phoneNorm.includes(qDigits)) return true;
  }

  return false;
};
