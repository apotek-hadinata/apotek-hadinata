// Ekspor CSV yang kompatibel penuh dengan Microsoft Excel (Windows Indonesia & Internasional)
// Memakai directive "sep=;" tanpa BOM agar Excel langsung memecah kolom otomatis (A, B, C, ...)
const escapeCsvCell = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const str = String(value)
    .replace(/\r?\n/g, " ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/"/g, '""')
    .trim();
  // Cegah formula injection di Excel untuk teks yang diawali =, +, @
  const safe = /^[=+@]/.test(str) ? `'${str}` : str;
  return /[;"]/.test(safe) ? `"${safe}"` : safe;
};

export const buildExcelCsv = (headers, rows) => {
  const lines = [
    "sep=;",
    headers.map(escapeCsvCell).join(";"),
    ...rows.map((row) => row.map(escapeCsvCell).join(";")),
  ];
  return lines.join("\r\n") + "\r\n";
};

export const downloadExcelCsv = (filename, headers, rows) => {
  const csvContent = buildExcelCsv(headers, rows);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};
