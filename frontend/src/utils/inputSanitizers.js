// Sanitasi input live agar karakter terlarang tidak bisa diketik ke field
export const sanitizePhone = (value = "") => {
  const raw = String(value);
  const hasPlus = raw.trimStart().startsWith("+");
  const stripped = raw.replace(/[^0-9\s-]/g, "");
  const digitsOnly = stripped.replace(/\D/g, "");
  const maxDigits = hasPlus || digitsOnly.startsWith("62") ? 14 : 13;

  let out = hasPlus ? "+" : "";
  let digits = 0;
  let lastWasSep = false;
  for (const ch of stripped) {
    if (/\d/.test(ch)) {
      if (digits >= maxDigits) break;
      out += ch;
      digits += 1;
      lastWasSep = false;
    } else if ((ch === " " || ch === "-") && digits > 0 && digits < maxDigits && !lastWasSep) {
      out += ch;
      lastWasSep = true;
    }
  }
  return out.slice(0, 17);
};

export const sanitizeEmail = (value = "") =>
  String(value).replace(/\s+/g, "").slice(0, 100);

export const sanitizeAuthIdentifier = (value = "") => {
  const raw = String(value);
  const trimmedStart = raw.trimStart();
  if (/^[+0-9]/.test(trimmedStart) && !/[A-Za-z@]/.test(trimmedStart)) {
    return sanitizePhone(trimmedStart);
  }
  return sanitizeEmail(raw);
};

export const sanitizeDigits = (value = "", maxLen = 6) =>
  String(value).replace(/\D/g, "").slice(0, maxLen);

export const sanitizePersonName = (value = "") =>
  String(value).replace(/[^A-Za-z\s.,'-]/g, "").slice(0, 80);

export const sanitizeLicensePlate = (value = "") => {
  const raw = String(value).toUpperCase().replace(/[^A-Z0-9\s]/g, "");
  const trailingSpace = /\s$/.test(raw);
  const compact = raw.replace(/\s+/g, "");
  if (!compact) return "";

  let i = 0;
  let prefix = "";
  while (i < compact.length && /[A-Z]/.test(compact[i])) {
    if (prefix.length < 2) prefix += compact[i];
    i += 1;
  }
  if (!prefix) return "";

  let digits = "";
  while (i < compact.length && /\d/.test(compact[i])) {
    if (digits.length < 4) digits += compact[i];
    i += 1;
  }

  let suffix = "";
  if (digits.length > 0) {
    while (i < compact.length && /[A-Z]/.test(compact[i])) {
      if (suffix.length < 3) suffix += compact[i];
      i += 1;
    }
  }

  if (!digits) return trailingSpace ? `${prefix} ` : prefix;
  if (!suffix) return trailingSpace ? `${prefix} ${digits} ` : `${prefix} ${digits}`;
  return `${prefix} ${digits} ${suffix}`;
};

export const sanitizeSipa = (value = "") =>
  String(value).toUpperCase().replace(/[^A-Z0-9/.-]/g, "").slice(0, 35);

export const sanitizeCode = (value = "") =>
  String(value).toUpperCase().replace(/[^A-Z0-9._-]/g, "").slice(0, 40);

export const sanitizeCategoryName = (value = "") =>
  String(value).replace(/[^A-Za-z0-9\s&/,().-]/g, "").slice(0, 50);

export const sanitizeAddressLabel = (value = "") =>
  String(value).replace(/[^A-Za-z0-9\s-]/g, "").slice(0, 30);

export const isValidPhone = (value = "") => {
  const compact = String(value || "").trim().replace(/[\s-]/g, "");
  return /^(?:\+62|62|0)\d{9,12}$/.test(compact);
};

export const isValidPersonName = (value = "") => {
  const v = String(value || "").trim();
  return v.length >= 2 && v.length <= 80 && /^[A-Za-z][A-Za-z\s.,'-]*$/.test(v);
};

export const isValidLicensePlate = (value = "") => {
  const v = String(value || "").trim().toUpperCase();
  return /^[A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{1,3}$/.test(v);
};

export const isValidEmail = (value = "") => {
  const v = String(value || "").trim();
  if (!v || v.length > 100 || v.includes("..")) return false;
  const parts = v.split("@");
  if (parts.length !== 2) return false;
  const [local, rawDomain] = parts;
  const domain = rawDomain.toLowerCase();
  return (
    /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?$/.test(local) &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(domain)
  );
};

export const STRONG_PASSWORD_MESSAGE =
  "Kata sandi minimal 8 karakter dan wajib memuat huruf besar, huruf kecil, serta angka.";

export const getPasswordRuleChecks = (value = "") => {
  const s = String(value || "");
  return [
    {
      key: "length",
      label: "Minimal 8 karakter",
      passed: s.length >= 8 && s.length <= 64,
    },
    {
      key: "case",
      label: "Gunakan minimal 1 huruf besar (A–Z) dan huruf kecil (a–z)",
      passed: /[A-Z]/.test(s) && /[a-z]/.test(s),
    },
    {
      key: "number",
      label: "Gunakan minimal 1 angka (0–9)",
      passed: /[0-9]/.test(s),
    },
  ];
};

export const isStrongPassword = (value = "") =>
  getPasswordRuleChecks(value).every((r) => r.passed);

export const isValidAuthIdentifier = (value = "") => {
  const v = String(value || "").trim();
  if (!v) return false;
  return v.includes("@") ? isValidEmail(v) : isValidPhone(v);
};

export const isValidSipa = (value = "") => {
  const v = String(value || "").trim().toUpperCase();
  return /^\d{1,6}(?:\.\d{1,4})?\/SIPA(?:-[A-Z0-9]{1,10})?(?:\/[A-Z0-9.-]{1,12}){0,2}\/(?:19|20)\d{2}$/.test(v);
};
