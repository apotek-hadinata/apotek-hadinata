"use strict";

const { SystemSetting, User } = require("../models");
const { recordActivityLog } = require("../utils/activityLogger");
const { getShiftAvailability } = require("../utils/deliveryWaveService");

const DEFAULT_SETTINGS = [
  {
    setting_key: "delivery_batch_max_quota",
    setting_value: "10",
    description: "Kuota bawaan maksimal pesanan per shift pengantaran Sampit (bawaan 10)",
  },
  {
    setting_key: "delivery_dispatch_min_packets",
    setting_value: "5",
    description: "Jumlah paket terkumpul sebagai pemicu keberangkatan cepat kurir (bawaan 5 paket)",
  },
  {
    setting_key: "delivery_wave_wait_minutes",
    setting_value: "30",
    description: "Timer tunggu pengumpulan tugas pengantaran setelah pesanan pertama ACC (menit)",
  },
  {
    setting_key: "shift_1_start",
    setting_value: "07:00",
    description: "Jam mulai Shift 1 Pagi pengantaran kurir internal",
  },
  {
    setting_key: "shift_1_end",
    setting_value: "11:00",
    description: "Jam tutup Shift 1 Pagi pengantaran kurir internal",
  },
  {
    setting_key: "shift_2_start",
    setting_value: "13:00",
    description: "Jam mulai Shift 2 Siang pengantaran kurir internal",
  },
  {
    setting_key: "shift_2_end",
    setting_value: "16:30",
    description: "Jam tutup Shift 2 Siang pengantaran kurir internal (16:30 WIB)",
  },
  {
    setting_key: "shift_1_enabled",
    setting_value: "true",
    description: "Status buka/tutup pendaftaran pengantaran Shift 1 oleh Admin",
  },
  {
    setting_key: "shift_2_enabled",
    setting_value: "true",
    description: "Status buka/tutup pendaftaran pengantaran Shift 2 oleh Admin",
  },
  {
    setting_key: "order_cutoff_time",
    setting_value: "16:00",
    description: "Batas akhir penerimaan pesanan online harian (07:00–16:00 WIB)",
  },
  {
    setting_key: "cod_max_amount",
    setting_value: "200000",
    description: "Batas nominal maksimal pembayaran Cash on Delivery / COD (Rupiah)",
  },
  {
    setting_key: "max_delivery_distance_km",
    setting_value: "25",
    description: "Batas jarak maksimal layanan pengantaran wilayah Sampit (KM)",
  },
  {
    setting_key: "midtrans_payment_deadline_minutes",
    setting_value: "30",
    description: "Batas waktu pembayaran Non-Tunai Midtrans sebelum stok tertahan dilepas (menit)",
  },
  {
    setting_key: "shipping_cost_default",
    setting_value: "8000",
    description: "Tarif standar / dasar ongkos kirim kurir internal apotek (Rupiah)",
  },
  {
    setting_key: "shipping_base_fee",
    setting_value: "8000",
    description: "Tarif dasar ongkos kirim untuk jarak awal (Rupiah)",
  },
  {
    setting_key: "shipping_base_distance_km",
    setting_value: "3",
    description: "Jarak awal yang termasuk dalam tarif dasar ongkos kirim (KM)",
  },
  {
    setting_key: "shipping_per_km_fee",
    setting_value: "2500",
    description: "Tarif tambahan ongkos kirim per KM setelah melewati jarak dasar (Rupiah/KM)",
  },
  {
    setting_key: "free_shipping_min_order",
    setting_value: "150000",
    description: "Ambang batas nominal belanja untuk fasilitas bebas ongkos kirim (Rupiah)",
  },
  {
    setting_key: "apotek_latitude",
    setting_value: "-2.5332",
    description: "Titik koordinat Latitude gerai fisik Apotek Hadinata (Sampit)",
  },
  {
    setting_key: "apotek_longitude",
    setting_value: "112.9561",
    description: "Titik koordinat Longitude gerai fisik Apotek Hadinata (Sampit)",
  },
  {
    setting_key: "sipa_number",
    setting_value: "464/SIPA-120/2026",
    description: "Nomor registrasi izin operasional farmasi resmi Apotek Hadinata",
  },
  {
    setting_key: "operational_hours",
    setting_value: "Shift 1: 07.00 - 11.00 | Shift 2: 13.00 - 16.30 WIB (Terima Pesanan 07.00 - 16.00 WIB)",
    description: "Jam pengantaran kurir internal Apotek Hadinata Sampit",
  },
  {
    setting_key: "store_phone",
    setting_value: "+62 812-7878-5387",
    description: "Nomor kontak resmi / WhatsApp CS Apotek Hadinata",
  },
  {
    setting_key: "store_address",
    setting_value: "Apotek Hadinata, Jl. Ahmad Yani No. 42, Mentawa Baru Hilir, Sampit",
    description: "Alamat gerai fisik farmasi pusat",
  },
];

// Pastikan pengaturan dasar selalu ada (auto-initialize jika kosong)
const ensureDefaultSettings = async (adminId = null) => {
  for (const def of DEFAULT_SETTINGS) {
    await SystemSetting.findOrCreate({
      where: { setting_key: def.setting_key },
      defaults: {
        setting_value: def.setting_value,
        description: def.description,
        updated_by: adminId,
      },
    });
  }
};

// 1. Ambil Pengaturan Terbuka untuk Kalkulasi Transaksi (Publik / Frontend)
exports.getPublicSettings = async (req, res, next) => {
  try {
    await ensureDefaultSettings();

    const all = await SystemSetting.findAll();
    const settingsMap = {};
    for (const s of all) {
      settingsMap[s.setting_key] = s.setting_value;
    }

    const shiftAvailability = await getShiftAvailability().catch(() => null);

    return res.status(200).json({
      status: "success",
      data: settingsMap,
      shift_availability: shiftAvailability,
    });
  } catch (error) {
    next(error);
  }
};

// 2. Ambil Semua Pengaturan Lengkap dengan Metadata (Sisi Admin)
exports.getAllSettingsAdmin = async (req, res, next) => {
  try {
    await ensureDefaultSettings(req.user.id);

    const all = await SystemSetting.findAll({
      include: [{ model: User, as: "updated_by_user", attributes: ["id", "name", "email"] }],
      order: [["id", "ASC"]],
    });

    return res.status(200).json({
      status: "success",
      data: all,
    });
  } catch (error) {
    next(error);
  }
};

// 3. Perbarui Pengaturan Sistem (Sisi Admin)
exports.updateSettings = async (req, res, next) => {
  try {
    const adminId = req.user.id;
    const settingsPayload = req.body; // e.g. { shipping_cost_default: "12000", free_shipping_min_order: "200000" }

    if (!settingsPayload || typeof settingsPayload !== "object") {
      return res.status(400).json({ message: "Payload pengaturan tidak valid." });
    }

    const updatedKeys = [];

    for (const [key, value] of Object.entries(settingsPayload)) {
      if (value === undefined || value === null) continue;

      const [record] = await SystemSetting.findOrCreate({
        where: { setting_key: key },
        defaults: {
          setting_value: String(value),
          updated_by: adminId,
        },
      });

      const oldValue = record.setting_value;
      if (oldValue !== String(value)) {
        await record.update({
          setting_value: String(value),
          updated_by: adminId,
        });
        updatedKeys.push(`${key}: ${oldValue} -> ${value}`);
      }
    }

    if (updatedKeys.length > 0) {
      await recordActivityLog({
        admin_id: adminId,
        action: "UPDATE_SYSTEM_SETTINGS",
        description: `Admin memperbarui pengaturan: ${updatedKeys.join(", ")}`,
        entity_type: "SystemSetting",
        req,
      });
    }

    const all = await SystemSetting.findAll();
    const settingsMap = {};
    for (const s of all) {
      settingsMap[s.setting_key] = s.setting_value;
    }

    return res.status(200).json({
      status: "success",
      message: "Pengaturan operasional apotek berhasil disimpan.",
      data: settingsMap,
    });
  } catch (error) {
    next(error);
  }
};

