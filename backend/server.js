"use strict";

require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const { sequelize } = require("./models");
const apiRouter = require("./routes/api");
const { createRateLimiter } = require("./middleware/rateLimitMiddleware");
const {
  releaseExpiredMidtransOrders,
  evaluateWavesDispatchState,
} = require("./utils/deliveryWaveService");
const { cleanupExpiredChatSessions } = require("./controllers/chatController");
const { syncPendingMidtransOrders } = require("./controllers/orderController");

const app = express();
const PORT = process.env.PORT || 3000;

app.disable("x-powered-by");
app.set("trust proxy", 1);

// Header keamanan HTTP dasar
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const allowedOrigins = String(process.env.CORS_ORIGIN || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(cors(allowedOrigins.length > 0 ? { origin: allowedOrigins } : undefined));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.get("/", (req, res) => {
  return res.status(200).json({
    status: "success",
    message: "Welcome to Apotek API Backend Engine v1.0.0",
    timestamp: new Date(),
  });
});

app.get("/health", async (req, res) => {
  try {
    await sequelize.authenticate();
    return res.status(200).json({
      status: "ok",
      database: "connected",
      uptime_seconds: Math.floor(process.uptime()),
      timestamp: new Date(),
    });
  } catch (error) {
    return res.status(503).json({
      status: "error",
      database: "disconnected",
      message: error.message,
      timestamp: new Date(),
    });
  }
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Terlalu banyak percobaan autentikasi dari IP ini. Silakan tunggu 15 menit.",
});

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: "Terlalu banyak permintaan API dari IP ini. Silakan tunggu sebentar.",
});

app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/register/request-otp", authLimiter);
app.use("/api/auth/forgot-password", authLimiter);
app.use("/api", apiLimiter);

app.use("/api", apiRouter);

app.use((req, res, next) => {
  return res.status(404).json({
    status: "error",
    message: `Jalur API ${req.originalUrl} tidak ditemukan di server ini.`,
  });
});

app.use((err, req, res, next) => {
  console.error("Database/Server Error Log:", err);

  const statusCode = err.status || 500;

  return res.status(statusCode).json({
    status: "error",
    message: err.message || "Terjadi kesalahan internal pada server database apotek.",
    error: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
});

const startServer = async () => {
  try {
    if (
      process.env.NODE_ENV === "production" &&
      (!process.env.JWT_SECRET ||
        process.env.JWT_SECRET === "apotek_hadinata_capstone_secret_key_2026")
    ) {
      throw new Error("JWT_SECRET wajib diisi dengan kunci rahasia acak yang kuat di mode production.");
    }
    await sequelize.authenticate();
    console.log("Database MySQL berhasil terhubung dengan aman.");

    await sequelize.sync({ alter: false });
    console.log("Seluruh struktur model database berhasil disinkronkan.");

    // Worker berkala (tiap 30 detik): sinkronisasi pembayaran Midtrans otomatis, batas bayar 30 menit, gelombang Shift 1/2, & auto-akhiri sesi chat idle 1 jam
    cleanupExpiredChatSessions().catch(() => {});
    syncPendingMidtransOrders().catch(() => {});
    setInterval(() => {
      syncPendingMidtransOrders().catch(() => {});
      releaseExpiredMidtransOrders().catch(() => {});
      evaluateWavesDispatchState().catch(() => {});
      cleanupExpiredChatSessions().catch(() => {});
    }, 30 * 1000).unref();

    app.listen(PORT, () => {
      console.log(`Server berjalan lancar di http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Gagal menyalakan server backend apotek:", error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = app;
