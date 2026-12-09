"use strict";
const { body } = require("express-validator");
const validateResult = require("../validationReporter");

exports.validateOnlineCheckout = [
  body("items").isArray({ min: 1 }).withMessage("Harus ada minimal 1 obat yang dibeli"),
  body("items.*.medicine_id").isInt().withMessage("ID Obat di dalam item harus valid"),
  body("items.*.quantity").isInt({ min: 1 }).withMessage("Kuantitas item minimal 1"),
  body("shipping_address").notEmpty().withMessage("Alamat pengiriman wajib diisi"),
  body("latitude").isFloat().withMessage("Koordinat Latitude tidak valid"),
  body("longitude").isFloat().withMessage("Koordinat Longitude tidak valid"),
  body("payment_method")
    .optional()
    .isIn(["MIDTRANS", "QRIS", "COD"])
    .withMessage("Metode pembayaran hanya mendukung Transfer Bank (MIDTRANS), QRIS, atau COD"),
  body("payment_bank")
    .optional({ nullable: true })
    .isIn(["BRI", "BNI", "BCA", "MANDIRI", "PERMATA"])
    .withMessage("Bank tujuan tidak valid"),
  body("preferred_shift")
    .optional({ nullable: true })
    .isInt({ min: 1, max: 2 })
    .withMessage("Pilihan shift pengantaran hanya mendukung Shift 1 atau Shift 2"),
  body("preferred_delivery_date")
    .optional({ nullable: true })
    .isISO8601()
    .withMessage("Format tanggal pengantaran tidak valid"),
  validateResult,
];
