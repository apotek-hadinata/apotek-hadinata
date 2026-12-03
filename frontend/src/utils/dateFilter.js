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
  { key: "all", label: "Semua" },
];

export const matchesDateFilter = (value, preset, customDate = "") => {
  if (preset === "all") return true;
  const key = toLocalDateKey(value);
  if (!key) return false;

  if (preset === "date") {
    return customDate ? key === customDate : true;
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
  return true;
};

export const formatDateFilterLabel = (preset, customDate = "") => {
  if (preset === "today") return "Hari ini";
  if (preset === "yesterday") return "Kemarin";
  if (preset === "last7") return "7 hari terakhir";
  if (preset === "date" && customDate) {
    const [y, m, d] = customDate.split("-").map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  return "Semua periode";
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
