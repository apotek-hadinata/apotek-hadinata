"use strict";

const { getOrderCode } = require("./orderCode");

/**
 * Menormalkan nomor HP Indonesia ke format 628... untuk WhatsApp Gateway (Fonnte).
 */
const normalizeWhatsAppNumber = (phone) => {
  const digits = String(phone || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith("8")) {
    return `62${digits}`;
  }
  return digits;
};

/**
 * Mengirim pesan WhatsApp menggunakan Fonnte API jika `FONNTE_TOKEN` diatur di environment.
 * Jika kosong, otomatis berjalan pada mode simulasi lokal (Rp 0) untuk demo/pengujian Capstone.
 */
const sendWhatsAppMessage = async ({ target, message }) => {
  const normalizedTarget = normalizeWhatsAppNumber(target);
  const token = String(process.env.FONNTE_TOKEN || "").trim();

  if (!normalizedTarget) {
    return { mode: "skipped", sent: false, target: "", reason: "Nomor tujuan kosong" };
  }

  if (!token) {
    console.info(`[WA Simulation -> ${normalizedTarget}] ${message}`);
    return {
      mode: "simulation",
      sent: true,
      target: normalizedTarget,
      preview: message,
    };
  }

  try {
    const params = new URLSearchParams();
    params.append("target", normalizedTarget);
    params.append("message", message);

    const res = await fetch("https://api.fonnte.com/send", {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || payload.status === false) {
      console.warn("Fonnte API fallback simulation:", payload);
      return {
        mode: "simulation_fallback",
        sent: true,
        target: normalizedTarget,
        preview: message,
        gateway_error: payload?.reason || `HTTP ${res.status}`,
      };
    }

    return {
      mode: "fonnte",
      sent: true,
      target: normalizedTarget,
      response: payload,
    };
  } catch (err) {
    console.warn("Fonnte network fallback simulation:", err.message);
    return {
      mode: "simulation_fallback",
      sent: true,
      target: normalizedTarget,
      preview: message,
      gateway_error: err.message,
    };
  }
};

/**
 * Format pesan nota digital pesanan selesai via WhatsApp (AD-K03).
 */
const formatReceiptWhatsAppMessage = (order, courierName = "Kurir Internal") => {
  const total = Number(order?.total_payment || 0).toLocaleString("id-ID");
  const recipient = order?.recipient_name || "Pelanggan";
  const orderCode = getOrderCode(order);
  return (
    `*APOTEK HADINATA SAMPIT — NOTA DIGITAL*\n` +
    `Halo ${recipient}, Pesanan *${orderCode}* telah diterima dengan baik.\n` +
    `Total Lunas: *Rp ${total}*\n` +
    `Diantar oleh: ${courierName}\n` +
    `Terima kasih telah mempercayakan kebutuhan obat non-resep Anda di Apotek Hadinata.`
  );
};

module.exports = {
  normalizeWhatsAppNumber,
  sendWhatsAppMessage,
  formatReceiptWhatsAppMessage,
};
