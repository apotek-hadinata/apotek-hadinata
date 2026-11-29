"use strict";

const QUARANTINE_DAYS = 30;

/**
 * Mengembalikan batas tanggal akhir karantina (hari ini + 30 hari pada pukul 00:00:00).
 * Kloter dengan expiry_date <= cutoff berada pada kategori Merah (ED) atau Oranye (karantina 1-30 hari)
 * dan tidak boleh tampil atau dijual di etalase online (AD-P05, AD-A06).
 */
const getQuarantineCutoffDate = (referenceDate = new Date()) => {
  const cutoff = new Date(referenceDate);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() + QUARANTINE_DAYS);
  return cutoff;
};

/**
 * Bernilai true hanya bila stok batch > 0 dan tanggal kedaluwarsa > (hari ini + 30 hari).
 */
const isBatchSafeForOnlineSale = (batch, referenceDate = new Date()) => {
  if (!batch || (batch.stock || 0) <= 0 || !batch.expiry_date) return false;
  const exp = new Date(batch.expiry_date);
  if (Number.isNaN(exp.getTime())) return false;
  exp.setHours(0, 0, 0, 0);
  const cutoff = getQuarantineCutoffDate(referenceDate);
  return exp > cutoff;
};

module.exports = {
  QUARANTINE_DAYS,
  getQuarantineCutoffDate,
  isBatchSafeForOnlineSale,
};
