"use strict";

const crypto = require("crypto");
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

const isOtpIdConfigured = () => Boolean(String(process.env.OTP_ID_API_KEY || "").trim());

const OTP_ID_ERROR_MESSAGES = {
  UNAUTHORIZED: "Konfigurasi layanan OTP belum valid. Hubungi Admin Apotek.",
  IP_NOT_ALLOWED: "Alamat server belum diizinkan pada layanan OTP.",
  INVALID_NUMBER: "Format nomor WhatsApp tidak valid.",
  INSUFFICIENT_BALANCE: "Saldo layanan OTP WhatsApp apotek sedang habis. Hubungi Admin Apotek.",
  RATE_LIMITED: "Layanan OTP sedang sibuk. Coba lagi beberapa saat.",
  DESTINATION_RATE_LIMITED: "Terlalu banyak permintaan OTP ke nomor ini. Tunggu beberapa menit.",
  CHANNEL_UNAVAILABLE: "Layanan pengiriman OTP WhatsApp sedang gangguan sementara.",
  OTP_EXPIRED: "Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode.",
  TOO_MANY_ATTEMPTS: "Terlalu banyak percobaan kode salah. Silakan kirim ulang kode OTP baru.",
  ALREADY_USED: "Kode OTP ini sudah pernah digunakan. Silakan minta kode baru.",
  OTP_NOT_FOUND: "Sesi kode OTP tidak ditemukan atau sudah kedaluwarsa.",
};

/**
 * Meminta kode OTP 6 digit lewat API resmi OTP.ID (`POST /v3/request`, bebas scan QR).
 */
const requestOtpId = async ({
  destination,
  brand = "Apotek Hadinata",
  otpLength = 6,
  ttl = 120,
  channel = String(process.env.OTP_ID_CHANNEL || "whatsapp").trim() || "whatsapp",
  externalId = `hdn-${crypto.randomUUID()}`,
}) => {
  const apiKey = String(process.env.OTP_ID_API_KEY || "").trim();
  const normalizedTarget = normalizeWhatsAppNumber(destination);
  if (!apiKey) {
    return { ok: false, status: 500, message: "OTP_ID_API_KEY belum diatur." };
  }
  if (!normalizedTarget) {
    return { ok: false, status: 400, message: "Nomor WhatsApp tidak valid." };
  }

  try {
    const res = await fetch("https://api.otp.id/v3/request", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        channel,
        destination: normalizedTarget,
        brand,
        otp_length: otpLength,
        ttl,
        external_id: externalId,
      }),
    });
    const payload = await res.json().catch(() => ({}));
    const errCode = payload?.error?.code;
    const data = payload?.data;
    const otpId = data?.otp_id;

    if (!res.ok || !payload?.success || !otpId) {
      console.warn("OTP.ID request error:", res.status, errCode || "UNKNOWN");
      const errMsg =
        OTP_ID_ERROR_MESSAGES[errCode] ||
        (typeof payload?.error === "string" ? payload.error : payload?.error?.message) ||
        payload?.message ||
        "Gagal mengirim kode OTP melalui OTP.ID.";
      return {
        ok: false,
        status: res.status >= 400 ? res.status : 502,
        code: errCode || null,
        message: errMsg,
      };
    }

    if (data.status === "failed") {
      console.warn("OTP.ID delivery failed:", data.failure?.code || "DELIVERY_FAILED");
      return {
        ok: false,
        status: 400,
        code: data.failure?.code || "DELIVERY_FAILED",
        message: data.failure?.message || "Nomor tujuan tidak dapat menerima OTP WhatsApp.",
      };
    }

    if (typeof data.last_balance === "number" && data.last_balance < 1000) {
      console.warn(`[OTP.ID LOW BALANCE] Sisa kredit OTP.ID tinggal Rp ${data.last_balance}`);
    }

    return {
      ok: true,
      otpId: String(otpId),
      expiresAt: data.expires_at || null,
      lastBalance: data.last_balance ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      message: `Koneksi ke layanan OTP.ID gagal: ${err.message}`,
    };
  }
};

/**
 * Memverifikasi kode OTP 6 digit dengan transaksi OTP.ID (`POST /v3/verify`).
 */
const verifyOtpId = async ({ otpId, otp }) => {
  const apiKey = String(process.env.OTP_ID_API_KEY || "").trim();
  const cleanId = String(otpId || "").trim();
  const cleanOtp = String(otp || "").trim();
  if (!apiKey || !cleanId || !cleanOtp) {
    return { ok: false, message: "Kode OTP tidak valid atau sudah kedaluwarsa." };
  }

  try {
    const res = await fetch("https://api.otp.id/v3/verify", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ otp_id: cleanId, otp: cleanOtp }),
    });
    const payload = await res.json().catch(() => ({}));
    const errCode = payload?.error?.code;

    if (res.ok && payload?.success !== false && payload?.data) {
      if (payload.data.verified === true) {
        return { ok: true };
      }
      if (payload.data.verified === false) {
        return { ok: false, reason: payload.data.reason || "mismatch", message: "Kode OTP WhatsApp tidak sesuai." };
      }
    }

    const isTerminal =
      res.status === 422 ||
      res.status === 404 ||
      ["OTP_EXPIRED", "TOO_MANY_ATTEMPTS", "ALREADY_USED", "OTP_NOT_FOUND"].includes(errCode);

    return {
      ok: false,
      expired: isTerminal,
      code: errCode || null,
      message:
        OTP_ID_ERROR_MESSAGES[errCode] ||
        payload?.error?.message ||
        payload?.message ||
        (isTerminal
          ? "Kode OTP sudah kedaluwarsa atau melebihi batas percobaan."
          : "Kode OTP WhatsApp tidak sesuai."),
    };
  } catch (err) {
    return { ok: false, message: `Gagal memverifikasi kode OTP: ${err.message}` };
  }
};

module.exports = {
  normalizeWhatsAppNumber,
  sendWhatsAppMessage,
  formatReceiptWhatsAppMessage,
  isOtpIdConfigured,
  requestOtpId,
  verifyOtpId,
};
