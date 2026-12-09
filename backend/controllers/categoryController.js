"use strict";
const { Op, fn, col, where } = require("sequelize");
const { Category } = require("../models");

const normalizeName = (val) => String(val || "").trim().replace(/\s+/g, " ");

const findDuplicateCategory = async (name, excludeId = null) => {
  const conditions = [where(fn("LOWER", col("name")), name.toLowerCase())];
  if (excludeId !== null) {
    conditions.push({ id: { [Op.ne]: excludeId } });
  }
  return Category.findOne({ where: { [Op.and]: conditions } });
};

// 1. Membuat Kategori Baru (Create)
exports.createCategory = async (req, res, next) => {
  try {
    const cleanName = normalizeName(req.body.name);
    const cleanDesc = typeof req.body.desc === "string" ? req.body.desc.trim() : "";

    const existing = await findDuplicateCategory(cleanName);
    if (existing) {
      return res.status(409).json({
        status: "error",
        message: `Kategori "${existing.name}" sudah terdaftar.`,
      });
    }

    const newCategory = await Category.create({
      name: cleanName,
      desc: cleanDesc || null,
    });

    return res.status(201).json({
      status: "success",
      message: "Kategori berhasil ditambahkan",
      data: newCategory,
    });
  } catch (error) {
    next(error); // Error database langsung ditangkap global error handler Express 5
  }
};

// 2. Mengambil Semua Kategori (Read All)
exports.getAllCategories = async (req, res, next) => {
  try {
    const categories = await Category.findAll();

    return res.status(200).json({
      status: "success",
      data: categories,
    });
  } catch (error) {
    next(error);
  }
};

// 3. Mengambil Satu Kategori Berdasarkan ID (Read One)
exports.getCategoryById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const category = await Category.findByPk(id);
    if (!category) {
      return res.status(404).json({ message: "Kategori tidak ditemukan" });
    }

    return res.status(200).json({
      status: "success",
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

// 4. Memperbarui Data Kategori (Update)
exports.updateCategory = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, desc } = req.body;

    const category = await Category.findByPk(id);
    if (!category) {
      return res.status(404).json({ message: "Kategori tidak ditemukan" });
    }

    const cleanName = name !== undefined ? normalizeName(name) : category.name;
    const existing = await findDuplicateCategory(cleanName, category.id);
    if (existing) {
      return res.status(409).json({
        status: "error",
        message: `Kategori "${existing.name}" sudah terdaftar.`,
      });
    }

    const cleanDesc =
      desc !== undefined ? (typeof desc === "string" ? desc.trim() || null : desc) : category.desc;

    await category.update({
      name: cleanName,
      desc: cleanDesc,
    });

    return res.status(200).json({
      status: "success",
      message: "Kategori berhasil diperbarui",
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

// 5. Menghapus Kategori (Delete)
exports.deleteCategory = async (req, res, next) => {
  try {
    const { id } = req.params;

    const category = await Category.findByPk(id);
    if (!category) {
      return res.status(404).json({ message: "Kategori tidak ditemukan" });
    }

    await category.destroy();

    return res.status(200).json({
      status: "success",
      message: "Kategori berhasil dihapus",
    });
  } catch (error) {
    // Note: Karena di migrasi tabel Medicines kita pasang onDelete: "RESTRICT",
    // jika kategori ini masih memiliki relasi ke data obat, MySQL otomatis melempar error
    // dan langsung ditangani dengan aman oleh global error handler di server.js kelompokmu.
    next(error);
  }
};
