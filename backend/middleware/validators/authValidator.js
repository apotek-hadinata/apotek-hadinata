"use strict";
const { body } = require("express-validator");
const validateResult = require("../validationReporter");
const {
  isValidPersonName,
  isValidPhone,
  isValidEmail,
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
  isValidAuthIdentifier,
} = require("../../utils/inputValidators");

exports.validateRegister = [
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Nama lengkap tidak boleh kosong")
    .custom((val) => {
      if (!isValidPersonName(val)) {
        throw new Error("Nama lengkap hanya boleh berisi huruf (tanpa angka), 2–80 karakter");
      }
      return true;
    }),
  body("email")
    .trim()
    .custom((val) => {
      if (!isValidEmail(val)) {
        throw new Error("Format email tidak valid (maks. 100 karakter)");
      }
      return true;
    })
    .normalizeEmail({
      gmail_remove_dots: false,
      gmail_remove_subaddress: false,
      outlookdotcom_remove_subaddress: false,
      yahoo_remove_subaddress: false,
      icloud_remove_subaddress: false,
    }),
  body("phone")
    .trim()
    .custom((val) => {
      if (!isValidPhone(val)) {
        throw new Error("Nomor WhatsApp harus nomor Indonesia valid (10–13 digit, contoh: 0812xxxxxxxx)");
      }
      return true;
    }),
  body("password").custom((val) => {
    if (!isStrongPassword(val)) {
      throw new Error(STRONG_PASSWORD_MESSAGE);
    }
    return true;
  }),
  validateResult,
];

exports.validateLogin = [
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Email atau nomor WhatsApp wajib diisi")
    .custom((val) => {
      if (!isValidAuthIdentifier(val)) {
        throw new Error("Masukkan alamat email atau nomor WhatsApp Indonesia yang valid");
      }
      return true;
    }),
  body("password")
    .isLength({ min: 1, max: 64 })
    .withMessage("Kata sandi wajib diisi (maks. 64 karakter)"),
  validateResult,
];

exports.validateForgotPassword = [
  body("phone")
    .trim()
    .notEmpty()
    .withMessage("Nomor WhatsApp terdaftar wajib diisi")
    .custom((val) => {
      if (!isValidPhone(val)) {
        throw new Error("Masukkan nomor WhatsApp Indonesia yang valid (10–13 digit, contoh: 0812xxxxxxxx)");
      }
      return true;
    }),
  validateResult,
];

exports.validateVerifyResetOtp = [
  body("phone")
    .trim()
    .notEmpty()
    .withMessage("Nomor WhatsApp terdaftar wajib diisi")
    .custom((val) => {
      if (!isValidPhone(val)) {
        throw new Error("Masukkan nomor WhatsApp Indonesia yang valid (10–13 digit, contoh: 0812xxxxxxxx)");
      }
      return true;
    }),
  body("token")
    .trim()
    .matches(/^\d{6}$/)
    .withMessage("Kode OTP harus 6 digit angka"),
  validateResult,
];

exports.validateResetPassword = [
  body("token")
    .trim()
    .matches(/^\d{6}$/)
    .withMessage("Kode pemulihan harus 6 digit angka"),
  body("new_password").custom((val) => {
    if (!isStrongPassword(val)) {
      throw new Error(STRONG_PASSWORD_MESSAGE);
    }
    return true;
  }),
  validateResult,
];
