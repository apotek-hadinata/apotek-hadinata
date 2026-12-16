"use strict";

const { Op } = require("sequelize");
const { User, Shipping } = require("../models");
const bcrypt = require("bcrypt");
const { recordActivityLog } = require("../utils/activityLogger");
const { normalizeWhatsAppNumber } = require("../utils/whatsappService");
const {
  isValidPersonName,
  isValidPhone,
  isValidLicensePlate,
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
  verifyEmailDeliverability,
} = require("../utils/inputValidators");

// 1. Ambil Semua Pengguna (Filter Peran)
exports.getAllUsers = async (req, res, next) => {
  try {
    const { role, search } = req.query;
    const where = {};
    if (role) {
      where.role = role;
    }
    if (search && String(search).trim()) {
      const keyword = `%${String(search).trim()}%`;
      where[Op.or] = [{ name: { [Op.like]: keyword } }, { email: { [Op.like]: keyword } }];
    }

    const users = await User.findAll({
      where,
      attributes: { exclude: ["password"] },
      order: [["createdAt", "DESC"]],
    });

    return res.status(200).json({
      status: "success",
      total: users.length,
      data: users,
    });
  } catch (error) {
    next(error);
  }
};

// 2. Admin Membuat Akun Kurir Internal Baru (Akun Admin Bersifat Tunggal)
exports.createUserByAdmin = async (req, res, next) => {
  try {
    const { name, email, phone, password, address, role, license_plate } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Nama, email, dan password wajib diisi." });
    }
    if (!isValidPersonName(name)) {
      return res.status(400).json({ message: "Nama lengkap hanya boleh berisi huruf (tanpa angka), 2–80 karakter." });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const emailCheck = await verifyEmailDeliverability(normalizedEmail);
    if (!emailCheck.ok) {
      return res.status(400).json({ message: emailCheck.message });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ message: STRONG_PASSWORD_MESSAGE });
    }
    const validRoles = ["admin", "kurir", "user"];
    const targetRole = validRoles.includes(role) ? role : "kurir";

    if (targetRole === "kurir") {
      if (!phone || !String(phone).trim() || !isValidPhone(phone)) {
        return res.status(400).json({ message: "Nomor Telepon / WA kurir wajib diisi dan valid (contoh: 0812xxxxxxxx)." });
      }
      if (!license_plate || !String(license_plate).trim() || !isValidLicensePlate(license_plate)) {
        return res.status(400).json({ message: "Plat kendaraan kurir wajib diisi dengan format valid (contoh: KH 4218 FA)." });
      }
    } else {
      if (phone && String(phone).trim() && !isValidPhone(phone)) {
        return res.status(400).json({ message: "Nomor telepon / WhatsApp tidak valid (hanya angka Indonesia)." });
      }
      if (license_plate && String(license_plate).trim() && !isValidLicensePlate(license_plate)) {
        return res.status(400).json({ message: "Format plat motor tidak valid (contoh: KH 4218 FA)." });
      }
    }
    if (address && String(address).trim() && (String(address).trim().length < 10 || String(address).trim().length > 300)) {
      return res.status(400).json({ message: "Alamat harus 10–300 karakter jika diisi." });
    }

    if (targetRole === "admin") {
      const existingAdmin = await User.findOne({ where: { role: "admin" } });
      if (existingAdmin) {
        return res.status(400).json({
          message:
            "Akun Admin bersifat tunggal. Gunakan formulir ini untuk mendaftarkan akun Kurir Internal.",
        });
      }
    }

    const existing = await User.findOne({ where: { email: normalizedEmail } });
    if (existing) {
      return res.status(409).json({ message: "Email sudah terdaftar di sistem." });
    }

    if (phone && String(phone).trim()) {
      const cleanPhone = String(phone).trim();
      const normalizedWa = normalizeWhatsAppNumber(cleanPhone);
      const localWa = normalizedWa.startsWith("62") ? `0${normalizedWa.slice(2)}` : cleanPhone;
      const existingPhone = await User.findOne({
        where: {
          [Op.or]: [
            { phone: cleanPhone },
            { phone: localWa },
            { phone: normalizedWa },
            { phone: `+${normalizedWa}` },
          ],
        },
      });
      if (existingPhone) {
        return res.status(409).json({ message: "Nomor WhatsApp sudah dipakai oleh akun lain." });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      phone: phone ? String(phone).trim() : null,
      password: hashedPassword,
      address: address ? String(address).trim() : null,
      role: targetRole,
      courier_status: targetRole === "kurir" ? "offline" : null,
      license_plate:
        targetRole === "kurir" && license_plate
          ? String(license_plate).trim().toUpperCase().replace(/\s+/g, " ")
          : null,
      is_active: true,
      cod_blocked: false,
    });

    await recordActivityLog({
      admin_id: req.user.id,
      action: "CREATE_COURIER_ACCOUNT",
      description: `Admin #${req.user.id} membuat akun ${targetRole} baru: ${newUser.name} (${newUser.email})`,
      entity_type: "User",
      entity_id: newUser.id,
      req,
    });

    return res.status(201).json({
      status: "success",
      message: `Akun ${targetRole === "kurir" ? "Kurir Internal" : targetRole} baru berhasil dibuat.`,
      data: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        phone: newUser.phone,
        role: newUser.role,
        license_plate: newUser.license_plate,
        is_active: newUser.is_active,
        address: newUser.address,
      },
    });
  } catch (error) {
    next(error);
  }
};

// 3. Admin Mengubah Peran Pengguna
exports.updateUserRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body;

    const validRoles = ["admin", "kurir", "user"];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ message: "Peran pengguna tidak valid." });
    }

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan." });
    }

    if (user.id === req.user.id && role !== "admin") {
      return res.status(400).json({ message: "Anda tidak dapat mencabut hak akses admin Anda sendiri." });
    }

    if (role === "admin" && user.role !== "admin") {
      const existingAdmin = await User.findOne({ where: { role: "admin" } });
      if (existingAdmin && existingAdmin.id !== user.id) {
        return res.status(400).json({
          message: "Akun Admin bersifat tunggal dan tidak dapat ditambah lagi.",
        });
      }
    }

    const oldRole = user.role;
    await user.update({
      role,
      courier_status: role === "kurir" ? user.courier_status || "available" : null,
    });

    await recordActivityLog({
      admin_id: req.user.id,
      action: "UPDATE_USER_ROLE",
      description: `Admin mengubah peran pengguna #${user.id} (${user.name}) dari '${oldRole}' menjadi '${role}'`,
      entity_type: "User",
      entity_id: user.id,
      req,
    });

    return res.status(200).json({
      status: "success",
      message: `Peran ${user.name} berhasil diubah menjadi ${role}.`,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};

// 4. Admin Mereset Kata Sandi Kurir Internal
exports.resetCourierPassword = async (req, res, next) => {
  try {
    const { id } = req.params;
    const newPassword = String(req.body?.new_password || "").trim();

    if (!isStrongPassword(newPassword)) {
      return res.status(400).json({
        message: STRONG_PASSWORD_MESSAGE,
      });
    }

    const target = await User.findByPk(id);
    if (!target) {
      return res.status(404).json({ message: "Akun kurir tidak ditemukan." });
    }

    if (target.role !== "kurir") {
      return res.status(400).json({
        message: "Reset kata sandi melalui Admin hanya berlaku untuk akun Kurir Internal.",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await target.update({ password: hashedPassword });

    await recordActivityLog({
      admin_id: req.user.id,
      action: "RESET_COURIER_PASSWORD",
      description: `Admin #${req.user.id} mereset kata sandi Kurir Internal #${target.id} (${target.name})`,
      entity_type: "User",
      entity_id: target.id,
      req,
    });

    return res.status(200).json({
      status: "success",
      message: `Kata sandi Kurir Internal ${target.name} berhasil direset.`,
    });
  } catch (error) {
    next(error);
  }
};

// 5. Admin Memperbarui Data / Status Aktif / Blokir COD Pengguna (Kurir & Pelanggan)
exports.updateUserByAdmin = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, email, phone, address, license_plate, is_active, cod_blocked } = req.body;

    const target = await User.findByPk(id);
    if (!target) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan." });
    }

    if (is_active === false && target.id === req.user.id) {
      return res.status(400).json({ message: "Anda tidak dapat menonaktifkan akun Admin aktif." });
    }

    if (is_active === false && target.role === "kurir") {
      const activeDeliveryCount = await Shipping.count({
        where: { admin_id: target.id, shipping_status: "shipping" },
      });
      if (activeDeliveryCount > 0) {
        return res.status(400).json({
          message:
            "Kurir tidak dapat dinonaktifkan karena masih memiliki paket yang sedang diantar.",
        });
      }
    }

    if (name !== undefined && String(name).trim() !== "" && !isValidPersonName(name)) {
      return res.status(400).json({ message: "Nama lengkap hanya boleh berisi huruf (tanpa angka), 2–80 karakter." });
    }
    let nextEmail = target.email;
    if (email !== undefined && String(email).trim() !== "") {
      const normalizedEmail = String(email).trim().toLowerCase();
      if (normalizedEmail !== String(target.email || "").toLowerCase()) {
        const emailCheck = await verifyEmailDeliverability(normalizedEmail);
        if (!emailCheck.ok) {
          return res.status(400).json({ message: emailCheck.message });
        }
        const existingEmail = await User.findOne({
          where: { email: normalizedEmail, id: { [Op.ne]: target.id } },
        });
        if (existingEmail) {
          return res.status(409).json({ message: "Email sudah dipakai oleh akun lain." });
        }
        nextEmail = normalizedEmail;
      }
    }
    if (phone !== undefined && String(phone).trim() !== "") {
      const cleanPhone = String(phone).trim();
      if (!isValidPhone(cleanPhone)) {
        return res.status(400).json({ message: "Nomor telepon / WhatsApp tidak valid (hanya angka Indonesia)." });
      }
      const normalizedWa = normalizeWhatsAppNumber(cleanPhone);
      const localWa = normalizedWa.startsWith("62") ? `0${normalizedWa.slice(2)}` : cleanPhone;
      const existingPhone = await User.findOne({
        where: {
          id: { [Op.ne]: target.id },
          [Op.or]: [
            { phone: cleanPhone },
            { phone: localWa },
            { phone: normalizedWa },
            { phone: `+${normalizedWa}` },
          ],
        },
      });
      if (existingPhone) {
        return res.status(409).json({ message: "Nomor WhatsApp sudah dipakai oleh akun lain." });
      }
    }
    if (license_plate !== undefined && license_plate && String(license_plate).trim() !== "" && !isValidLicensePlate(license_plate)) {
      return res.status(400).json({ message: "Format plat motor tidak valid (contoh: KH 4218 FA)." });
    }

    await target.update({
      name: name !== undefined && String(name).trim() !== "" ? String(name).trim() : target.name,
      email: nextEmail,
      phone: phone !== undefined ? String(phone).trim() : target.phone,
      address: address !== undefined ? String(address).trim() : target.address,
      license_plate:
        license_plate !== undefined
          ? license_plate
            ? String(license_plate).trim().toUpperCase()
            : null
          : target.license_plate,
      is_active: is_active !== undefined ? Boolean(is_active) : target.is_active,
      cod_blocked: cod_blocked !== undefined ? Boolean(cod_blocked) : target.cod_blocked,
    });

    await recordActivityLog({
      admin_id: req.user.id,
      action: "UPDATE_USER_BY_ADMIN",
      description: `Admin memperbarui data/status akun #${target.id} (${target.name}) [aktif=${target.is_active}, blokir_cod=${target.cod_blocked}]`,
      entity_type: "User",
      entity_id: target.id,
      req,
    });

    return res.status(200).json({
      status: "success",
      message: `Data akun ${target.name} berhasil diperbarui.`,
      data: {
        id: target.id,
        name: target.name,
        email: target.email,
        phone: target.phone,
        role: target.role,
        license_plate: target.license_plate,
        is_active: target.is_active,
        cod_blocked: target.cod_blocked,
      },
    });
  } catch (error) {
    next(error);
  }
};

