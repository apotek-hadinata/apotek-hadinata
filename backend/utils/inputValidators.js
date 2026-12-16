"use strict";

const dns = require("dns");

const PERSON_NAME_RE = /^[A-Za-z][A-Za-z\s.,'-]{1,79}$/;
const LICENSE_PLATE_RE = /^[A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{1,3}$/;
const SIPA_RE = /^\d{1,6}(?:\.\d{1,4})?\/SIPA(?:-[A-Z0-9]{1,10})?(?:\/[A-Z0-9.-]{1,12}){0,2}\/(?:19|20)\d{2}$/;
const EMAIL_LOCAL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?$/;
const EMAIL_DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const STRONG_PASSWORD_MESSAGE =
  "Kata sandi min. 8 karakter dan wajib memuat huruf besar, huruf kecil, angka, serta simbol.";

const COMMON_EMAIL_TYPOS = {
  "gmai.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahoo.co": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "hotmial.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "icloud.co": "icloud.com",
};

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "guerrillamail.com",
  "sharklasers.com",
  "yopmail.com",
  "trashmail.com",
  "getnada.com",
  "dispostable.com",
  "fakeinbox.com",
  "mohmal.com",
  "throwawaymail.com",
  "maildrop.cc",
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "fake.com",
  "asdf.com",
  "invalid",
  "localhost",
]);

const RESERVED_EMAIL_TLDS = new Set(["test", "invalid", "example", "local", "localhost"]);

const MX_CACHE_TTL_MS = 10 * 60 * 1000;
const mxCache = new Map();

const isValidPersonName = (val) => {
  const v = String(val || "").trim().replace(/\s+/g, " ");
  return v.length >= 2 && v.length <= 80 && PERSON_NAME_RE.test(v);
};

const isValidPhone = (val) => {
  const raw = String(val || "").trim();
  if (!/^[+0-9][0-9\s-]*$/.test(raw)) return false;
  const compact = raw.replace(/[\s-]/g, "");
  return /^(?:\+62|62|0)\d{9,12}$/.test(compact);
};

const isValidLicensePlate = (val) => {
  const v = String(val || "").trim().toUpperCase().replace(/\s+/g, " ");
  return LICENSE_PLATE_RE.test(v);
};

const isValidSipa = (val) => {
  const v = String(val || "").trim().toUpperCase();
  return SIPA_RE.test(v);
};

const isValidEmail = (val) => {
  const v = String(val || "").trim();
  if (!v || v.length > 100 || v.includes("..")) return false;
  const parts = v.split("@");
  if (parts.length !== 2) return false;
  const [local, rawDomain] = parts;
  const domain = rawDomain.toLowerCase();
  return EMAIL_LOCAL_RE.test(local) && EMAIL_DOMAIN_RE.test(domain);
};

const isStrongPassword = (val) => {
  const s = String(val || "");
  return (
    s.length >= 8 &&
    s.length <= 64 &&
    /[A-Z]/.test(s) &&
    /[a-z]/.test(s) &&
    /[0-9]/.test(s) &&
    /[^A-Za-z0-9\s]/.test(s)
  );
};

const isValidAuthIdentifier = (val) => {
  const v = String(val || "").trim();
  if (!v) return false;
  return v.includes("@") ? isValidEmail(v) : isValidPhone(v);
};

const verifyEmailDeliverability = async (val, options = {}) => {
  const normalized = String(val || "").trim().toLowerCase();
  if (!isValidEmail(normalized)) {
    return { ok: false, message: "Format email tidak valid (contoh: nama@gmail.com)." };
  }

  const domain = normalized.split("@")[1];
  const tld = domain.split(".").pop();

  if (COMMON_EMAIL_TYPOS[domain]) {
    return {
      ok: false,
      message: `Domain email '${domain}' tidak valid. Apakah maksud Anda '${COMMON_EMAIL_TYPOS[domain]}'?`,
    };
  }

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain) || RESERVED_EMAIL_TLDS.has(tld)) {
    return {
      ok: false,
      message: "Gunakan alamat email asli yang aktif (email sementara atau domain contoh tidak diperbolehkan).",
    };
  }

  if (process.env.SKIP_EMAIL_MX_CHECK === "true" && !options.resolveMx) {
    return { ok: true, skipped: "env" };
  }

  const cached = !options.resolveMx ? mxCache.get(domain) : null;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const resolveMxFn = options.resolveMx || dns.promises.resolveMx;
  const timeoutMs = Number(options.timeoutMs || 3000);
  let timer = null;

  try {
    const records = await Promise.race([
      resolveMxFn(domain),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error("DNS MX lookup timeout");
          err.code = "ETIMEOUT";
          reject(err);
        }, timeoutMs);
      }),
    ]);

    const hasValidMx =
      Array.isArray(records) &&
      records.some((r) => r && typeof r.exchange === "string" && r.exchange.trim() !== "" && r.exchange !== ".");

    const result = hasValidMx
      ? { ok: true }
      : {
          ok: false,
          message: `Domain email '${domain}' tidak memiliki layanan surat elektronik aktif. Gunakan email asli yang valid.`,
        };

    if (!options.resolveMx) {
      mxCache.set(domain, { result, expiresAt: Date.now() + MX_CACHE_TTL_MS });
    }
    return result;
  } catch (err) {
    const code = String(err?.code || "").toUpperCase();
    if (["ENOTFOUND", "ENODATA", "NOTFOUND", "NODATA"].includes(code)) {
      const result = {
        ok: false,
        message: `Domain email '${domain}' tidak aktif atau tidak dapat menerima email. Gunakan alamat email asli.`,
      };
      if (!options.resolveMx) {
        mxCache.set(domain, { result, expiresAt: Date.now() + MX_CACHE_TTL_MS });
      }
      return result;
    }
    // Fail-open hanya jika DNS/jaringan server sedang gangguan sementara (timeout/EAI_AGAIN)
    return { ok: true, skipped: code || "dns_transient" };
  } finally {
    if (timer) clearTimeout(timer);
  }
};

module.exports = {
  isValidPersonName,
  isValidPhone,
  isValidLicensePlate,
  isValidSipa,
  isValidEmail,
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
  isValidAuthIdentifier,
  verifyEmailDeliverability,
};
