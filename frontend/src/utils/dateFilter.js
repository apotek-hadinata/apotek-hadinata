// Shared local-timezone daily filter helper for Admin views

export const toLocalDateKey = (value) => {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const getRelativeDateKey = (offsetDays = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return toLocalDateKey(d);
};

export const DATE_PRESETS = [
  { key: "today", label: "Hari ini" },
  { key: "yesterday", label: "Kemarin" },
  { key: "last7", label: "7 hari" },
  { key: "last30", label: "30 hari" },
  { key: "all", label: "Semua" },
];

export const parseCustomDateRange = (customDate = "") => {
  const raw = String(customDate || "").trim();
  if (!raw) return { start: "", end: "", isRange: false };
  if (raw.includes("..")) {
    const [startRaw = "", endRaw = ""] = raw.split("..");
    return { start: startRaw.trim(), end: endRaw.trim(), isRange: true };
  }
  return { start: raw, end: "", isRange: false };
};

export const buildCustomDateRange = (start = "", end = "") => {
  const s = String(start || "").trim();
  const e = String(end || "").trim();
  if (!s && !e) return "";
  if (s && e) return `${s}..${e}`;
  if (s) return s;
  return `..${e}`;
};

const formatShortIndoDate = (dateKey, includeYear = false) => {
  if (!dateKey) return "";
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (Number.isNaN(dt.getTime())) return dateKey;
  return dt.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    ...(includeYear ? { year: "numeric" } : {}),
  });
};

export const matchesDateFilter = (value, preset, customDate = "") => {
  if (preset === "all") return true;
  const key = toLocalDateKey(value);
  if (!key) return false;

  if (preset === "date") {
    const { start, end, isRange } = parseCustomDateRange(customDate);
    if (!start && !end) return true;
    if (start && end) {
      const [lo, hi] = start <= end ? [start, end] : [end, start];
      return key >= lo && key <= hi;
    }
    if (isRange) {
      if (start) return key >= start;
      if (end) return key <= end;
      return true;
    }
    return key === start;
  }
  if (preset === "today") {
    return key === getRelativeDateKey(0);
  }
  if (preset === "yesterday") {
    return key === getRelativeDateKey(-1);
  }
  if (preset === "last7") {
    const startKey = getRelativeDateKey(-6);
    const endKey = getRelativeDateKey(0);
    return key >= startKey && key <= endKey;
  }
  if (preset === "last30") {
    const startKey = getRelativeDateKey(-29);
    const endKey = getRelativeDateKey(0);
    return key >= startKey && key <= endKey;
  }
  return true;
};

export const formatDateFilterLabel = (preset, customDate = "") => {
  if (preset === "today") return "Hari ini";
  if (preset === "yesterday") return "Kemarin";
  if (preset === "last7") return "7 hari terakhir";
  if (preset === "last30") return "30 hari terakhir";
  if (preset === "date" && customDate) {
    const { start, end } = parseCustomDateRange(customDate);
    if (start && end) {
      const [lo, hi] = start <= end ? [start, end] : [end, start];
      const sameYear = lo.slice(0, 4) === hi.slice(0, 4);
      return `${formatShortIndoDate(lo, !sameYear)} – ${formatShortIndoDate(hi, true)}`;
    }
    if (start) return formatShortIndoDate(start, true);
    if (end) return `s.d. ${formatShortIndoDate(end, true)}`;
  }
  return "Semua periode";
};

export const getDateRangeKeys = (startKey, endKey, maxDays = 62) => {
  if (!startKey || !endKey) return [];
  const [lo, hi] = startKey <= endKey ? [startKey, endKey] : [endKey, startKey];
  const [sy, sm, sd] = lo.split("-").map(Number);
  const [ey, em, ed] = hi.split("-").map(Number);
  const startDt = new Date(sy, (sm || 1) - 1, sd || 1);
  const endDt = new Date(ey, (em || 1) - 1, ed || 1);
  if (Number.isNaN(startDt.getTime()) || Number.isNaN(endDt.getTime())) return [];

  const result = [];
  const cursor = new Date(startDt);
  while (cursor <= endDt && result.length < maxDays) {
    const key = toLocalDateKey(cursor);
    result.push({
      key,
      shortLabel: cursor.toLocaleDateString("id-ID", { day: "numeric", month: "short" }),
      weekday: cursor.toLocaleDateString("id-ID", { weekday: "short" }),
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
};

export const getLastNDaysKeys = (days = 7) => {
  const result = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = toLocalDateKey(d);
    const shortLabel = d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
    });
    const weekday = d.toLocaleDateString("id-ID", { weekday: "short" });
    result.push({ key, shortLabel, weekday });
  }
  return result;
};
