"use strict";
const { body } = require("express-validator");
const validateResult = require("../validationReporter");

const CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MIN_NEW_BATCH_EXPIRY_DAYS = 60;
const KEYBOARD_SMASH_RE =
  /(?:qwert|werty|ertyu|rtyui|tyuio|yuiop|asdfg|sdfgh|dfghj|fghjk|ghjkl|zxcvb|xcvbn|cvbnm)/i;

// Daftar zat aktif obat keras / antibiotik oral / psikotropika / narkotika yang dilarang dijual bebas online (PerBPOM 8/2020)
const RESTRICTED_RX_REGEX =
  /\b(amoxicillin|amoksisilin|azithromycin|azitromisin|ciprofloxacin|siprofloksasin|cefixime|sefiksim|cefadroxil|sefadroksil|metronidazole|metronidazol|clindamycin|klindamisin|tetracycline|tetrasiklin|doxycycline|doksisiklin|erythromycin|eritromisin|alprazolam|diazepam|lorazepam|clonazepam|tramadol|codeine|kodein|morphine|morfin|fentanyl|oxycodone|pethidine|misoprostol|sildenafil|tadalafil|isotretinoin|dexamethasone|deksametason|prednisone|prednison|methylprednisolone|metilprednisolon|metformin|amlodipine|amlodipin|simvastatin|captopril|kaptopril|asam\s+mefenamat|mefenamic|diclofenac|diklofenak|ketorolac|ketorolak)\b/i;

const isReadableMedicineName = (raw, { req }) => {
  const value = String(raw || "").trim().replace(/\s+/g, " ");
  if (value.length < 3 || value.length > 150) {
    throw new Error("Nama produk wajib 3–150 karakter");
  }
  if ((value.match(/[A-Za-z]/g) || []).length < 3) {
    throw new Error("Nama produk harus mengandung minimal 3 huruf (tidak boleh angka/simbol saja)");
  }
  if (/(.)\1\1/i.test(value)) {
    throw new Error("Nama produk tidak boleh mengandung huruf berulang tidak wajar");
  }
  if (/[bcdfghjklmnpqrstvwxyz]{6,}/i.test(value) || KEYBOARD_SMASH_RE.test(value)) {
    throw new Error("Nama produk tampak seperti ketikan acak. Gunakan nama produk farmasi yang jelas");
  }
  const pureLetterWords = value.match(/[A-Za-z]+/g) || [];
  for (const word of pureLetterWords) {
    if (word.length > 16) {
      throw new Error("Setiap kata pada nama produk maksimal 16 huruf (pisahkan dengan spasi)");
    }
    if (word.length >= 5) {
      const vowels = (word.match(/[aeiou]/gi) || []).length;
      if (vowels === 0) {
        throw new Error("Nama produk harus menggunakan kata yang dapat dibaca dengan jelas");
      }
    }
  }
  const isNonRx = req.body?.is_non_prescription !== false && req.body?.is_non_prescription !== "false";
  if (isNonRx && RESTRICTED_RX_REGEX.test(value)) {
    throw new Error(
      "Obat keras, antibiotik, psikotropika, atau narkotika tidak boleh dijual bebas tanpa resep secara daring (PerBPOM 8/2020)"
    );
  }
  return true;
};

const isValidMedicineDesc = (raw, { req }) => {
  const value = String(raw || "").trim();
  if (value.length < 20 || value.length > 1000) {
    throw new Error(
      "Deskripsi & aturan pakai wajib 20–1000 karakter (cantumkan kegunaan, aturan pakai, & peringatan sesuai PerBPOM 8/2020)"
    );
  }
  if ((value.match(/[A-Za-z]/g) || []).length < 10 || /(.)\1\1\1/i.test(value) || KEYBOARD_SMASH_RE.test(value)) {
    throw new Error("Deskripsi & aturan pakai harus berisi informasi produk yang jelas");
  }
  const isNonRx = req.body?.is_non_prescription !== false && req.body?.is_non_prescription !== "false";
  if (isNonRx && RESTRICTED_RX_REGEX.test(value)) {
    throw new Error(
      "Deskripsi mengandung zat obat keras/resep yang dilarang dijual bebas secara daring (PerBPOM 8/2020)"
    );
  }
  return true;
};

const isValidImageRef = (raw) => {
  if (raw === undefined || raw === null || String(raw).trim() === "") return true;
  const val = String(raw).trim();
  if (val.startsWith("/uploads/")) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

// Batch baru wajib punya sisa masa simpan minimal 60 hari dari hari ini
const isSafeBatchExpiryDate = (val) => {
  const iso = String(val || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const minDate = new Date();
  minDate.setHours(0, 0, 0, 0);
  minDate.setDate(minDate.getDate() + MIN_NEW_BATCH_EXPIRY_DAYS);
  const minIso = `${minDate.getFullYear()}-${String(minDate.getMonth() + 1).padStart(2, "0")}-${String(
    minDate.getDate()
  ).padStart(2, "0")}`;
  return iso >= minIso;
};

exports.validateMedicine = [
  body("category_id")
    .isInt({ min: 1 })
    .withMessage("Kategori produk wajib dipilih"),
  body("name")
    .trim()
    .customSanitizer((v) => String(v || "").replace(/\s+/g, " "))
    .custom(isReadableMedicineName),
  body("price")
    .isInt({ min: 500, max: 5000000 })
    .withMessage("Harga produk harus antara Rp 500 sampai Rp 5.000.000"),
  body("SKU_code")
    .trim()
    .isLength({ min: 3, max: 40 })
    .withMessage("Kode Produk wajib 3–40 karakter")
    .matches(CODE_REGEX)
    .withMessage("Kode Produk hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung tanpa spasi"),
  body("desc").trim().custom(isValidMedicineDesc),
  body("image")
    .optional({ nullable: true })
    .custom((val) => {
      if (!isValidImageRef(val)) {
        throw new Error("Foto produk harus berupa hasil unggah (/uploads/...) atau URL http(s) yang valid");
      }
      return true;
    }),
  validateResult,
];

exports.validateBatch = [
  body("medicine_id")
    .isInt({ min: 1 })
    .withMessage("Produk tidak valid"),
  body("batch_number")
    .trim()
    .isLength({ min: 3, max: 40 })
    .withMessage("Nomor batch wajib 3–40 karakter")
    .matches(CODE_REGEX)
    .withMessage("Nomor batch hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung tanpa spasi"),
  body("expiry_date")
    .isISO8601()
    .withMessage("Format tanggal kedaluwarsa wajib YYYY-MM-DD")
    .custom(isSafeBatchExpiryDate)
    .withMessage(`Tanggal kedaluwarsa batch baru minimal ${MIN_NEW_BATCH_EXPIRY_DAYS} hari dari hari ini`),
  body("stock")
    .isInt({ min: 1, max: 100000 })
    .withMessage("Stok awal batch baru harus antara 1 sampai 100.000 unit"),
  validateResult,
];
