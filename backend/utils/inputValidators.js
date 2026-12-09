"use strict";

const PERSON_NAME_RE = /^[A-Za-z][A-Za-z\s.,'-]{1,79}$/;
const LICENSE_PLATE_RE = /^[A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{1,3}$/;
const SIPA_RE = /^\d{1,6}(?:\.\d{1,4})?\/SIPA(?:-[A-Z0-9]{1,10})?(?:\/[A-Z0-9.-]{1,12}){0,2}\/(?:19|20)\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
  return v.length <= 100 && EMAIL_RE.test(v);
};

const isValidAuthIdentifier = (val) => {
  const v = String(val || "").trim();
  if (!v) return false;
  return v.includes("@") ? isValidEmail(v) : isValidPhone(v);
};

module.exports = {
  isValidPersonName,
  isValidPhone,
  isValidLicensePlate,
  isValidSipa,
  isValidEmail,
  isValidAuthIdentifier,
};
