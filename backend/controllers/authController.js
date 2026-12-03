"use strict";
const crypto = require("crypto");
const { Op } = require("sequelize");
const { User, PasswordResetToken, sequelize } = require("../models");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { sendWhatsAppMessage, normalizeWhatsAppNumber } = require("../utils/whatsappService");
const { createRegisterOtp, verifyRegisterOtp, checkRateLimit } = require("../utils/otpStore");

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

// 0. Request OTP WhatsApp Registrasi Pelanggan (6 digit, berlaku 5 menit, maks 3x/jam)
exports.requestRegisterOtp = async (req, res, next) => {
  try {
    const { email, phone } = req.body;
    if (!phone || String(phone).trim().length < 9) {
      return res.status(400).json({ message: "Nomor WhatsApp aktif wajib diisi." });
    }

    if (email) {
      const normalizedEmail = String(email).trim().toLowerCase();
      const existingEmail = await User.findOne({ where: { email: normalizedEmail } });
      if (existingEmail) {
        return res.status(409).json({ message: "Email sudah terdaftar, silakan gunakan email lain" });
      }
    }

    const otpResult = createRegisterOtp(phone, 5);
    if (!otpResult.ok) {
      return res.status(otpResult.status || 400).json({ message: otpResult.message });
    }

    const waRes = await sendWhatsAppMessage({
      target: phone,
      message: `*APOTEK HADINATA*\nKode OTP registrasi akun Anda adalah *${otpResult.code}*. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`,
    });

    const payload = {
      status: "success",
      message: "Kode OTP 6 digit telah dikirim ke WhatsApp (berlaku 5 menit).",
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

    const existingUser = await User.findOne({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ message: "Email sudah terdaftar, silakan gunakan email lain" });
    }

    if (otp_code !== undefined) {
      const otpCheck = verifyRegisterOtp(phone, otp_code);
      if (!otpCheck.ok) {
        return res.status(400).json({ message: otpCheck.message });
      }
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
    const { email, password } = req.body;
    const rawIdentifier = String(email || "").trim();
    const normalizedEmail = rawIdentifier.toLowerCase();
    const normalizedPhone = normalizeWhatsAppNumber(rawIdentifier);
    const localPhone = normalizedPhone.startsWith("62") ? `0${normalizedPhone.slice(2)}` : rawIdentifier;

    const candidates = [{ email: normalizedEmail }];
    if (!rawIdentifier.includes("@")) {
      candidates.push({ phone: rawIdentifier }, { phone: localPhone }, { phone: normalizedPhone });
    }

    const user = await User.findOne({ where: { [Op.or]: candidates } });
    if (!user) {
      return res.status(401).json({ message: "Email/WhatsApp atau password salah" });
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
        message: `Email/WhatsApp atau password salah (${nextAttempts}/5 percobaan).`,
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

// 4. Update Profile (Hanya Pelanggan - Nama & Alamat Pengiriman Utama; Email & Nomor WA terkunci sesuai AD-P04)
exports.updateProfile = async (req, res, next) => {
  try {
    if (req.user.role !== "user") {
      return res.status(403).json({
        message: "Pengaturan profil dan kata sandi mandiri hanya tersedia untuk akun Pelanggan.",
      });
    }

    const userId = req.user.id;
    const { name, address } = req.body;

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan" });
    }

    await user.update({
      name: name !== undefined && String(name).trim() !== "" ? String(name).trim() : user.name,
      address: address !== undefined ? String(address).trim() : user.address,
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

    if (String(new_password).length < 6) {
      return res.status(400).json({
        message: "Password baru minimal terdiri dari 6 karakter.",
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

// 6. Forgot Password (Khusus Pelanggan - Email atau Nomor WA -> OTP 6 Digit berlaku 15 Menit, maks 3x/jam)
exports.forgotPassword = async (req, res, next) => {
  try {
    const rawIdentifier = String(req.body.email || "").trim();
    const normalizedEmail = rawIdentifier.toLowerCase();
    const normalizedPhone = normalizeWhatsAppNumber(rawIdentifier);
    const localPhone = normalizedPhone.startsWith("62") ? `0${normalizedPhone.slice(2)}` : rawIdentifier;

    const candidates = [{ email: normalizedEmail }];
    if (!rawIdentifier.includes("@")) {
      candidates.push({ phone: rawIdentifier }, { phone: localPhone }, { phone: normalizedPhone });
    }

    const user = await User.findOne({ where: { [Op.or]: candidates } });

    if (!user) {
      return res.status(404).json({
        status: "error",
        message: "Email atau nomor WhatsApp tidak terdaftar di sistem Apotek Hadinata.",
      });
    }

    if (!["user", "admin"].includes(user.role)) {
      return res.status(403).json({
        status: "error",
        message:
          "Fitur Lupa & Reset Kata Sandi berlaku untuk akun Pelanggan dan Admin Apotek. Akun Kurir Internal dikelola melalui Admin Apotek.",
      });
    }

    const rate = checkRateLimit(`forgot:${user.id}`, 3);
    if (!rate.allowed) {
      return res.status(429).json({
        status: "error",
        message: rate.message,
      });
    }

    const token = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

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
      target: user.phone || rawIdentifier,
      message: `*APOTEK HADINATA*\nKode OTP pemulihan kata sandi Anda adalah *${token}*. Berlaku 15 menit.`,
    });

    const responsePayload = {
      status: "success",
      message: "Kode OTP reset kata sandi berhasil dibuat dan dikirim via WhatsApp (berlaku 15 menit).",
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

// 7. Reset Password (Verifikasi Token Sekali Pakai & Perbarui Sandi)
exports.resetPassword = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const token = String(req.body.token || "").trim();
    const newPassword = String(req.body.new_password || "");

    const resetRecord = await PasswordResetToken.findOne({
      where: {
        token,
        used_at: null,
        expires_at: { [Op.gt]: new Date() },
      },
      transaction: t,
    });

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
