"use strict";
const { body } = require("express-validator");
const validateResult = require("../validationReporter");

const KEYBOARD_SMASH_RE =
  /(?:qwert|werty|ertyu|rtyui|tyuio|yuiop|asdfg|sdfgh|dfghj|fghjk|ghjkl|zxcvb|xcvbn|cvbnm)/i;

const isReadableCategoryName = (raw) => {
  const value = String(raw || "").trim().replace(/\s+/g, " ");
  if (value.length < 3 || value.length > 50) {
    throw new Error("Nama kategori harus 3–50 karakter.");
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9\s&/,().-]*$/.test(value)) {
    throw new Error("Nama kategori hanya boleh huruf, angka, spasi, dan tanda baca (& / , . -).");
  }
  if ((value.match(/[A-Za-z]/g) || []).length < 2) {
    throw new Error("Nama kategori harus mengandung minimal 2 huruf.");
  }
  if (/(.)\1\1/i.test(value)) {
    throw new Error("Nama kategori tidak boleh mengandung huruf berulang tidak wajar.");
  }
  if (/[bcdfghjklmnpqrstvwxyz]{5,}/i.test(value) || /[aeiou]{4,}/i.test(value) || KEYBOARD_SMASH_RE.test(value)) {
    throw new Error("Nama kategori tampak seperti ketikan acak. Gunakan nama kategori obat yang jelas.");
  }
  const pureLetterWords = value.match(/[A-Za-z]+/g) || [];
  for (const word of pureLetterWords) {
    if (word.length > 16) {
      throw new Error("Setiap kata pada nama kategori maksimal 16 huruf (pisahkan dengan spasi).");
    }
    if (word.length >= 4) {
      const vowels = (word.match(/[aeiou]/gi) || []).length;
      const ratio = vowels / word.length;
      if (vowels === 0 || ratio < 0.15 || ratio > 0.85) {
        throw new Error("Nama kategori harus menggunakan kata yang dapat dibaca dengan jelas.");
      }
    }
  }
  return true;
};

exports.validateCategory = [
  body("name")
    .trim()
    .customSanitizer((v) => String(v || "").replace(/\s+/g, " "))
    .notEmpty()
    .withMessage("Nama kategori wajib diisi.")
    .custom(isReadableCategoryName),
  body("desc")
    .optional({ nullable: true })
    .trim()
    .isLength({ max: 300 })
    .withMessage("Deskripsi kategori maksimal 300 karakter."),
  validateResult,
];
