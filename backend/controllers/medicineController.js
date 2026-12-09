"use strict";
const {
  Medicine,
  MedicineBatch,
  Category,
  StockLog,
  User,
  Order,
  OrderItem,
  OrderItemBatch,
  CartItem,
  Notification,
  sequelize,
} = require("../models");
const { Op } = require("sequelize");
const { recordActivityLog } = require("../utils/activityLogger");
const { checkAndNotifyInventoryAlerts } = require("../utils/inventoryAlerts");
const { isBatchSafeForOnlineSale, getQuarantineCutoffDate } = require("../utils/expiryHelper");

// Helper: hitung total terjual per produk dari transaksi lunas/selesai
const getSoldCountMap = async (medicineIds = null) => {
  try {
    const where = {};
    if (Array.isArray(medicineIds)) {
      if (medicineIds.length === 0) return {};
      where.medicine_id = { [Op.in]: medicineIds };
    }
    const rows = await OrderItem.findAll({
      attributes: [
        "medicine_id",
        [sequelize.fn("SUM", sequelize.col("OrderItem.quantity")), "sold_count"],
      ],
      where,
      include: [
        {
          model: Order,
          attributes: [],
          required: true,
          where: {
            order_status: { [Op.notIn]: ["cancelled", "rejected", "expired"] },
            [Op.or]: [{ payment_status: "paid" }, { order_status: "completed" }],
          },
        },
      ],
      group: ["OrderItem.medicine_id"],
      raw: true,
    });
    const map = {};
    rows.forEach((r) => {
      map[r.medicine_id] = Number(r.sold_count || 0);
    });
    return map;
  } catch (err) {
    console.warn("Sold count query warning:", err.message);
    return {};
  }
};

// Helper: catat log mutasi stok secara aman tanpa menggagalkan transaksi utama
const recordStockLogSafe = async (payload) => {
  try {
    await StockLog.create(payload);
  } catch (err) {
    console.warn("StockLog warning:", err.message);
  }
};

// Helper: sinkronkan status produk ("in stock" / "out of stock") dengan total stok batch aman online
const syncMedicineStockStatus = async (medicineId, transaction) => {
  const medicine = await Medicine.findByPk(medicineId, {
    include: [{ model: MedicineBatch, as: "batches" }],
    transaction,
  });
  if (!medicine) return;
  const safeStock = (medicine.batches || []).reduce(
    (sum, b) => (isBatchSafeForOnlineSale(b) ? sum + Number(b.stock || 0) : sum),
    0
  );
  const nextStatus = safeStock > 0 ? "in stock" : "out of stock";
  if (medicine.status !== nextStatus) {
    await medicine.update({ status: nextStatus }, { transaction });
  }
};

// Helper: tarik otomatis batch dengan ED <= 30 hari (nolkan stok jual, sinkronkan status produk, catat log & 1 peringatan Admin)
let lastAutoPullCheckAt = 0;
const autoPullExpiredBatches = async ({ force = false } = {}) => {
  const now = Date.now();
  if (!force && now - lastAutoPullCheckAt < 30000) return 0;
  lastAutoPullCheckAt = now;

  try {
    const cutoff = getQuarantineCutoffDate(new Date());
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;

    const dueBatches = await MedicineBatch.findAll({
      where: {
        expiry_date: { [Op.lte]: cutoffStr },
        stock: { [Op.gt]: 0 },
      },
      include: [{ model: Medicine, attributes: ["id", "name"] }],
    });
    if (!dueBatches.length) return 0;

    const admins = await User.findAll({ where: { role: "admin" }, attributes: ["id"] });

    for (const batch of dueBatches) {
      const prevStock = Number(batch.stock || 0);
      if (prevStock <= 0) continue;

      const t = await sequelize.transaction();
      try {
        await batch.update({ stock: 0 }, { transaction: t });
        await syncMedicineStockStatus(batch.medicine_id, t);
        await t.commit();
      } catch (err) {
        await t.rollback();
        console.warn("Auto-pull batch transaction warning:", err.message);
        continue;
      }

      const medName = batch.Medicine?.name || `Produk ${batch.medicine_id}`;
      await recordStockLogSafe({
        medicine_id: batch.medicine_id,
        batch_id: batch.id,
        admin_id: null,
        activity_type: "adjustment",
        quantity: prevStock,
        stock_before: prevStock,
        stock_after: 0,
        notes: `Penarikan otomatis sistem (ED <= 30 hari, ${batch.expiry_date}) — kloter ${batch.batch_number} (${prevStock} -> 0)`,
      });

      if (admins.length > 0) {
        const existing = await Notification.findOne({
          where: { batch_id: batch.id, type: "near_expiry" },
        }).catch(() => null);
        if (!existing) {
          await Notification.bulkCreate(
            admins.map((adm) => ({
              user_id: adm.id,
              title: `Mendekati Kedaluwarsa: ${medName}`,
              message: `Stok ${medName} (${batch.batch_number}, kedaluwarsa ${batch.expiry_date}) masuk batas ≤ 30 hari dan otomatis ditarik dari etalase. Segera tarik fisik produk dari rak.`,
              type: "near_expiry",
              batch_id: batch.id,
              is_read: false,
            }))
          ).catch(() => {});
        }
      }
    }

    return dueBatches.length;
  } catch (err) {
    console.warn("Auto-pull expired batches warning:", err.message);
    return 0;
  }
};

// ==========================================
// 1. DOMAIN: MEDICINE (KATALOG DATA OBAT NON-RESEP)
// ==========================================

// Upload File Foto Produk Obat (Multer)
exports.uploadMedicineImage = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        status: "error",
        message: "Pilih file gambar produk terlebih dahulu (JPG, PNG, WEBP maks. 4MB).",
      });
    }

    const baseUrl = `${req.protocol}://${req.get("host")}`;
    const imageUrl = `${baseUrl}/uploads/medicines/${req.file.filename}`;

    return res.status(201).json({
      status: "success",
      message: "Foto produk obat berhasil diunggah",
      imageUrl,
      filename: req.file.filename,
    });
  } catch (error) {
    next(error);
  }
};

// Create Medicine
exports.createMedicine = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { category_id, name, desc, price, SKU_code, status, image, is_non_prescription } = req.body;
    const cleanName = String(name || "").trim();
    const cleanSku = String(SKU_code || "").trim().toUpperCase();

    const category = await Category.findByPk(category_id, { transaction: t });
    if (!category) {
      await t.rollback();
      return res.status(400).json({ message: "Kategori yang dipilih tidak ditemukan." });
    }

    const dupName = await Medicine.findOne({
      where: sequelize.where(sequelize.fn("LOWER", sequelize.col("name")), cleanName.toLowerCase()),
      transaction: t,
    });
    if (dupName) {
      await t.rollback();
      return res.status(409).json({ message: `Produk "${cleanName}" sudah terdaftar di katalog.` });
    }

    const dupSku = await Medicine.findOne({ where: { SKU_code: cleanSku }, transaction: t });
    if (dupSku) {
      await t.rollback();
      return res.status(409).json({ message: `Kode SKU "${cleanSku}" sudah digunakan produk lain.` });
    }

    const newMedicine = await Medicine.create(
      {
        category_id,
        name: cleanName,
        desc: desc ? String(desc).trim() : null,
        price,
        SKU_code: cleanSku,
        // Produk baru belum memiliki batch stok, jadi status awal selalu menunggu stok masuk
        status: "out of stock",
        is_non_prescription: is_non_prescription !== undefined ? Boolean(is_non_prescription) : true,
        image: image || null,
      },
      { transaction: t }
    );

    await t.commit();

    await recordActivityLog({
      admin_id: req.user?.id,
      action: "CREATE_MEDICINE",
      description: `Admin menambahkan obat baru: ${name} (SKU: ${SKU_code}, Rp ${price})`,
      entity_type: "Medicine",
      entity_id: newMedicine.id,
      req,
    });

    return res.status(201).json({
      status: "success",
      message: "Data obat berhasil ditambahkan",
      data: newMedicine,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// Read All Medicines (hanya obat non-resep aktif untuk publik; admin bisa filter include_all=1)
exports.getAllMedicines = async (req, res, next) => {
  try {
    await autoPullExpiredBatches();
    const { search, category_id, include_all } = req.query;
    const whereClause = {};

    if (!include_all) {
      whereClause.is_non_prescription = true;
      whereClause.is_active = true;
    }

    if (search) {
      whereClause.name = { [Op.like]: `%${search}%` };
    }

    if (category_id) {
      whereClause.category_id = category_id;
    }

    const medicines = await Medicine.findAll({
      where: whereClause,
      include: [{ model: Category }, { model: MedicineBatch, as: "batches" }],
    });

    const soldMap = await getSoldCountMap(medicines.map((m) => m.id));

    const data = medicines.map((m) => {
      const plain = m.toJSON();
      if (!include_all) {
        plain.batches = (plain.batches || []).filter((b) => isBatchSafeForOnlineSale(b));
      }
      plain.sold_count = Number(soldMap[plain.id] || 0);
      return plain;
    });

    return res.status(200).json({
      status: "success",
      data,
    });
  } catch (error) {
    next(error);
  }
};

// Read Expired & Near-Expiry Inventory Batches (Peringatan otomatis <= 30 hari)
exports.getExpiredBatches = async (req, res, next) => {
  try {
    await autoPullExpiredBatches({ force: true });
    const daysParam = Math.max(0, parseInt(req.query.within_days || "30", 10) || 30);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const cutoff = new Date(today);
    cutoff.setDate(cutoff.getDate() + daysParam);
    const cutoffStr = cutoff.toISOString().slice(0, 10);

    const batches = await MedicineBatch.findAll({
      where: {
        expiry_date: { [Op.lte]: cutoffStr },
      },
      include: [
        {
          model: Medicine,
          include: [{ model: Category }],
        },
      ],
      order: [["expiry_date", "ASC"]],
    });

    const formatted = batches.map((b) => {
      const plain = b.toJSON ? b.toJSON() : b;
      const exp = new Date(plain.expiry_date);
      exp.setHours(0, 0, 0, 0);
      const daysRemaining = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const risk_category = daysRemaining <= 30 ? "warning" : "safe";
      return {
        ...plain,
        days_remaining: daysRemaining,
        risk_category,
        status_label: daysRemaining <= 30 ? "Peringatan" : "Aman",
      };
    });

    return res.status(200).json({
      status: "success",
      total: formatted.length,
      data: formatted,
    });
  } catch (error) {
    next(error);
  }
};

// Read One Medicine By ID
exports.getMedicineById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const medicine = await Medicine.findByPk(id, {
      include: [{ model: Category }, { model: MedicineBatch, as: "batches" }],
    });

    if (!medicine) {
      return res.status(404).json({ message: "Data obat tidak ditemukan" });
    }

    const soldMap = await getSoldCountMap([medicine.id]);
    const plain = medicine.toJSON();
    plain.sold_count = Number(soldMap[plain.id] || 0);

    return res.status(200).json({
      status: "success",
      data: plain,
    });
  } catch (error) {
    next(error);
  }
};

// Update Medicine
exports.updateMedicine = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { category_id, name, desc, price, SKU_code, status, image, is_non_prescription } = req.body;

    const medicine = await Medicine.findByPk(id, { transaction: t });
    if (!medicine) {
      await t.rollback();
      return res.status(404).json({ message: "Data obat tidak ditemukan" });
    }

    const cleanName = name ? String(name).trim() : medicine.name;
    const cleanSku = SKU_code ? String(SKU_code).trim().toUpperCase() : medicine.SKU_code;

    if (category_id) {
      const category = await Category.findByPk(category_id, { transaction: t });
      if (!category) {
        await t.rollback();
        return res.status(400).json({ message: "Kategori yang dipilih tidak ditemukan." });
      }
    }

    const dupName = await Medicine.findOne({
      where: {
        id: { [Op.ne]: medicine.id },
        [Op.and]: [sequelize.where(sequelize.fn("LOWER", sequelize.col("name")), cleanName.toLowerCase())],
      },
      transaction: t,
    });
    if (dupName) {
      await t.rollback();
      return res.status(409).json({ message: `Produk "${cleanName}" sudah terdaftar di katalog.` });
    }

    const dupSku = await Medicine.findOne({
      where: { id: { [Op.ne]: medicine.id }, SKU_code: cleanSku },
      transaction: t,
    });
    if (dupSku) {
      await t.rollback();
      return res.status(409).json({ message: `Kode SKU "${cleanSku}" sudah digunakan produk lain.` });
    }

    let resolvedStatus = status || medicine.status;
    if (resolvedStatus === "in stock") {
      const batches = await MedicineBatch.findAll({
        where: { medicine_id: medicine.id },
        transaction: t,
      });
      const validStock = batches
        .filter((b) => isBatchSafeForOnlineSale(b))
        .reduce((sum, b) => sum + Number(b.stock || 0), 0);
      if (validStock <= 0) {
        resolvedStatus = "out of stock";
      }
    }

    await medicine.update(
      {
        category_id: category_id || medicine.category_id,
        name: cleanName,
        desc: desc !== undefined ? (desc ? String(desc).trim() : null) : medicine.desc,
        price: price || medicine.price,
        SKU_code: cleanSku,
        status: resolvedStatus,
        is_non_prescription:
          is_non_prescription !== undefined ? Boolean(is_non_prescription) : medicine.is_non_prescription,
        image: image !== undefined ? image : medicine.image,
      },
      { transaction: t }
    );

    await t.commit();

    await recordActivityLog({
      admin_id: req.user?.id,
      action: "UPDATE_MEDICINE",
      description: `Admin memperbarui obat #${medicine.id} (${medicine.name})`,
      entity_type: "Medicine",
      entity_id: medicine.id,
      req,
    });

    return res.status(200).json({
      status: "success",
      message: "Data obat berhasil diperbarui",
      data: medicine,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// Delete Medicine
exports.deleteMedicine = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;

    const medicine = await Medicine.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!medicine) {
      await t.rollback();
      return res.status(404).json({ message: "Data obat tidak ditemukan" });
    }

    const lockedBatches = await MedicineBatch.findAll({
      where: { medicine_id: medicine.id },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (lockedBatches.some((b) => Number(b.reserved_stock || 0) > 0)) {
      await t.rollback();
      return res.status(409).json({
        message:
          "Produk ini masih memiliki stok yang ditahan oleh pesanan yang menunggu pembayaran sehingga tidak dapat dihapus. Nonaktifkan status penjualannya saja.",
      });
    }

    const usedInOrder = await OrderItem.count({ where: { medicine_id: medicine.id }, transaction: t });
    if (usedInOrder > 0) {
      await t.rollback();
      return res.status(409).json({
        message:
          "Produk ini sudah pernah tercatat pada riwayat transaksi penjualan sehingga tidak dapat dihapus permanen. Nonaktifkan status penjualannya saja.",
      });
    }

    const medName = medicine.name;
    await CartItem.destroy({ where: { medicine_id: medicine.id }, transaction: t });
    await StockLog.destroy({ where: { medicine_id: medicine.id }, transaction: t });
    await MedicineBatch.destroy({ where: { medicine_id: medicine.id }, transaction: t });
    await medicine.destroy({ transaction: t });
    await t.commit();

    await recordActivityLog({
      admin_id: req.user?.id,
      action: "DELETE_MEDICINE",
      description: `Admin menghapus obat #${id} (${medName}) dari katalog`,
      entity_type: "Medicine",
      entity_id: Number(id),
      req,
    });

    return res.status(200).json({
      status: "success",
      message: "Data obat berhasil dihapus dari sistem",
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// ==========================================
// 2. DOMAIN: MEDICINE BATCH (STOK KLOTER) & FEFO LOGS
// ==========================================

// Ambil Riwayat Mutasi Stok & Audit Pemotongan FEFO
exports.getStockLogs = async (_req, res, next) => {
  try {
    const logs = await StockLog.findAll({
      include: [
        { model: Medicine, attributes: ["id", "name", "SKU_code"] },
        { model: MedicineBatch, attributes: ["id", "batch_number", "expiry_date"] },
        { model: User, as: "admin", attributes: ["id", "name", "role"] },
      ],
      order: [["createdAt", "DESC"]],
      limit: 150,
    });

    return res.status(200).json({
      status: "success",
      data: logs,
    });
  } catch (error) {
    next(error);
  }
};

// Tambah Batch / Kloter Stok Baru
exports.addMedicineBatch = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { medicine_id, batch_number, expiry_date, stock } = req.body;
    const cleanBatchNumber = String(batch_number || "").trim().toUpperCase();

    const medicine = await Medicine.findByPk(medicine_id, { transaction: t });
    if (!medicine) {
      await t.rollback();
      return res.status(404).json({ message: "Gagal menambah batch, data obat di katalog tidak ditemukan" });
    }

    const dupBatch = await MedicineBatch.findOne({
      where: { medicine_id, batch_number: cleanBatchNumber },
      transaction: t,
    });
    if (dupBatch) {
      await t.rollback();
      return res.status(409).json({
        message: `Nomor batch "${cleanBatchNumber}" sudah terdaftar pada produk ini.`,
      });
    }

    const newBatch = await MedicineBatch.create(
      {
        medicine_id,
        batch_number: cleanBatchNumber,
        expiry_date: String(expiry_date).slice(0, 10),
        stock,
      },
      { transaction: t }
    );

    await syncMedicineStockStatus(medicine_id, t);
    await t.commit();

    await recordStockLogSafe({
      medicine_id: Number(medicine_id),
      batch_id: newBatch.id,
      admin_id: req.user?.id || null,
      activity_type: "stock_in",
      quantity: Number(stock),
      stock_before: 0,
      stock_after: Number(stock),
      notes: `Penambahan kloter baru ${batch_number} (ED: ${String(expiry_date).slice(0, 10)})`,
    });

    await recordActivityLog({
      admin_id: req.user?.id,
      action: "ADD_MEDICINE_BATCH",
      description: `Admin menambahkan kloter ${batch_number} (${stock} unit, ED: ${String(expiry_date).slice(0, 10)}) untuk ${medicine.name}`,
      entity_type: "MedicineBatch",
      entity_id: newBatch.id,
      req,
    });

    // Peringatan otomatis jika stok sedikit atau dekat kedaluwarsa
    checkAndNotifyInventoryAlerts(medicine_id);

    return res.status(201).json({
      status: "success",
      message: "Kloter stok (batch) baru berhasil ditambahkan",
      data: newBatch,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// Hapus Batch Tertentu
exports.deleteMedicineBatch = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { batchId } = req.params;

    const batch = await MedicineBatch.findByPk(batchId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!batch) {
      await t.rollback();
      return res.status(404).json({ message: "Data stok tidak ditemukan" });
    }

    if (Number(batch.reserved_stock || 0) > 0) {
      await t.rollback();
      return res.status(409).json({
        message:
          "Data stok ini sedang ditahan oleh pesanan yang menunggu pembayaran sehingga tidak dapat dihapus.",
      });
    }

    const usedInOrder = await OrderItemBatch.count({ where: { batch_id: batch.id }, transaction: t });
    if (usedInOrder > 0) {
      await t.rollback();
      return res.status(409).json({
        message:
          "Data stok ini sudah pernah tercatat pada riwayat transaksi penjualan sehingga tidak dapat dihapus permanen. Ubah jumlah stok menjadi 0 jika ingin menghentikan penjualannya.",
      });
    }

    const bNum = batch.batch_number;
    const medId = batch.medicine_id;
    // Lepas relasi batch_id di StockLogs (nullable) agar riwayat stok tetap terjaga saat batch dihapus
    await StockLog.update({ batch_id: null }, { where: { batch_id: batch.id }, transaction: t });
    await batch.destroy({ transaction: t });
    await syncMedicineStockStatus(medId, t);
    await t.commit();

    await recordActivityLog({
      admin_id: req.user?.id,
      action: "DELETE_MEDICINE_BATCH",
      description: `Admin menghapus kloter ${bNum} (Obat #${medId})`,
      entity_type: "MedicineBatch",
      entity_id: Number(batchId),
      req,
    });

    return res.status(200).json({
      status: "success",
      message: "Kloter stok (batch) berhasil dihapus",
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// Update Batch
exports.updateMedicineBatch = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { batchId } = req.params;
    const { batch_number, expiry_date, stock, reason, notes } = req.body;

    const batch = await MedicineBatch.findByPk(batchId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!batch) {
      await t.rollback();
      return res.status(404).json({ message: "Data stok tidak ditemukan" });
    }

    const prevStock = batch.stock;
    const nextStock = stock !== undefined ? Number(stock) : prevStock;
    if (!Number.isInteger(nextStock) || nextStock < 0 || nextStock > 100000) {
      await t.rollback();
      return res.status(400).json({ message: "Jumlah stok batch harus berupa bilangan bulat 0–100.000." });
    }
    const cleanReason = String(reason || notes || "").trim().slice(0, 180);

    await batch.update(
      {
        batch_number: batch_number || batch.batch_number,
        expiry_date: expiry_date || batch.expiry_date,
        stock: nextStock,
      },
      { transaction: t }
    );

    await syncMedicineStockStatus(batch.medicine_id, t);
    await t.commit();

    if (nextStock !== prevStock) {
      const noteText = cleanReason
        ? `${cleanReason} — kloter ${batch.batch_number} (${prevStock} -> ${nextStock})`
        : `Penyesuaian stok kloter ${batch.batch_number} (${prevStock} -> ${nextStock})`;
      await recordStockLogSafe({
        medicine_id: batch.medicine_id,
        batch_id: batch.id,
        admin_id: req.user?.id || null,
        activity_type: "adjustment",
        quantity: Math.abs(nextStock - prevStock),
        stock_before: prevStock,
        stock_after: nextStock,
        notes: noteText,
      });
    }

    await recordActivityLog({
      admin_id: req.user?.id,
      action: "UPDATE_MEDICINE_BATCH",
      description: `Admin memperbarui kloter ${batch.batch_number} (stok: ${prevStock} -> ${nextStock})${cleanReason ? ` [${cleanReason}]` : ""}`,
      entity_type: "MedicineBatch",
      entity_id: batch.id,
      req,
    });

    checkAndNotifyInventoryAlerts(batch.medicine_id);

    return res.status(200).json({
      status: "success",
      message: "Kloter stok (batch) berhasil diperbarui",
      data: batch,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// Tarik Fisik Kloter Kedaluwarsa / Karantina dari Rak (Menolkan stok & mencatat mutasi stok)
exports.pullExpiredBatch = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { batchId } = req.params;
    const batch = await MedicineBatch.findByPk(batchId, { transaction: t });

    if (!batch) {
      await t.rollback();
      return res.status(404).json({ message: "Kloter stok (batch) tidak ditemukan" });
    }

    const prevStock = batch.stock || 0;
    await batch.update({ stock: 0 }, { transaction: t });
    await syncMedicineStockStatus(batch.medicine_id, t);
    await t.commit();

    if (prevStock > 0) {
      await recordStockLogSafe({
        medicine_id: batch.medicine_id,
        batch_id: batch.id,
        admin_id: req.user?.id || null,
        activity_type: "adjustment",
        quantity: prevStock,
        stock_before: prevStock,
        stock_after: 0,
        notes: `Penarikan fisik kloter kedaluwarsa/karantina ${batch.batch_number} (ED: ${batch.expiry_date}) dari rak`,
      });
    }

    await recordActivityLog({
      admin_id: req.user?.id,
      action: "PULL_EXPIRED_BATCH",
      description: `Admin menarik kloter ${batch.batch_number} (stok ${prevStock} -> 0) dari rak jual`,
      entity_type: "MedicineBatch",
      entity_id: batch.id,
      req,
    });

    return res.status(200).json({
      status: "success",
      message: `Kloter ${batch.batch_number} berhasil ditarik dari rak (stok menjadi 0).`,
      data: batch,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};
