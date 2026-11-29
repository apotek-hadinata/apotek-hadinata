"use strict";

/**
 * Middleware pembatas laju permintaan (fixed-window in-memory per IP)
 * untuk mencegah brute-force autentikasi dan spam endpoint tanpa dependency tambahan.
 */
const createRateLimiter = ({
  windowMs = 60 * 1000,
  max = 300,
  message = "Terlalu banyak permintaan. Silakan coba lagi beberapa saat lagi.",
} = {}) => {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(key);
      }
    }
  }, Math.max(windowMs, 30 * 1000));
  if (typeof cleanup.unref === "function") {
    cleanup.unref();
  }

  return (req, res, next) => {
    const ip =
      req.ip ||
      req.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() ||
      req.socket?.remoteAddress ||
      "unknown";
    const now = Date.now();
    let entry = hits.get(ip);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(ip, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);

    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        status: "error",
        message,
        retry_after_seconds: retryAfterSec,
      });
    }

    return next();
  };
};

module.exports = { createRateLimiter };
