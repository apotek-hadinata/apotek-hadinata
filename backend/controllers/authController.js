"use strict";
const crypto = require("crypto");
const { Op } = require("sequelize");
const { User, PasswordResetToken, sequelize } = require("../models");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const serializeUserSafe = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  address: user.address,
  role: user.role,
  courier_status: user.courier_status || (user.role === "kurir" ? "available" : null),
});

// 1. Register
exports.register = async (req, res, next) => {
  try {
    const { name, email, phone, password, address, role } = req.body;

    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(409).json({ message: "Email sudah terdaftar, silakan gunakan email lain" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      phone: phone ? String(phone).trim() : null,
      password: hashedPassword,
      address: address ? String(address).trim() : null,
      role: "user", // Keamanan: pendaftaran publik selalu berstatus 'user'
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

// 2. Login
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = String(email || "").trim().toLowerCase();

    const user = await User.findOne({ where: { email: normalizedEmail } });
    if (!user) {
      return res.status(401).json({ message: "Email atau password salah" });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(401).json({ message: "Email atau password salah" });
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

// 4. Update Profile (Nama, Nomor Telepon, Alamat Pengiriman Utama)
exports.updateProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { name, phone, address } = req.body;

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan" });
    }

    await user.update({
      name: name !== undefined && String(name).trim() !== "" ? String(name).trim() : user.name,
      phone: phone !== undefined ? String(phone).trim() : user.phone,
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

// 5. Change Password (Keamanan Akun)
exports.changePassword = async (req, res, next) => {
  try {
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

// 6. Forgot Password (Buat Token Reset Kata Sandi berlaku 30 Menit)
exports.forgotPassword = async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const user = await User.findOne({ where: { email } });

    if (!user) {
      return res.status(404).json({
        status: "error",
        message: "Email tidak terdaftar di sistem Apotek Hadinata.",
      });
    }

    const token = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    // Nonaktifkan token lama yang belum digunakan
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

    const responsePayload = {
      status: "success",
      message: "Tautan / token reset kata sandi berhasil dibuat (berlaku 30 menit).",
      expires_at: expiresAt,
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
