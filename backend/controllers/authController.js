"use strict";
const crypto = require("crypto");
const { Op } = require("sequelize");
const { User, PasswordResetToken, sequelize } = require("../models");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const {
  sendWhatsAppMessage,
  normalizeWhatsAppNumber,
  isOtpIdConfigured,
  requestOtpId,
  verifyOtpId,
} = require("../utils/whatsappService");
const {
  createRegisterOtp,
  verifyRegisterOtp,
  checkRateLimit,
  setExternalRegisterOtp,
  getRegisterOtpEntry,
  clearRegisterOtpEntry,
} = require("../utils/otpStore");
const {
  isValidPersonName,
  isValidPhone,
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
  verifyEmailDeliverability,
} = require("../utils/inputValidators");

const serializeUserSafe = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  address: user.address,
  role: user.role,
  courier_status: user.courier_status || (user.role === "kurir" ? "offline" : null),
  is_active: user.is_active !== false,
  cod_blocked: Boolean(user.cod_blocked),
  license_plate: user.license_plate || null,
});

// 0. Request OTP WhatsApp Registrasi Pelanggan (6 digit, berlaku 2 menit, maks 3x/jam)
exports.requestRegisterOtp = async (req, res, next) => {
  try {
    const { email, phone } = req.body;
    const cleanPhone = String(phone || "").trim();
    if (!isValidPhone(cleanPhone)) {
      return res.status(400).json({
        message: "Nomor WhatsApp harus nomor Indonesia valid (10–13 digit, contoh: 0812xxxxxxxx).",
      });
    }

    if (email) {
      const normalizedEmail = String(email).trim().toLowerCase();
      const emailCheck = await verifyEmailDeliverability(normalizedEmail);
      if (!emailCheck.ok) {
        return res.status(400).json({ message: emailCheck.message });
      }
      const existingEmail = await User.findOne({ where: { email: normalizedEmail } });
      if (existingEmail) {
        return res.status(409).json({ message: "Email sudah terdaftar, silakan gunakan email lain." });
      }
    }

    const normalizedWa = normalizeWhatsAppNumber(cleanPhone);
    const localWa = normalizedWa.startsWith("62") ? `0${normalizedWa.slice(2)}` : cleanPhone;
    const existingPhone = await User.findOne({
      where: {
        [Op.or]: [{ phone: cleanPhone }, { phone: localWa }, { phone: normalizedWa }, { phone: `+${normalizedWa}` }],
      },
    });
    if (existingPhone) {
      return res.status(409).json({
        message: "Nomor WhatsApp sudah terdaftar. Silakan masuk atau gunakan nomor lain.",
      });
    }

    if (isOtpIdConfigured()) {
      const rate = checkRateLimit(`register:${normalizedWa}`, 3);
      if (!rate.allowed) {
        return res.status(429).json({ message: rate.message });
      }
      const otpIdRes = await requestOtpId({
        destination: cleanPhone,
        brand: "Apotek Hadinata",
        otpLength: 6,
        ttl: 120,
      });
      if (!otpIdRes.ok) {
        return res.status(otpIdRes.status || 502).json({
          message: otpIdRes.message || "Gagal mengirim kode OTP WhatsApp.",
        });
      }
      const saved = setExternalRegisterOtp(cleanPhone, otpIdRes.otpId, 2);
      return res.status(200).json({
        status: "success",
        message: "Kode OTP 6 digit telah dikirim ke WhatsApp (berlaku 2 menit).",
        expires_at: saved.expiresAt,
        wa_mode: "otp_id",
      });
    }

    const otpResult = createRegisterOtp(cleanPhone, 2);
    if (!otpResult.ok) {
      return res.status(otpResult.status || 400).json({ message: otpResult.message });
    }

    const waRes = await sendWhatsAppMessage({
      target: phone,
      message: `*APOTEK HADINATA*\nKode OTP registrasi akun Anda adalah *${otpResult.code}*. Berlaku 2 menit. Jangan bagikan kode ini kepada siapa pun.`,
    });

    const payload = {
      status: "success",
      message: "Kode OTP 6 digit telah dikirim ke WhatsApp (berlaku 2 menit).",
      expires_at: otpResult.expiresAt,
      wa_mode: waRes.mode,
    };

    if (process.env.NODE_ENV !== "production") {
      payload.demo_otp = otpResult.code;
    }

    return res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
};

// 1. Register
exports.register = async (req, res, next) => {
  try {
    const { name, email, phone, password, address, otp_code } = req.body;
    const normalizedEmail = String(email).trim().toLowerCase();
    const emailCheck = await verifyEmailDeliverability(normalizedEmail);
    if (!emailCheck.ok) {
      return res.status(400).json({ message: emailCheck.message });
    }

    const existingUser = await User.findOne({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ message: "Email sudah terdaftar, silakan gunakan email lain." });
    }

    const cleanPhone = String(phone || "").trim();
    const normalizedWa = normalizeWhatsAppNumber(cleanPhone);
    const localWa = normalizedWa.startsWith("62") ? `0${normalizedWa.slice(2)}` : cleanPhone;
    const existingPhone = await User.findOne({
      where: {
        [Op.or]: [{ phone: cleanPhone }, { phone: localWa }, { phone: normalizedWa }, { phone: `+${normalizedWa}` }],
      },
    });
    if (existingPhone) {
      return res.status(409).json({
        message: "Nomor WhatsApp sudah terdaftar. Silakan masuk atau gunakan nomor lain.",
      });
    }

    if (!otp_code || !String(otp_code).trim()) {
      return res.status(400).json({
        message: "Kode OTP WhatsApp wajib diisi. Minta kode OTP terlebih dahulu sebelum mendaftar.",
      });
    }
    const existingEntry = getRegisterOtpEntry(phone);
    let otpCheck;
    if (existingEntry?.provider === "otp_id") {
      if (Date.now() > existingEntry.expiresAtMs) {
        clearRegisterOtpEntry(phone);
        otpCheck = { ok: false, message: "Kode OTP sudah kedaluwarsa (batas 2 menit)." };
      } else {
        otpCheck = await verifyOtpId({ otpId: existingEntry.otpId, otp: otp_code });
        if (otpCheck.ok || otpCheck.expired) {
          clearRegisterOtpEntry(phone);
        }
      }
    } else {
      otpCheck = verifyRegisterOtp(phone, otp_code);
    }
    if (!otpCheck.ok) {
      return res.status(400).json({ message: otpCheck.message });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      phone: phone ? String(phone).trim() : null,
      password: hashedPassword,
      address: address ? String(address).trim() : null,
      role: "user", // Keamanan: pendaftaran publik selalu berstatus 'user'
      is_active: true,
      cod_blocked: false,
    });

    return res.status(201).json({
      status: "success",
      message: "Registrasi berhasil! Silakan masuk ke akun Anda",
      user: serializeUserSafe(newUser),
    });
  } catch (error) {
    next(error);
  }
};

// 2. Login (Email atau Nomor WhatsApp + Lockout 5x salah: 5m Pelanggan / 15m Admin & Kurir)
exports.login = async (req, res, next) => {
  try {
    const { email, password, portal } = req.body;
    const isEmailOnlyPortal = portal === "admin" || portal === "kurir";
    const rawIdentifier = String(email || "").trim();
    const normalizedEmail = rawIdentifier.toLowerCase();
    const normalizedPhone = normalizeWhatsAppNumber(rawIdentifier);
    const localPhone = normalizedPhone.startsWith("62") ? `0${normalizedPhone.slice(2)}` : rawIdentifier;

    const candidates = [{ email: normalizedEmail }];
    if (!isEmailOnlyPortal && !rawIdentifier.includes("@")) {
      candidates.push({ phone: rawIdentifier }, { phone: localPhone }, { phone: normalizedPhone });
    }

    const user = await User.findOne({ where: { [Op.or]: candidates } });
    if (!user) {
      const notFoundLabel = isEmailOnlyPortal || rawIdentifier.includes("@") ? "Email" : "Nomor WhatsApp";
      return res.status(401).json({ message: `${notFoundLabel} tidak terdaftar.` });
    }

    if (user.is_active === false) {
      return res.status(403).json({
        message: "Akun Anda sedang dinonaktifkan oleh Admin Apotek Hadinata.",
      });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const waitMins = Math.max(
        1,
        Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000)
      );
      return res.status(423).json({
        message: `Akun terkunci sementara karena 5 kali kesalahan kata sandi. Silakan coba lagi dalam ${waitMins} menit.`,
      });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      const nextAttempts = (user.failed_login_attempts || 0) + 1;
      if (nextAttempts >= 5) {
        const lockMins = user.role === "user" ? 5 : 15;
        await user.update({
          failed_login_attempts: 0,
          locked_until: new Date(Date.now() + lockMins * 60 * 1000),
        });
        return res.status(423).json({
          message: `Akun terkunci sementara selama ${lockMins} menit akibat 5 kali kesalahan kata sandi berturut-turut.`,
        });
      }
      await user.update({ failed_login_attempts: nextAttempts });
      return res.status(401).json({
        message: `Kata sandi salah (${nextAttempts}/5 percobaan).`,
      });
    }

    if ((user.failed_login_attempts || 0) > 0 || user.locked_until) {
      await user.update({ failed_login_attempts: 0, locked_until: null });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      process.env.JWT_SECRET || "apotek_hadinata_capstone_secret_key_2026",
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );

    return res.status(200).json({
      status: "success",
      message: "Login berhasil",
      token,
      user: serializeUserSafe(user),
    });
  } catch (error) {
    next(error);
  }
};

// 3. Get Profile
exports.getProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const user = await User.findByPk(userId, {
      attributes: { exclude: ["password"] },
    });

    if (!user) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan" });
    }

    return res.status(200).json({
      status: "success",
      user: serializeUserSafe(user),
    });
  } catch (error) {
    next(error);
  }
};

// 4. Update Profile (Pelanggan & Admin Apotek; Email & Nomor WA terkunci sesuai AD-P04)
exports.updateProfile = async (req, res, next) => {
  try {
    if (!["user", "admin"].includes(req.user.role)) {
      return res.status(403).json({
        message:
          "Pengaturan profil mandiri hanya tersedia untuk akun Pelanggan dan Admin Apotek. Akun Kurir dikelola melalui Admin.",
      });
    }

    const userId = req.user.id;
    const { name, address } = req.body;

    if (name !== undefined) {
      if (!isValidPersonName(name)) {
        return res.status(400).json({
          message: "Nama hanya boleh berisi huruf (tanpa angka), 2–80 karakter.",
        });
      }
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan" });
    }

    const nextName =
      name !== undefined ? String(name).trim().replace(/\s+/g, " ") : user.name;

    await user.update({
      name: nextName,
      address:
        req.user.role === "user" && address !== undefined
          ? String(address).trim()
          : user.address,
    });

    return res.status(200).json({
      status: "success",
      message: "Profil Anda berhasil diperbarui",
      user: serializeUserSafe(user),
    });
  } catch (error) {
    next(error);
  }
};

// 5. Change Password (Pelanggan & Admin Apotek - Keamanan Akun)
exports.changePassword = async (req, res, next) => {
  try {
    if (!["user", "admin"].includes(req.user.role)) {
      return res.status(403).json({
        message: "Pengaturan kata sandi mandiri hanya tersedia untuk akun Pelanggan dan Admin Apotek. Akun Kurir dikelola melalui Admin.",
      });
    }

    const userId = req.user.id;
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(400).json({
        message: "Password saat ini dan password baru wajib diisi.",
      });
    }

    if (!isStrongPassword(new_password)) {
      return res.status(400).json({
        message: STRONG_PASSWORD_MESSAGE,
      });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan" });
    }

    const isMatch = await bcrypt.compare(String(current_password), user.password);
    if (!isMatch) {
      return res.status(401).json({
        message: "Password saat ini tidak sesuai.",
      });
    }

    const hashedNewPassword = await bcrypt.hash(String(new_password), 10);
    await user.update({ password: hashedNewPassword });

    return res.status(200).json({
      status: "success",
      message: "Password akun Anda berhasil diperbarui.",
    });
  } catch (error) {
    next(error);
  }
};

const PORTAL_ROLE_MAP = {
  admin: { role: "admin", label: "Admin Apotek" },
  kurir: { role: "kurir", label: "Kurir Internal" },
  pelanggan: { role: "user", label: "Pelanggan" },
  user: { role: "user", label: "Pelanggan" },
};

const getPortalScope = (rawPortal) => {
  const key = String(rawPortal || "").trim().toLowerCase();
  return key ? PORTAL_ROLE_MAP[key] || null : null;
};

// 6. Forgot Password (Semua Peran: Pelanggan, Admin & Kurir - Wajib Nomor WA, Terkunci Per Portal -> OTP 6 Digit 2 Menit)
exports.forgotPassword = async (req, res, next) => {
  try {
    const rawPhone = String(req.body.phone || "").trim();
    const portalScope = getPortalScope(req.body.portal);
    if (!isValidPhone(rawPhone)) {
      return res.status(400).json({
        status: "error",
        message: "Masukkan nomor WhatsApp Indonesia yang valid (10–13 digit, contoh: 0812xxxxxxxx).",
      });
    }

    const normalizedPhone = normalizeWhatsAppNumber(rawPhone);
    const localPhone = normalizedPhone.startsWith("62") ? `0${normalizedPhone.slice(2)}` : rawPhone;
    const compactRaw = rawPhone.replace(/[\s-]/g, "");

    const user = await User.findOne({
      where: {
        [Op.or]: [
          { phone: rawPhone },
          { phone: compactRaw },
          { phone: localPhone },
          { phone: normalizedPhone },
          { phone: `+${normalizedPhone}` },
        ],
      },
    });

    if (!user) {
      return res.status(404).json({
        status: "error",
        message: "Nomor WhatsApp tidak terdaftar di sistem Apotek Hadinata.",
      });
    }

    if (portalScope && user.role !== portalScope.role) {
      return res.status(403).json({
        status: "error",
        message: `Nomor WhatsApp ini tidak terdaftar sebagai akun ${portalScope.label}.`,
      });
    }

    if (user.is_active === false) {
      return res.status(403).json({
        status: "error",
        message: "Akun Anda sedang dinonaktifkan oleh Admin Apotek Hadinata.",
      });
    }

    const rate = checkRateLimit(`forgot:${user.id}`, 3);
    if (!rate.allowed) {
      return res.status(429).json({
        status: "error",
        message: rate.message,
      });
    }

    const expiresAt = new Date(Date.now() + 2 * 60 * 1000);

    if (isOtpIdConfigured()) {
      const otpIdRes = await requestOtpId({
        destination: user.phone || rawPhone,
        brand: "Apotek Hadinata",
        otpLength: 6,
        ttl: 120,
      });
      if (!otpIdRes.ok) {
        return res.status(otpIdRes.status || 502).json({
          status: "error",
          message: otpIdRes.message || "Gagal mengirim kode OTP WhatsApp.",
        });
      }

      await PasswordResetToken.update(
        { used_at: new Date() },
        { where: { user_id: user.id, used_at: null } }
      );
      await PasswordResetToken.create({
        user_id: user.id,
        token: `otpid:${otpIdRes.otpId}`,
        expires_at: expiresAt,
        used_at: null,
      });

      return res.status(200).json({
        status: "success",
        message: "Kode OTP 6 digit telah dikirim ke WhatsApp Anda (berlaku 2 menit).",
        expires_at: expiresAt,
        wa_mode: "otp_id",
      });
    }

    const token = String(crypto.randomInt(100000, 999999));

    // Nonaktifkan token/OTP lama yang belum digunakan
    await PasswordResetToken.update(
      { used_at: new Date() },
      { where: { user_id: user.id, used_at: null } }
    );

    await PasswordResetToken.create({
      user_id: user.id,
      token,
      expires_at: expiresAt,
      used_at: null,
    });

    const waRes = await sendWhatsAppMessage({
      target: user.phone || rawPhone,
      message: `*APOTEK HADINATA*\nKode OTP pemulihan kata sandi Anda adalah *${token}*. Berlaku 2 menit. Jangan bagikan kode ini kepada siapa pun.`,
    });

    const responsePayload = {
      status: "success",
      message: "Kode OTP 6 digit telah dikirim ke WhatsApp Anda (berlaku 2 menit).",
      expires_at: expiresAt,
      wa_mode: waRes.mode,
    };

    if (process.env.NODE_ENV !== "production") {
      responsePayload.reset_token = token;
    }

    return res.status(200).json(responsePayload);
  } catch (error) {
    next(error);
  }
};

// 6b. Verifikasi Kode OTP Pemulihan (Tahap 2 sebelum layar buat sandi baru)
exports.verifyResetOtp = async (req, res, next) => {
  try {
    const rawPhone = String(req.body.phone || "").trim();
    const token = String(req.body.token || "").trim();
    const portalScope = getPortalScope(req.body.portal);

    const normalizedPhone = normalizeWhatsAppNumber(rawPhone);
    const localPhone = normalizedPhone.startsWith("62") ? `0${normalizedPhone.slice(2)}` : rawPhone;
    const compactRaw = rawPhone.replace(/[\s-]/g, "");

    const user = await User.findOne({
      where: {
        [Op.or]: [
          { phone: rawPhone },
          { phone: compactRaw },
          { phone: localPhone },
          { phone: normalizedPhone },
          { phone: `+${normalizedPhone}` },
        ],
      },
    });

    if (!user || user.is_active === false || (portalScope && user.role !== portalScope.role)) {
      return res.status(400).json({
        status: "error",
        message: "Kode OTP tidak valid atau sudah kedaluwarsa.",
      });
    }

    let resetRecord = await PasswordResetToken.findOne({
      where: {
        user_id: user.id,
        used_at: null,
        expires_at: { [Op.gt]: new Date() },
        token: {
          [Op.or]: [
            { [Op.eq]: token },
            { [Op.like]: "otpid:%" },
          ],
        },
      },
      order: [["createdAt", "DESC"]],
    });

    if (!resetRecord) {
      return res.status(400).json({
        status: "error",
        message: "Kode OTP tidak valid atau sudah kedaluwarsa.",
      });
    }

    if (resetRecord.token.startsWith("otpid:")) {
      const check = await verifyOtpId({ otpId: resetRecord.token.slice(6), otp: token });
      if (!check.ok) {
        return res.status(400).json({
          status: "error",
          message: check.message || "Kode OTP tidak valid atau sudah kedaluwarsa.",
        });
      }
      // Simpan bukti OTP terverifikasi + beri waktu 5 menit untuk mengetik kata sandi baru di tahap 3
      const step3ExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
      await resetRecord.update({
        token: `verified:${resetRecord.id}:${token}`,
        expires_at: step3ExpiresAt,
      });
      resetRecord.expires_at = step3ExpiresAt;
    }

    return res.status(200).json({
      status: "success",
      message: "Kode OTP terverifikasi. Silakan buat kata sandi baru Anda.",
      expires_at: resetRecord.expires_at,
    });
  } catch (error) {
    next(error);
  }
};

// 7. Reset Password (Verifikasi Token Sekali Pakai & Perbarui Sandi)
exports.resetPassword = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const token = String(req.body.token || "").trim();
    const newPassword = String(req.body.new_password || "");
    const rawPhone = String(req.body.phone || "").trim();
    const portalScope = getPortalScope(req.body.portal);

    let userIdFilter = null;
    if (rawPhone) {
      const normalizedPhone = normalizeWhatsAppNumber(rawPhone);
      const localPhone = normalizedPhone.startsWith("62") ? `0${normalizedPhone.slice(2)}` : rawPhone;
      const compactRaw = rawPhone.replace(/[\s-]/g, "");
      const phoneUser = await User.findOne({
        where: {
          [Op.or]: [
            { phone: rawPhone },
            { phone: compactRaw },
            { phone: localPhone },
            { phone: normalizedPhone },
            { phone: `+${normalizedPhone}` },
          ],
        },
        transaction: t,
      });
      if (!phoneUser || (portalScope && phoneUser.role !== portalScope.role)) {
        await t.rollback();
        return res.status(400).json({
          status: "error",
          message: "Kode OTP tidak valid atau sudah kedaluwarsa.",
        });
      }
      userIdFilter = phoneUser.id;
    }

    let resetRecord = await PasswordResetToken.findOne({
      where: {
        ...(userIdFilter ? { user_id: userIdFilter } : {}),
        used_at: null,
        expires_at: { [Op.gt]: new Date() },
        [Op.or]: [
          { token },
          { token: { [Op.like]: `verified:%:${token}` } },
          ...(userIdFilter ? [{ token: { [Op.like]: "otpid:%" } }] : []),
        ],
      },
      order: [["createdAt", "DESC"]],
      transaction: t,
    });

    if (resetRecord && resetRecord.token.startsWith("otpid:")) {
      const check = await verifyOtpId({ otpId: resetRecord.token.slice(6), otp: token });
      if (!check.ok) {
        resetRecord = null;
      }
    }

    if (!resetRecord) {
      await t.rollback();
      return res.status(400).json({
        status: "error",
        message: "Token reset kata sandi tidak valid atau sudah kedaluwarsa.",
      });
    }

    const user = await User.findByPk(resetRecord.user_id, { transaction: t });
    if (!user) {
      await t.rollback();
      return res.status(404).json({ message: "Akun pengguna tidak ditemukan." });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await user.update({ password: hashedPassword }, { transaction: t });
    await resetRecord.update({ used_at: new Date() }, { transaction: t });

    await t.commit();

    return res.status(200).json({
      status: "success",
      message: "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.",
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};
