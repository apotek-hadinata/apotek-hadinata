"use strict";

const { SystemSetting, User } = require("../models");
const { recordActivityLog } = require("../utils/activityLogger");
const { getShiftAvailability } = require("../utils/deliveryWaveService");
const { isValidPhone, isValidSipa } = require("../utils/inputValidators");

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
    setting_value: "-2.5566608",
    description: "Titik koordinat Latitude gerai fisik Apotek Hadinata (Sampit)",
  },
  {
    setting_key: "apotek_longitude",
    setting_value: "112.9564639",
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
    setting_value: "Jalan Kopi Selatan, Mentawa Baru Hilir, Kec. Mentawa Baru Ketapang, Kabupaten Kotawaringin Timur, Kalimantan Tengah 74321",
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

const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const SETTING_RULES = {
  shipping_base_fee: { label: "Tarif Dasar Ongkir", type: "int", min: 0, max: 100000, unit: "Rp" },
  shipping_cost_default: { label: "Tarif Dasar Ongkir", type: "int", min: 0, max: 100000, unit: "Rp" },
  shipping_base_distance_km: { label: "Jarak Dasar", type: "float", min: 0.5, max: 15, unit: "KM" },
  shipping_per_km_fee: { label: "Tarif Tambahan / KM", type: "int", min: 0, max: 25000, unit: "Rp" },
  max_delivery_distance_km: { label: "Batas Jarak Maksimal", type: "float", min: 1, max: 50, unit: "KM" },
  free_shipping_min_order: { label: "Ambang Bebas Ongkir", type: "int", min: 0, max: 5000000, unit: "Rp" },
  apotek_latitude: { label: "Latitude Gerai", type: "float", min: -90, max: 90 },
  apotek_longitude: { label: "Longitude Gerai", type: "float", min: -180, max: 180 },
  delivery_batch_max_quota: { label: "Kuota Pesanan per Shift", type: "int", min: 1, max: 100, unit: "pesanan" },
  delivery_dispatch_min_packets: { label: "Minimal Paket Berangkat", type: "int", min: 1, max: 20, unit: "paket" },
  delivery_wave_wait_minutes: { label: "Timer Tunggu Kumpul", type: "int", min: 5, max: 180, unit: "menit" },
  shift_1_start: { label: "Jam Mulai Shift 1", type: "time" },
  shift_1_end: { label: "Jam Tutup Shift 1", type: "time" },
  shift_2_start: { label: "Jam Mulai Shift 2", type: "time" },
  shift_2_end: { label: "Jam Tutup Shift 2", type: "time" },
  order_cutoff_time: { label: "Batas Terima Pesanan", type: "time" },
  shift_1_enabled: { label: "Status Shift 1", type: "bool" },
  shift_2_enabled: { label: "Status Shift 2", type: "bool" },
  cod_max_amount: { label: "Batas Maksimal COD", type: "int", min: 0, max: 2000000, unit: "Rp" },
  midtrans_payment_deadline_minutes: { label: "Batas Bayar Midtrans", type: "int", min: 5, max: 1440, unit: "menit" },
  sipa_number: { label: "Nomor SIPA", type: "sipa" },
  operational_hours: { label: "Jam Operasional", type: "text", minLen: 5, maxLen: 150 },
  store_phone: { label: "Nomor Telepon Gerai", type: "phone" },
  store_address: { label: "Alamat Gerai", type: "text", minLen: 10, maxLen: 300 },
};

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const validateSettingsPayload = (payload, existingMap = {}) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, message: "Payload pengaturan tidak valid." };
  }

  const sanitized = {};

  for (const [key, raw] of Object.entries(payload)) {
    if (raw === undefined || raw === null) continue;
    const rule = SETTING_RULES[key];
    if (!rule) continue;

    const val = String(raw).trim();
    if (val === "") {
      return { ok: false, message: `${rule.label} tidak boleh kosong.` };
    }

    if (rule.type === "int" || rule.type === "float") {
      const num = Number(val);
      if (!Number.isFinite(num) || (rule.type === "int" && !Number.isInteger(num))) {
        return { ok: false, message: `${rule.label} harus berupa angka${rule.type === "int" ? " bulat" : ""} yang valid.` };
      }
      if (num < rule.min || num > rule.max) {
        const suffix = rule.unit ? ` ${rule.unit}` : "";
        return {
          ok: false,
          message: `${rule.label} harus antara ${rule.min.toLocaleString("id-ID")} sampai ${rule.max.toLocaleString("id-ID")}${suffix}.`,
        };
      }
      sanitized[key] = String(num);
    } else if (rule.type === "time") {
      if (!TIME_HHMM_RE.test(val)) {
        return { ok: false, message: `${rule.label} harus berformat jam valid HH:MM (contoh 07:00).` };
      }
      sanitized[key] = val;
    } else if (rule.type === "bool") {
      if (val !== "true" && val !== "false") {
        return { ok: false, message: `${rule.label} hanya boleh bernilai aktif atau tutup.` };
      }
      sanitized[key] = val;
    } else if (rule.type === "phone") {
      if (!isValidPhone(val)) {
        return { ok: false, message: `${rule.label} hanya boleh angka Indonesia valid (contoh: +62 812-7878-5387 atau 0812xxxxxxxx).` };
      }
      sanitized[key] = val;
    } else if (rule.type === "sipa") {
      if (!isValidSipa(val)) {
        return { ok: false, message: `${rule.label} tidak valid. Gunakan format resmi (contoh: 464/SIPA-120/2026).` };
      }
      sanitized[key] = val.toUpperCase();
    } else if (rule.type === "text") {
      if (val.length < rule.minLen || val.length > rule.maxLen) {
        return {
          ok: false,
          message: `${rule.label} harus ${rule.minLen}–${rule.maxLen} karakter.`,
        };
      }
      sanitized[key] = val;
    }
  }

  const merged = { ...existingMap, ...sanitized };

  const baseDist = Number(merged.shipping_base_distance_km);
  const maxDist = Number(merged.max_delivery_distance_km);
  if (Number.isFinite(baseDist) && Number.isFinite(maxDist) && maxDist < baseDist) {
    return { ok: false, message: "Batas Jarak Maksimal (KM) tidak boleh lebih kecil dari Jarak Dasar (KM)." };
  }

  const s1Start = merged.shift_1_start;
  const s1End = merged.shift_1_end;
  const s2Start = merged.shift_2_start;
  const s2End = merged.shift_2_end;
  const cutoff = merged.order_cutoff_time;

  if (TIME_HHMM_RE.test(s1Start || "") && TIME_HHMM_RE.test(s1End || "")) {
    if (toMinutes(s1Start) >= toMinutes(s1End)) {
      return { ok: false, message: "Jam mulai Shift 1 harus lebih awal dari jam tutup Shift 1." };
    }
  }
  if (TIME_HHMM_RE.test(s2Start || "") && TIME_HHMM_RE.test(s2End || "")) {
    if (toMinutes(s2Start) >= toMinutes(s2End)) {
      return { ok: false, message: "Jam mulai Shift 2 harus lebih awal dari jam tutup Shift 2." };
    }
  }
  if (TIME_HHMM_RE.test(s1End || "") && TIME_HHMM_RE.test(s2Start || "")) {
    if (toMinutes(s1End) > toMinutes(s2Start)) {
      return { ok: false, message: "Jam tutup Shift 1 tidak boleh melewati jam mulai Shift 2." };
    }
  }
  if (TIME_HHMM_RE.test(cutoff || "") && TIME_HHMM_RE.test(s2End || "")) {
    if (toMinutes(cutoff) > toMinutes(s2End)) {
      return { ok: false, message: "Batas terima pesanan online tidak boleh melewati jam tutup Shift 2." };
    }
  }

  return { ok: true, data: sanitized };
};

exports.validateSettingsPayload = validateSettingsPayload;

// 3. Perbarui Pengaturan Sistem (Sisi Admin)
exports.updateSettings = async (req, res, next) => {
  try {
    const adminId = req.user.id;
    const settingsPayload = req.body;

    const existingRows = await SystemSetting.findAll();
    const existingMap = {};
    for (const s of existingRows) {
      existingMap[s.setting_key] = s.setting_value;
    }

    const validation = validateSettingsPayload(settingsPayload, existingMap);
    if (!validation.ok) {
      return res.status(400).json({ status: "error", message: validation.message });
    }

    const updatedKeys = [];

    for (const [key, value] of Object.entries(validation.data)) {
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
        if (!(key === "shipping_cost_default" && validation.data.shipping_base_fee !== undefined)) {
          const rule = SETTING_RULES[key];
          const label = rule?.label || key;
          const fmtVal = (v) => {
            if (rule?.type === "bool") return v === "true" ? "Aktif" : "Tutup";
            const n = Number(v);
            if (rule?.unit === "Rp" && Number.isFinite(n)) return `Rp ${n.toLocaleString("id-ID")}`;
            if (rule?.unit && Number.isFinite(n)) return `${n.toLocaleString("id-ID")} ${rule.unit}`;
            return v;
          };
          updatedKeys.push(`${label}: ${fmtVal(oldValue)} -> ${fmtVal(String(value))}`);
        }
      }
    }

    if (updatedKeys.length > 0) {
      await recordActivityLog({
        admin_id: adminId,
        action: "UPDATE_SYSTEM_SETTINGS",
        description: `Admin memperbarui pengaturan: ${updatedKeys.join("; ")}`,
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

