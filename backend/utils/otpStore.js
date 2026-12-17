"use strict";

const crypto = require("crypto");
const { normalizeWhatsAppNumber } = require("./whatsappService");

const ONE_HOUR_MS = 60 * 60 * 1000;
const rateBuckets = new Map();
const registerOtpMap = new Map();

/**
 * Mengecek & mencatat batas pengiriman OTP maksimal `maxPerHour` kali per jam per key.
 */
const checkRateLimit = (key, maxPerHour = 3) => {
  const now = Date.now();
  const prev = (rateBuckets.get(key) || []).filter((ts) => now - ts < ONE_HOUR_MS);
  if (prev.length >= maxPerHour) {
    rateBuckets.set(key, prev);
    return {
      allowed: false,
      remaining: 0,
      message: `Batas pengiriman kode OTP maksimal ${maxPerHour} kali per jam tercapai. Silakan coba lagi nanti.`,
    };
  }
  prev.push(now);
  rateBuckets.set(key, prev);
  return {
    allowed: true,
    remaining: Math.max(0, maxPerHour - prev.length),
  };
};

/**
 * Membuat kode OTP 6 digit untuk registrasi Pelanggan via WhatsApp (berlaku default 2 menit).
 */
const createRegisterOtp = (phone, ttlMinutes = 2) => {
  const key = normalizeWhatsAppNumber(phone);
  if (!key) {
    return { ok: false, status: 400, message: "Nomor WhatsApp tidak valid." };
  }

  const rate = checkRateLimit(`register:${key}`, 3);
  if (!rate.allowed) {
    return { ok: false, status: 429, message: rate.message };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  registerOtpMap.set(key, {
    code,
    expiresAtMs: expiresAt.getTime(),
  });

  return {
    ok: true,
    code,
    expiresAt,
    normalizedPhone: key,
  };
};

/**
 * Memverifikasi dan menghapus kode OTP registrasi sekali pakai.
 */
const verifyRegisterOtp = (phone, code) => {
  const key = normalizeWhatsAppNumber(phone);
  const entry = registerOtpMap.get(key);
  if (!entry) {
    return { ok: false, message: "Kode OTP belum diminta atau sudah kedaluwarsa." };
  }
  if (Date.now() > entry.expiresAtMs) {
    registerOtpMap.delete(key);
    return { ok: false, message: "Kode OTP sudah kedaluwarsa (batas 2 menit)." };
  }
  if (String(code || "").trim() !== entry.code) {
    return { ok: false, message: "Kode OTP WhatsApp tidak sesuai." };
  }
  registerOtpMap.delete(key);
  return { ok: true };
};

const setExternalRegisterOtp = (phone, otpId, ttlMinutes = 2) => {
  const key = normalizeWhatsAppNumber(phone);
  if (!key || !otpId) {
    return { ok: false, status: 400, message: "Data OTP eksternal tidak valid." };
  }
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  registerOtpMap.set(key, {
    provider: "otp_id",
    otpId: String(otpId),
    expiresAtMs: expiresAt.getTime(),
  });
  return { ok: true, expiresAt, normalizedPhone: key };
};

const getRegisterOtpEntry = (phone) => {
  const key = normalizeWhatsAppNumber(phone);
  return registerOtpMap.get(key) || null;
};

const clearRegisterOtpEntry = (phone) => {
  const key = normalizeWhatsAppNumber(phone);
  registerOtpMap.delete(key);
};

const clearOtpStoreForTest = () => {
  rateBuckets.clear();
  registerOtpMap.clear();
};

module.exports = {
  checkRateLimit,
  createRegisterOtp,
  verifyRegisterOtp,
  setExternalRegisterOtp,
  getRegisterOtpEntry,
  clearRegisterOtpEntry,
  clearOtpStoreForTest,
};
