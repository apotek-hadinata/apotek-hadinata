import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { AdminDateFilterBar } from "../components/AdminDateFilterBar";
import { Pagination } from "../components/Pagination";
import { paginateList } from "../utils/paginate";
import { matchesDateFilter } from "../utils/dateFilter";
import { getPackagingUnit } from "../utils/packagingUnit";
import { sanitizeCode, sanitizeCategoryName } from "../utils/inputSanitizers";
import { downloadExcelCsv } from "../utils/exportCsv";
import { SelectDropdown } from "../components/SelectDropdown";
import {
  Plus,
  Edit,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  Boxes,
  Upload,
  Download,
  Printer,
} from "lucide-react";

export const AdminMedicines = ({ section = "medicines" }) => {
  const { confirm, showToast } = useDialog();
  const activeTab = section || "medicines"; // 'medicines' | 'batches' | 'categories' | 'stock_logs'
  const [batchScope, setBatchScope] = useState("fefo"); // 'fefo' | 'warning' | 'all'
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [stockLogs, setStockLogs] = useState([]);
  const [logDatePreset, setLogDatePreset] = useState("today");
  const [logCustomDate, setLogCustomDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [stockFilter, setStockFilter] = useState("all"); // 'all' | 'available' | 'low' | 'empty' | 'warning'
  const [sortBy, setSortBy] = useState("name_asc");
  const [batchSearch, setBatchSearch] = useState("");
  const [batchCategoryFilter, setBatchCategoryFilter] = useState("");
  const [batchUnitFilter, setBatchUnitFilter] = useState("");
  const [batchSort, setBatchSort] = useState("ed_asc"); // 'ed_asc' | 'ed_desc' | 'stock_desc' | 'stock_asc' | 'name_asc'
  const [logSearch, setLogSearch] = useState("");
  const [catSearch, setCatSearch] = useState("");
  const [logTypeFilter, setLogTypeFilter] = useState("all");
  const [medPage, setMedPage] = useState(1);
  const [catPage, setCatPage] = useState(1);
  const [batchPage, setBatchPage] = useState(1);
  const [stockLogPage, setStockLogPage] = useState(1);
  const [notification, setNotification] = useState({ type: "", message: "" });
  const [adjustModal, setAdjustModal] = useState({
    open: false,
    batch: null,
    stock: "",
    note: "",
    saving: false,
  });

  // Modals state
  const [isMedModalOpen, setIsMedModalOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState(null);
  const [medForm, setMedForm] = useState({
    category_id: "",
    name: "",
    price: "",
    SKU_code: "",
    status: "in stock",
    desc: "",
    image: "",
    is_non_prescription: true,
  });

  // Batch Modal state
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [selectedMedForBatch, setSelectedMedForBatch] = useState(null);
  const [batchForm, setBatchForm] = useState({
    batch_number: "",
    expiry_date: "",
    stock: ""
  });

  // Category Modal state
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [catForm, setCatForm] = useState({ name: "", desc: "" });

  const notify = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: "", message: "" }), 3500);
    if (type === "success") {
      try {
        localStorage.setItem("apotek:catalog-sync", String(Date.now()));
        window.dispatchEvent(new CustomEvent("apotek:catalog-updated"));
      } catch {
        // Abaikan jika storage tidak tersedia
      }
    }
  };

  const loadAll = async () => {
    try {
      setLoading(true);
      const [medRes, catRes, logRes] = await Promise.allSettled([
        api.getMedicines({ include_all: "true" }),
        api.getCategories(),
        api.getStockLogs(),
      ]);
      if (medRes.status === "fulfilled" && medRes.value?.data) setMedicines(medRes.value.data);
      if (catRes.status === "fulfilled" && catRes.value?.data) setCategories(catRes.value.data);
      if (logRes.status === "fulfilled" && Array.isArray(logRes.value?.data)) setStockLogs(logRes.value.data);
    } catch (err) {
      notify("error", err.message || "Gagal memuat data master");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Hanya 2 status: Peringatan (<= 30 hari, otomatis ditarik sistem) dan Aman (> 30 hari)
  const getExpiryStatus = (dateStr) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const exp = new Date(dateStr);
    exp.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays <= 30) {
      return { label: "Peringatan", cls: "expiry-urgent", days: diffDays, isWarning: true };
    }
    return { label: `${diffDays} hari lagi`, cls: "expiry-safe", days: diffDays, isWarning: false };
  };

  const isSellableBatch = (b) => Number(b?.stock || 0) > 0 && !getExpiryStatus(b.expiry_date).isWarning;
  const isWarningBatch = (b) => getExpiryStatus(b.expiry_date).isWarning;
  const getSellableStock = (m) =>
    (m.batches || []).reduce((s, b) => (isSellableBatch(b) ? s + Number(b.stock || 0) : s), 0);

  const handlePrintExpiredList = () => {
    const printableWarnings = allBatches.filter((b) => isWarningBatch(b));
    const rowsHtml = printableWarnings
      .map(
        (b, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${b.medicineName || `Obat ${b.medicine_id}`} (${b.SKU || "-"})</td>
        <td>${b.batch_number}</td>
        <td>${b.expiry_date}</td>
        <td>Peringatan (Otomatis ditarik, kedaluwarsa dalam 30 hari)</td>
        <td>${b.stock} ${b.unitLabel || "unit"}</td>
      </tr>`
      )
      .join("");
    const win = window.open("", "_blank", "width=820,height=640");
    if (!win) return;
    win.document.write(`<html><head><title>Daftar Peringatan Kedaluwarsa - Apotek Hadinata</title><style>body{font-family:Arial,sans-serif;padding:24px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;text-align:left}th{background:#f1f5f9}</style></head><body><h2>Daftar Peringatan Obat Kedaluwarsa (Otomatis Ditarik — Dalam 30 Hari)</h2><p>Apotek Hadinata Sampit • Dicetak: ${new Date().toLocaleString("id-ID")}</p><table><thead><tr><th>No</th><th>Produk &amp; Kode</th><th>Kode Stok</th><th>Tanggal Kedaluwarsa</th><th>Status</th><th>Sisa Stok Sistem</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="6">Tidak ada stok dalam status Peringatan.</td></tr>'}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  const openAdjustStockModal = (batch) => {
    setAdjustModal({
      open: true,
      batch,
      stock: String(batch.stock ?? 0),
      note: "",
      saving: false,
    });
  };

  const handleSaveStockAdjustment = async (e) => {
    e.preventDefault();
    const { batch, stock, note } = adjustModal;
    if (!batch) return;
    const parsedStock = parseInt(stock, 10);
    if (!Number.isInteger(parsedStock) || parsedStock < 0 || parsedStock > 100000) {
      showToast("Jumlah stok harus berupa angka bulat 0–100.000.", "error");
      return;
    }
    const cleanNote = note.trim();
    try {
      setAdjustModal((prev) => ({ ...prev, saving: true }));
      await api.updateMedicineBatch(batch.id, {
        stock: parsedStock,
        ...(cleanNote ? { reason: cleanNote } : {}),
      });
      notify(
        "success",
        `Stok ${batch.batch_number} diperbarui (${batch.stock} -> ${parsedStock} ${batch.unitLabel || "unit"}).`
      );
      setAdjustModal((prev) => ({ ...prev, open: false, batch: null, saving: false }));
      if (selectedMedForBatch && selectedMedForBatch.id === batch.medicine_id) {
        const updatedMed = await api.getMedicineById(selectedMedForBatch.id);
        if (updatedMed?.data) setSelectedMedForBatch(updatedMed.data);
      }
      await loadAll();
      window.dispatchEvent(new Event("apotek:admin-counts-refresh"));
    } catch (err) {
      showToast(err.message || "Gagal memperbarui jumlah stok", "error");
      setAdjustModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Filtered & sorted medicines (pakai stok siap jual agar sinkron 100% dengan etalase pelanggan)
  const filteredMedicines = medicines
    .filter((m) => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        m.name?.toLowerCase().includes(q) ||
        m.SKU_code?.toLowerCase().includes(q) ||
        m.Category?.name?.toLowerCase().includes(q);
      const matchesCat = categoryFilter ? String(m.category_id) === String(categoryFilter) : true;
      const pkgUnit = getPackagingUnit(m.name, m.Category?.name, m.desc).unitLabel;
      const matchesUnit = unitFilter ? pkgUnit === unitFilter : true;
      const sellableStock = getSellableStock(m);
      const hasWarning = (m.batches || []).some((b) => isWarningBatch(b));
      const matchesStock =
        stockFilter === "all"
          ? true
          : stockFilter === "available"
            ? sellableStock > 0
            : stockFilter === "low"
              ? sellableStock > 0 && sellableStock <= 10
              : stockFilter === "warning"
                ? hasWarning
                : sellableStock === 0;
      return matchesSearch && matchesCat && matchesUnit && matchesStock;
    })
    .sort((a, b) => {
      if (sortBy === "sold_desc") return Number(b.sold_count || 0) - Number(a.sold_count || 0);
      if (sortBy === "stock_desc") return getSellableStock(b) - getSellableStock(a);
      if (sortBy === "stock_asc") return getSellableStock(a) - getSellableStock(b);
      if (sortBy === "price_asc") return Number(a.price || 0) - Number(b.price || 0);
      if (sortBy === "price_desc") return Number(b.price || 0) - Number(a.price || 0);
      return (a.name || "").localeCompare(b.name || "");
    });

  const unitOrder = ["strip", "botol", "tube", "kaleng", "box", "pack", "unit"];
  const availableUnits = Array.from(
    new Set(medicines.map((m) => getPackagingUnit(m.name, m.Category?.name, m.desc).unitLabel))
  ).sort((a, b) => {
    const ia = unitOrder.indexOf(a);
    const ib = unitOrder.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const hasActiveMedFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(categoryFilter) ||
    Boolean(unitFilter) ||
    stockFilter !== "all" ||
    sortBy !== "name_asc";

  // --- MEDICINE CRUD ---
  const handleOpenAddMed = () => {
    setEditingMedicine(null);
    setMedForm({
      category_id: categories[0]?.id || "",
      name: "",
      price: "",
      SKU_code: `SKU-${Date.now().toString().slice(-6)}`,
      status: "in stock",
      desc: "",
      image: "",
      is_non_prescription: true,
    });
    setIsMedModalOpen(true);
  };

  const handleOpenEditMed = (med) => {
    setEditingMedicine(med);
    setMedForm({
      category_id: med.category_id,
      name: med.name,
      price: med.price,
      SKU_code: med.SKU_code,
      status: med.status,
      desc: med.desc || "",
      image: med.image || "",
      is_non_prescription: med.is_non_prescription !== false,
    });
    setIsMedModalOpen(true);
  };

  const handleImageFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingImage(true);
      const res = await api.uploadMedicineImage(file);
      if (res?.imageUrl) {
        setMedForm((prev) => ({ ...prev, image: res.imageUrl }));
        notify("success", "Foto produk obat berhasil diunggah.");
      }
    } catch (err) {
      showToast(err.message || "Gagal mengunggah foto obat", "error");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const filteredStockLogs = stockLogs.filter((l) => {
    if (!matchesDateFilter(l.createdAt, logDatePreset, logCustomDate)) return false;
    if (logTypeFilter !== "all" && l.activity_type !== logTypeFilter) return false;
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (l.Medicine?.name || "").toLowerCase().includes(q) ||
      (l.Medicine?.SKU_code || "").toLowerCase().includes(q) ||
      (l.MedicineBatch?.batch_number || "").toLowerCase().includes(q) ||
      (l.notes || "").toLowerCase().includes(q)
    );
  });

  const formatStockLogBatch = (log) => {
    if (log.MedicineBatch?.batch_number) {
      const edText = log.MedicineBatch.expiry_date
        ? `Kedaluwarsa ${new Date(log.MedicineBatch.expiry_date).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}`
        : "";
      return { code: log.MedicineBatch.batch_number, ed: edText };
    }
    const raw = String(log.notes || "");
    const codeMatch = raw.match(/\b(BCH-[A-Z0-9._-]+)\b/i);
    const edMatch = raw.match(/ED:\s*(\d{4}-\d{2}-\d{2})/i);
    const edText = edMatch
      ? `Kedaluwarsa ${new Date(edMatch[1]).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })}`
      : "";
    return { code: codeMatch ? codeMatch[1] : null, ed: edText };
  };

  const formatStockLogNote = (log) => {
    const raw = String(log.notes || "").trim();
    const codeMatch = raw.match(/\b(HDN-\d{6}-\d+)\b/i);
    const orderMatch = raw.match(/(?:Pesanan|Order|Nota)[^#0-9]*#?(\d+)/i);
    const notaLabel = codeMatch
      ? codeMatch[1].toUpperCase()
      : orderMatch
      ? `Pesanan ${orderMatch[1]}`
      : "";

    if (log.activity_type === "reservation" || /penahanan stok/i.test(raw)) {
      return notaLabel ? `Dipesan pelanggan (${notaLabel})` : "Dipesan pelanggan";
    }
    if (log.activity_type === "stock_out" || /pemotongan stok|penjualan/i.test(raw)) {
      return notaLabel ? `Terjual (${notaLabel})` : "Stok keluar (terjual)";
    }
    if (log.activity_type === "release_reservation" || /pengembalian|pembatalan|batal/i.test(raw)) {
      return notaLabel ? `Stok kembali (${notaLabel} batal)` : "Stok dikembalikan";
    }
    if (log.activity_type === "stock_in" || /penambahan kloter/i.test(raw)) {
      return "Tambah stok masuk baru";
    }
    if (/penarikan (?:fisik|otomatis)|kedaluwarsa|karantina/i.test(raw)) {
      return "Ditarik (dekat kedaluwarsa)";
    }
    if (log.activity_type === "adjustment") {
      const customReason = raw.split(/\s+[—-]\s+kloter/i)[0].trim();
      if (customReason && !/^penyesuaian stok kloter/i.test(customReason)) {
        return customReason;
      }
      return "Penyesuaian stok manual";
    }
    return raw || "-";
  };

  const handleExportStockLogsCsv = () => {
    if (filteredStockLogs.length === 0) {
      showToast("Belum ada catatan riwayat stok pada periode ini untuk diunduh.", "warning");
      return;
    }
    const typeLabels = {
      stock_in: "Stok Masuk",
      stock_out: "Terjual",
      reservation: "Dipesan",
      release_reservation: "Dikembalikan",
      adjustment: "Penyesuaian",
    };
    const headers = [
      "Waktu",
      "Kode Produk",
      "Nama Produk",
      "Kode Stok",
      "Kedaluwarsa",
      "Jenis",
      "Jumlah",
      "Stok Awal",
      "Stok Akhir",
      "Keterangan",
    ];
    const rows = filteredStockLogs.map((l) => {
      const batchMeta = formatStockLogBatch(l);
      return [
        l.createdAt
          ? new Date(l.createdAt).toLocaleString("id-ID", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
          : "-",
        l.Medicine?.SKU_code || "-",
        l.Medicine?.name || "-",
        batchMeta.code || "-",
        batchMeta.ed || "-",
        typeLabels[l.activity_type] || l.activity_type,
        Number(l.quantity || 0),
        Number(l.stock_before || 0),
        Number(l.stock_after || 0),
        formatStockLogNote(l),
      ];
    });
    downloadExcelCsv(
      `riwayat-stok-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  const handleSaveMedicine = async (e) => {
    e.preventDefault();
    const cleanDesc = String(medForm.desc || "").trim();
    if (cleanDesc.length < 20) {
      showToast("Deskripsi & aturan pakai minimal 20 karakter sesuai ketentuan PerBPOM 8/2020.", "error");
      return;
    }
    const imgVal = String(medForm.image || "").trim();
    if (imgVal && !imgVal.startsWith("/uploads/") && !imgVal.startsWith("/products/") && !/^https?:\/\//i.test(imgVal)) {
      showToast("URL foto produk harus diawali http://, https://, atau hasil unggah file.", "error");
      return;
    }
    try {
      const payload = {
        category_id: parseInt(medForm.category_id, 10),
        name: String(medForm.name || "").trim(),
        price: parseInt(medForm.price, 10),
        SKU_code: String(medForm.SKU_code || "").trim().toUpperCase(),
        status: editingMedicine ? medForm.status : "out of stock",
        desc: cleanDesc,
        image: imgVal,
        is_non_prescription: Boolean(medForm.is_non_prescription),
      };

      if (editingMedicine) {
        await api.updateMedicine(editingMedicine.id, payload);
        notify("success", `Data produk "${payload.name}" berhasil diperbarui!`);
      } else {
        await api.createMedicine(payload);
        notify("success", `Produk "${payload.name}" ditambahkan! Lanjutkan isi stok masuk di tombol Kelola Stok.`);
      }

      setIsMedModalOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err.message || "Gagal menyimpan produk", "error");
    }
  };

  const handleDeleteMedicine = async (med) => {
    const ok = await confirm({
      title: `Hapus Produk "${med.name}"?`,
      message: "Semua data stok produk ini ikut terhapus.",
      confirmText: "Ya, Hapus Produk",
      variant: "danger",
    });
    if (ok) {
      try {
        await api.deleteMedicine(med.id);
        notify("success", `Produk "${med.name}" berhasil dihapus dari sistem.`);
        await loadAll();
      } catch (err) {
        showToast(err.message || "Gagal menghapus produk", "error");
      }
    }
  };

  // --- BATCH (FEFO) CRUD ---
  const handleOpenBatchManager = (med) => {
    setSelectedMedForBatch(med);
    setBatchForm({
      batch_number: `BCH-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      expiry_date: "",
      stock: 20
    });
    setIsBatchModalOpen(true);
  };

  const getMinSafeExpiryDate = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 60);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const handleAddBatch = async (e) => {
    e.preventDefault();
    if (!batchForm.expiry_date || batchForm.expiry_date < getMinSafeExpiryDate()) {
      showToast("Tanggal kedaluwarsa stok baru minimal 60 hari dari hari ini.", "error");
      return;
    }
    try {
      await api.addMedicineBatch({
        medicine_id: selectedMedForBatch.id,
        batch_number: batchForm.batch_number,
        expiry_date: batchForm.expiry_date,
        stock: parseInt(batchForm.stock)
      });

      notify("success", `Stok ${batchForm.batch_number} berhasil ditambahkan!`);
      // Reload medicine detail to refresh batches
      const updatedMed = await api.getMedicineById(selectedMedForBatch.id);
      setSelectedMedForBatch(updatedMed.data);
      setBatchForm({
        batch_number: `BCH-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
        expiry_date: "",
        stock: 20
      });
      await loadAll();
      window.dispatchEvent(new Event("apotek:admin-counts-refresh"));
    } catch (err) {
      showToast(err.message || "Gagal menambahkan stok baru", "error");
    }
  };

  const handleDeleteBatch = async (batchId, medicineIdOverride) => {
    const ok = await confirm({
      title: "Hapus Data Stok?",
      message: "Data stok ini akan dihapus dari daftar produk.",
      confirmText: "Ya, Hapus",
      variant: "danger",
    });
    if (ok) {
      try {
        await api.deleteMedicineBatch(batchId);
        notify("success", "Data stok berhasil dihapus.");
        const targetMedId = medicineIdOverride || selectedMedForBatch?.id;
        if (selectedMedForBatch && targetMedId === selectedMedForBatch.id) {
          const updatedMed = await api.getMedicineById(selectedMedForBatch.id);
          if (updatedMed?.data) setSelectedMedForBatch(updatedMed.data);
        }
        await loadAll();
        window.dispatchEvent(new Event("apotek:admin-counts-refresh"));
      } catch (err) {
        showToast(err.message || "Gagal menghapus data stok", "error");
      }
    }
  };

  // --- CATEGORY CRUD ---
  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCatForm({ name: "", desc: "" });
    setIsCatModalOpen(true);
  };

  const handleOpenEditCategory = (cat) => {
    setEditingCategory(cat);
    setCatForm({ name: cat.name, desc: cat.desc || "" });
    setIsCatModalOpen(true);
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    const cleanName = String(catForm.name || "").trim().replace(/\s+/g, " ");
    const cleanDesc = String(catForm.desc || "").trim();
    if (cleanName.length < 3 || cleanName.length > 50) {
      showToast("Nama kategori harus 3–50 karakter.", "error");
      return;
    }
    const isDup = categories.some(
      (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase() && c.id !== editingCategory?.id
    );
    if (isDup) {
      showToast(`Kategori "${cleanName}" sudah ada.`, "error");
      return;
    }
    try {
      const payload = { name: cleanName, desc: cleanDesc };
      if (editingCategory) {
        await api.updateCategory(editingCategory.id, payload);
        notify("success", `Kategori "${cleanName}" berhasil diperbarui!`);
      } else {
        await api.createCategory(payload);
        notify("success", `Kategori baru "${cleanName}" berhasil dibuat!`);
      }
      setIsCatModalOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err.message || "Gagal menyimpan kategori", "error");
    }
  };

  const handleDeleteCategory = async (cat) => {
    const ok = await confirm({
      title: `Hapus Kategori "${cat.name}"?`,
      message: "Kategori ini akan dihapus dari katalog dan filter.",
      confirmText: "Ya, Hapus",
      variant: "danger",
    });
    if (ok) {
      try {
        await api.deleteCategory(cat.id);
        notify("success", `Kategori "${cat.name}" dihapus.`);
        await loadAll();
      } catch (err) {
        showToast(err.message || "Gagal menghapus kategori", "error");
      }
    }
  };

  // Aggregated unified batch list (hanya 2 kondisi: Aman >30 hari & Peringatan <=30 hari otomatis ditarik)
  const allBatches = [];
  medicines.forEach((med) => {
    const pkg = getPackagingUnit(med.name, med.Category?.name, med.desc);
    (med.batches || []).forEach((b) => {
      allBatches.push({
        ...b,
        medicineName: med.name,
        SKU: med.SKU_code,
        price: med.price,
        categoryId: med.category_id,
        categoryName: med.Category?.name || "Tanpa Kategori",
        unitLabel: pkg.unitLabel,
      });
    });
  });
  allBatches.sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date));

  const sellableBatches = allBatches.filter((b) => isSellableBatch(b));
  const warningBatches = allBatches.filter((b) => isWarningBatch(b));

  const scopedBatches =
    batchScope === "fefo"
      ? sellableBatches
      : batchScope === "warning"
        ? warningBatches
        : allBatches;

  const batchQuery = batchSearch.trim().toLowerCase();
  const filteredBatches = scopedBatches
    .filter((b) => {
      const matchesCat = batchCategoryFilter
        ? String(b.categoryId) === String(batchCategoryFilter)
        : true;
      if (!matchesCat) return false;
      if (batchUnitFilter && b.unitLabel !== batchUnitFilter) return false;
      if (!batchQuery) return true;
      return (
        (b.medicineName || "").toLowerCase().includes(batchQuery) ||
        (b.SKU || "").toLowerCase().includes(batchQuery) ||
        (b.batch_number || "").toLowerCase().includes(batchQuery) ||
        (b.categoryName || "").toLowerCase().includes(batchQuery)
      );
    })
    .sort((a, b) => {
      if (batchSort === "ed_desc") return new Date(b.expiry_date) - new Date(a.expiry_date);
      if (batchSort === "stock_desc") return Number(b.stock || 0) - Number(a.stock || 0);
      if (batchSort === "stock_asc") return Number(a.stock || 0) - Number(b.stock || 0);
      if (batchSort === "name_asc") return (a.medicineName || "").localeCompare(b.medicineName || "");
      return new Date(a.expiry_date) - new Date(b.expiry_date);
    });

  const hasActiveBatchFilters =
    Boolean(batchSearch.trim()) ||
    Boolean(batchCategoryFilter) ||
    Boolean(batchUnitFilter) ||
    batchSort !== "ed_asc";

  const filteredCategories = categories.filter((c) => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(c.id).includes(q) ||
      (c.name || "").toLowerCase().includes(q) ||
      (c.desc || "").toLowerCase().includes(q)
    );
  });

  const paginatedMedicines = paginateList(filteredMedicines, medPage, 15);
  const paginatedCategories = paginateList(filteredCategories, catPage, 15);
  const paginatedBatches = paginateList(filteredBatches, batchPage, 15);
  const paginatedStockLogs = paginateList(filteredStockLogs, stockLogPage, 15);

  return (
    <div className="animate-fade-in">
      {notification.message && (
        <div className={`alert alert-${notification.type === "error" ? "error" : "success"} animate-fade-in`} style={{ marginBottom: "16px" }}>
          {notification.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* TAB 1: MEDICINES TABLE */}
      {activeTab === "medicines" && (
        <div>
          {/* Filter Bar + Tambah Produk */}
          <div className="admin-med-toolbar admin-batch-toolbar">
            <div className="admin-med-search-row">
              <input
                type="text"
                className="form-input admin-med-search"
                placeholder="Cari produk atau kategori..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setMedPage(1);
                }}
              />
              <button type="button" className="btn btn-primary btn-sm admin-med-add-btn" style={{ height: "38px", padding: "0 14px" }} onClick={handleOpenAddMed}>
                <Plus size={15} strokeWidth={1.7} /> <span>Tambah</span><span className="admin-btn-label-desktop"> Produk</span>
              </button>
            </div>
            <div className="admin-med-selects-grid">
              <SelectDropdown
                className="form-select admin-med-select"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setMedPage(1);
                }}
              >
                <option value="">Semua Kategori</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </SelectDropdown>
              <SelectDropdown
                className="form-select admin-med-select"
                value={unitFilter}
                onChange={(e) => {
                  setUnitFilter(e.target.value);
                  setMedPage(1);
                }}
              >
                <option value="">Semua Kemasan</option>
                {availableUnits.map((u) => (
                  <option key={u} value={u}>{u.charAt(0).toUpperCase() + u.slice(1)}</option>
                ))}
              </SelectDropdown>
              <SelectDropdown
                className="form-select admin-med-select"
                value={stockFilter}
                onChange={(e) => {
                  setStockFilter(e.target.value);
                  setMedPage(1);
                }}
              >
                <option value="all">Semua Stok</option>
                <option value="available">Tersedia</option>
                <option value="low">Menipis (maks. 10)</option>
                <option value="empty">Habis (0)</option>
                <option value="warning">Segera Kedaluwarsa</option>
              </SelectDropdown>
              <SelectDropdown
                className="form-select admin-med-select"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setMedPage(1);
                }}
              >
                <option value="name_asc">Urut: Nama A–Z</option>
                <option value="sold_desc">Urut: Terlaris</option>
                <option value="stock_desc">Urut: Stok Terbanyak</option>
                <option value="stock_asc">Urut: Stok Tersedikit</option>
                <option value="price_asc">Urut: Termurah</option>
                <option value="price_desc">Urut: Termahal</option>
              </SelectDropdown>
              {hasActiveMedFilters && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm admin-med-reset-btn"
                  style={{ height: "38px" }}
                  onClick={() => {
                    setSearchQuery("");
                    setCategoryFilter("");
                    setUnitFilter("");
                    setStockFilter("all");
                    setSortBy("name_asc");
                    setMedPage(1);
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="table-container admin-orders-container">
            <table className="data-table admin-desktop-only-table">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>Kategori</th>
                  <th style={{ textAlign: "right" }}>Harga</th>
                  <th>Stok</th>
                  <th style={{ textAlign: "right", width: "90px" }}>Terjual</th>
                  <th style={{ textAlign: "right", width: "210px" }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                      {loading ? "Memuat daftar produk..." : "Belum ada produk yang cocok dengan filter ini."}
                    </td>
                  </tr>
                ) : (
                  paginatedMedicines.items.map((med) => {
                    const sortedBatches = [...(med.batches || [])].sort(
                      (a, b) => new Date(a.expiry_date) - new Date(b.expiry_date)
                    );
                    const medSellableBatches = sortedBatches.filter((b) => isSellableBatch(b));
                    const medWarningBatches = sortedBatches.filter((b) => isWarningBatch(b));
                    const sellableStock = medSellableBatches.reduce((s, b) => s + Number(b.stock || 0), 0);
                    const nearestSellable = medSellableBatches[0] || null;
                    const unitLabel = getPackagingUnit(med.name, med.Category?.name, med.desc).unitLabel;
                    const isActiveMed = med.status === "in stock";

                    return (
                      <tr key={med.id}>
                        <td data-label="Produk" className="admin-card-primary-cell">
                          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                            {med.image && (
                              <img
                                src={med.image}
                                alt={med.name}
                                style={{
                                  width: "36px",
                                  height: "36px",
                                  borderRadius: "8px",
                                  objectFit: "cover",
                                  border: "1px solid rgba(15, 23, 42, 0.08)",
                                  flexShrink: 0,
                                }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: "#111827", lineHeight: 1.35 }}>
                                {med.name}
                              </div>
                              <div className="admin-med-sub">
                                <span className="admin-med-sku">{med.SKU_code}</span>
                                {!isActiveMed && sellableStock > 0 && (
                                  <>
                                    <span style={{ color: "#d1d5db" }}>·</span>
                                    <span style={{ color: "#b91c1c", fontWeight: 500 }}>Nonaktif</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td data-label="Kategori" style={{ color: "#4b5563", fontSize: "0.84rem", whiteSpace: "nowrap" }}>
                          {med.Category?.name || "-"}
                        </td>
                        <td data-label="Harga" className="admin-card-price-cell" style={{ textAlign: "right", fontWeight: 600, color: "#111827", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          Rp {Number(med.price).toLocaleString("id-ID")}
                        </td>
                        <td data-label="Stok" style={{ whiteSpace: "nowrap" }}>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", fontVariantNumeric: "tabular-nums" }}>
                              <strong style={{ color: sellableStock > 0 ? "#111827" : "#b91c1c" }}>
                                {sellableStock} {unitLabel}
                              </strong>
                              {medWarningBatches.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenBatchManager(med)}
                                  title="Ada stok kedaluwarsa dalam 30 hari. Klik untuk kelola."
                                  style={{
                                    border: "1px solid #fecaca",
                                    background: "#fef2f2",
                                    color: "#b91c1c",
                                    fontSize: "0.68rem",
                                    fontWeight: 600,
                                    padding: "1px 7px",
                                    borderRadius: "999px",
                                    cursor: "pointer",
                                  }}
                                >
                                  Segera Kedaluwarsa
                                </button>
                              )}
                            </div>
                            <div style={{ marginTop: "2px", fontSize: "0.74rem", color: nearestSellable ? "#6b7280" : "#b91c1c", fontVariantNumeric: "tabular-nums" }}>
                              {nearestSellable
                                ? `Kedaluwarsa ${new Date(nearestSellable.expiry_date).toLocaleDateString("id-ID", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                })}`
                                : "Stok habis"}
                            </div>
                          </div>
                        </td>
                        <td
                          data-label="Terjual"
                          style={{
                            textAlign: "right",
                            whiteSpace: "nowrap",
                            fontVariantNumeric: "tabular-nums",
                            fontWeight: Number(med.sold_count) > 0 ? 600 : 400,
                            color: Number(med.sold_count) > 0 ? "#0f766e" : "#9ca3af",
                          }}
                        >
                          {Number(med.sold_count || 0).toLocaleString("id-ID")}
                        </td>
                        <td data-label="Aksi" className="admin-card-actions-cell" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              style={{ height: "32px" }}
                              onClick={() => handleOpenBatchManager(med)}
                              title="Kelola stok & kedaluwarsa"
                            >
                              <Boxes size={14} /> Kelola Stok
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              style={{ height: "32px", width: "32px", padding: 0 }}
                              onClick={() => handleOpenEditMed(med)}
                              title="Edit Produk"
                              aria-label="Edit Produk"
                            >
                              <Edit size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              style={{ height: "32px", width: "32px", padding: 0 }}
                              onClick={() => handleDeleteMedicine(med)}
                              title="Hapus Produk"
                              aria-label="Hapus Produk"
                            >
                              <Trash2 size={14} color="#dc2626" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Compact Mobile Product Cards */}
            <div className="amb-list">
              {filteredMedicines.length === 0 ? (
                <div className="amo-empty">
                  {loading ? "Memuat daftar produk..." : "Belum ada produk yang cocok dengan filter ini."}
                </div>
              ) : (
                paginatedMedicines.items.map((med) => {
                  const sortedBatches = [...(med.batches || [])].sort(
                    (a, b) => new Date(a.expiry_date) - new Date(b.expiry_date)
                  );
                  const medSellableBatches = sortedBatches.filter((b) => isSellableBatch(b));
                  const medWarningBatches = sortedBatches.filter((b) => isWarningBatch(b));
                  const sellableStock = medSellableBatches.reduce((s, b) => s + Number(b.stock || 0), 0);
                  const nearestSellable = medSellableBatches[0] || null;
                  const unitLabel = getPackagingUnit(med.name, med.Category?.name, med.desc).unitLabel;
                  const isActiveMed = med.status === "in stock";
                  const soldCount = Number(med.sold_count || 0);

                  return (
                    <article key={med.id} className="amb-card">
                      <div className="amp-head">
                        {med.image && (
                          <img src={med.image} alt={med.name} className="amp-thumb" />
                        )}
                        <div className="amb-title-wrap">
                          <div className="amb-title">{med.name}</div>
                          <div className="amb-sub">
                            <span>{med.Category?.name || "-"}</span>
                            <span className="amb-dot">·</span>
                            <span className="amb-mono">{med.SKU_code}</span>
                            {soldCount > 0 && (
                              <>
                                <span className="amb-dot">·</span>
                                <span style={{ color: "#0f766e", fontWeight: 600 }}>Terjual {soldCount}</span>
                              </>
                            )}
                            {!isActiveMed && sellableStock > 0 && (
                              <>
                                <span className="amb-dot">·</span>
                                <span style={{ color: "#b91c1c", fontWeight: 600 }}>Nonaktif</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="amb-strip">
                        <span className="amb-stock" style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <strong style={{ color: sellableStock > 0 ? "#0f172a" : "#b91c1c" }}>
                            {sellableStock} {unitLabel}
                          </strong>
                          {medWarningBatches.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleOpenBatchManager(med)}
                              className="amp-warn-pill"
                            >
                              Segera ED
                            </button>
                          )}
                        </span>
                        <span className="amb-exp" style={{ color: nearestSellable ? "#475569" : "#b91c1c" }}>
                          {nearestSellable
                            ? `ED ${new Date(nearestSellable.expiry_date).toLocaleDateString("id-ID", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}`
                            : "Stok habis"}
                        </span>
                      </div>

                      <div className="amp-foot">
                        <strong className="amo-total">
                          Rp {Number(med.price).toLocaleString("id-ID")}
                        </strong>
                        <div className="amo-actions">
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary amp-btn"
                            onClick={() => handleOpenBatchManager(med)}
                          >
                            <Boxes size={13} /> Stok
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary admin-cat-icon-btn"
                            onClick={() => handleOpenEditMed(med)}
                            title="Edit Produk"
                            aria-label={`Edit ${med.name}`}
                          >
                            <Edit size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary admin-cat-icon-btn"
                            onClick={() => handleDeleteMedicine(med)}
                            title="Hapus Produk"
                            aria-label={`Hapus ${med.name}`}
                          >
                            <Trash2 size={13} color="#dc2626" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <Pagination
              page={paginatedMedicines.page}
              totalItems={paginatedMedicines.totalItems}
              pageSize={15}
              onPageChange={setMedPage}
              itemLabel="obat"
            />
          </div>
        </div>
      )}

      {/* TAB 2: CATEGORIES MANAGEMENT */}
      {activeTab === "categories" && (
        <div>
          <div className="admin-med-toolbar">
            <div className="admin-med-search-row">
              <input
                type="text"
                className="form-input admin-med-search"
                placeholder="Cari kategori..."
                value={catSearch}
                onChange={(e) => {
                  setCatSearch(e.target.value);
                  setCatPage(1);
                }}
              />
              {catSearch.trim() && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ height: "38px" }}
                  onClick={() => {
                    setCatSearch("");
                    setCatPage(1);
                  }}
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm admin-med-add-btn"
                style={{ height: "38px", padding: "0 14px" }}
                onClick={handleOpenAddCategory}
              >
                <Plus size={15} strokeWidth={1.7} /> <span>Tambah</span><span className="admin-btn-label-desktop"> Kategori</span>
              </button>
            </div>
          </div>
          <div className="table-container">
            <table className="data-table admin-mobile-cards admin-cat-table">
              <thead>
                <tr>
                  <th>Nama Kategori</th>
                  <th>Deskripsi</th>
                  <th style={{ textAlign: "right" }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredCategories.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                      {catSearch.trim()
                        ? "Tidak ada kategori yang cocok dengan pencarian."
                        : "Belum ada kategori produk."}
                    </td>
                  </tr>
                ) : (
                  paginatedCategories.items.map((cat) => (
                    <tr key={cat.id}>
                      <td data-label="Nama Kategori" className="admin-card-primary-cell admin-cat-name-col">
                        <strong>{cat.name}</strong>
                      </td>
                      <td data-label="Deskripsi" className="admin-card-detail-cell admin-cat-desc-col" style={{ color: "var(--color-text-muted)" }}>
                        {cat.desc || "-"}
                      </td>
                      <td data-label="Aksi" className="admin-card-actions-cell admin-cat-actions-col" style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: "6px" }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary admin-cat-icon-btn"
                            onClick={() => handleOpenEditCategory(cat)}
                            aria-label={`Edit kategori ${cat.name}`}
                            title="Edit Kategori"
                          >
                            <Edit size={14} /> <span className="admin-btn-label-desktop">Edit</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary admin-cat-icon-btn"
                            onClick={() => handleDeleteCategory(cat)}
                            aria-label={`Hapus kategori ${cat.name}`}
                            title="Hapus Kategori"
                          >
                            <Trash2 size={14} color="#ef4444" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <Pagination
              page={paginatedCategories.page}
              totalItems={paginatedCategories.totalItems}
              pageSize={15}
              onPageChange={setCatPage}
              itemLabel="kategori"
            />
          </div>
        </div>
      )}

      {/* TAB 2: STOK & KEDALUWARSA */}
      {activeTab === "batches" && (() => {
        const showActionCol =
          batchScope === "warning" ||
          paginatedBatches.items.some((b) => getExpiryStatus(b.expiry_date).isWarning);
        const colSpanCount = showActionCol ? 6 : 5;
        return (
          <div>
            {/* Baris 1 (Desktop): Tab Kondisi + Cetak Peringatan */}
            <div className="admin-batch-top-row admin-batch-desktop-top">
              <div className="admin-filter-pills has-mobile-select" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {[
                  { key: "fefo", label: "Stok Layak Jual", count: sellableBatches.length, isAlert: false },
                  { key: "warning", label: "Peringatan", count: warningBatches.length, isAlert: warningBatches.length > 0 },
                  { key: "all", label: "Semua Stok", count: allBatches.length, isAlert: false },
                ].map((pill) => {
                  const active = batchScope === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      className={`admin-filter-pill ${active ? "is-active" : ""}`}
                      onClick={() => {
                        setBatchScope(pill.key);
                        setBatchPage(1);
                      }}
                    >
                      <span>{pill.label}</span>
                      <span
                        className="admin-filter-pill-count"
                        style={
                          pill.isAlert && !active
                            ? { background: "#fee2e2", color: "#b91c1c", fontWeight: 700 }
                            : undefined
                        }
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {warningBatches.length > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={handlePrintExpiredList}>
                  <Printer size={14} strokeWidth={1.7} /> Cetak Daftar Peringatan ({warningBatches.length})
                </button>
              )}
            </div>

            {/* Baris 2: Pencarian + Tombol Cetak Mobile + Filter Dropdown */}
            <div className="admin-med-toolbar admin-batch-toolbar">
              <div className="admin-med-search-row">
                <input
                  type="text"
                  className="form-input admin-med-search"
                  placeholder="Cari produk atau kode stok..."
                  value={batchSearch}
                  onChange={(e) => {
                    setBatchSearch(e.target.value);
                    setBatchPage(1);
                  }}
                />
                {warningBatches.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm admin-batch-mobile-print"
                    onClick={handlePrintExpiredList}
                    title={`Cetak Daftar Peringatan (${warningBatches.length})`}
                    aria-label={`Cetak Daftar Peringatan (${warningBatches.length})`}
                  >
                    <Printer size={14} strokeWidth={1.7} />
                    <span>{warningBatches.length}</span>
                  </button>
                )}
              </div>
              <div className="admin-med-selects-grid">
                <SelectDropdown
                  className="form-select admin-med-select admin-mobile-filter-select"
                  value={batchScope}
                  onChange={(e) => {
                    setBatchScope(e.target.value);
                    setBatchPage(1);
                  }}
                  aria-label="Filter kondisi stok"
                >
                  <option value="fefo">Layak Jual ({sellableBatches.length})</option>
                  <option value="warning">Peringatan ({warningBatches.length})</option>
                  <option value="all">Semua Stok ({allBatches.length})</option>
                </SelectDropdown>
                <SelectDropdown
                  className="form-select admin-med-select"
                  value={batchCategoryFilter}
                  onChange={(e) => {
                    setBatchCategoryFilter(e.target.value);
                    setBatchPage(1);
                  }}
                >
                  <option value="">Semua Kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </SelectDropdown>
                <SelectDropdown
                  className="form-select admin-med-select"
                  value={batchUnitFilter}
                  onChange={(e) => {
                    setBatchUnitFilter(e.target.value);
                    setBatchPage(1);
                  }}
                >
                  <option value="">Semua Kemasan</option>
                  {availableUnits.map((u) => (
                    <option key={u} value={u}>{u.charAt(0).toUpperCase() + u.slice(1)}</option>
                  ))}
                </SelectDropdown>
                <SelectDropdown
                  className="form-select admin-med-select"
                  value={batchSort}
                  onChange={(e) => {
                    setBatchSort(e.target.value);
                    setBatchPage(1);
                  }}
                >
                  <option value="ed_asc">Expired Terdekat</option>
                  <option value="ed_desc">Expired Terlama</option>
                  <option value="stock_desc">Stok Terbanyak</option>
                  <option value="stock_asc">Stok Tersedikit</option>
                  <option value="name_asc">Nama A–Z</option>
                </SelectDropdown>
                {hasActiveBatchFilters && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm admin-med-reset-btn"
                    onClick={() => {
                      setBatchSearch("");
                      setBatchCategoryFilter("");
                      setBatchUnitFilter("");
                      setBatchSort("ed_asc");
                      setBatchPage(1);
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {batchScope === "warning" && warningBatches.length > 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "10px 14px",
                  marginBottom: "14px",
                  borderRadius: "10px",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#991b1b",
                  fontSize: "0.82rem",
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                <span>
                  Stok kedaluwarsa dalam 30 hari otomatis ditarik dari etalase. Tarik produk dari rak, lalu klik <strong>Hapus Stok</strong>.
                </span>
              </div>
            )}

            <div className="table-container admin-orders-container">
              <table className="data-table admin-desktop-only-table">
                <thead>
                  <tr>
                    <th>Produk</th>
                    <th>Kode Stok</th>
                    <th>Kedaluwarsa</th>
                    <th style={{ textAlign: "right" }}>Stok</th>
                    <th>Status</th>
                    {showActionCol && <th style={{ textAlign: "right" }}>Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.length === 0 ? (
                    <tr>
                      <td colSpan={colSpanCount} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                        {batchScope === "warning"
                          ? "Tidak ada stok dalam status Peringatan."
                          : "Tidak ada stok yang cocok dengan filter ini."}
                      </td>
                    </tr>
                  ) : (
                    paginatedBatches.items.map((b) => {
                      const st = getExpiryStatus(b.expiry_date);
                      const hasStock = Number(b.stock || 0) > 0;
                      const daysSubtitle =
                        st.days <= 0
                          ? `Lewat ${Math.abs(st.days)} hari`
                          : `Sisa ${st.days} hari`;
                      return (
                        <tr key={b.id}>
                          <td data-label="Produk" className="admin-card-primary-cell">
                            <div style={{ fontWeight: 600, color: "#0f172a", lineHeight: 1.35 }}>
                              {b.medicineName}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "2px", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span>{b.categoryName}</span>
                              <span className="admin-inline-dot" style={{ color: "#cbd5e1" }}>·</span>
                              <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", whiteSpace: "nowrap" }}>Kode: {b.SKU}</span>
                            </div>
                          </td>
                          <td data-label="Kode Stok" style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem", color: "#334155", whiteSpace: "nowrap" }}>
                            {b.batch_number}
                          </td>
                          <td data-label="Kedaluwarsa" style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            <div>
                              <div style={{ fontWeight: 600, color: st.isWarning ? "#b91c1c" : "#0f172a" }}>
                                {new Date(b.expiry_date).toLocaleDateString("id-ID", {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })}
                              </div>
                              <div style={{ fontSize: "0.74rem", color: st.isWarning ? "#b91c1c" : "#64748b", marginTop: "2px" }}>
                                {daysSubtitle}
                              </div>
                            </div>
                          </td>
                          <td data-label="Stok" style={{ textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                            <div>
                              <strong style={{ color: hasStock ? "#0f172a" : "#94a3b8" }}>{b.stock} {b.unitLabel}</strong>
                              {Number(b.reserved_stock || 0) > 0 && (
                                <div style={{ fontSize: "0.7rem", color: "#64748b" }}>
                                  {b.reserved_stock} tertahan
                                </div>
                              )}
                            </div>
                          </td>
                          <td data-label="Status" style={{ whiteSpace: "nowrap" }}>
                            <span className={`expiry-tag ${st.cls}`}>
                              {st.isWarning ? "Peringatan" : "Aman"}
                            </span>
                          </td>
                          {showActionCol && (
                            <td data-label="Aksi" className="admin-card-actions-cell" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              {st.isWarning ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-secondary"
                                  onClick={() => handleDeleteBatch(b.id, b.medicine_id)}
                                  title="Hapus data stok setelah fisik obat ditarik dari rak"
                                >
                                  <Trash2 size={13} color="#ef4444" /> Hapus Stok
                                </button>
                              ) : (
                                <span style={{ fontSize: "0.78rem", color: "#cbd5e1" }}>—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              {/* Compact Mobile Stock Cards */}
              <div className="amb-list">
                {filteredBatches.length === 0 ? (
                  <div className="amo-empty">
                    {batchScope === "warning"
                      ? "Tidak ada stok dalam status Peringatan."
                      : "Tidak ada stok yang cocok dengan filter ini."}
                  </div>
                ) : (
                  paginatedBatches.items.map((b) => {
                    const st = getExpiryStatus(b.expiry_date);
                    const hasStock = Number(b.stock || 0) > 0;
                    const daysSubtitle =
                      st.days <= 0
                        ? `Lewat ${Math.abs(st.days)} hr`
                        : `Sisa ${st.days} hr`;
                    const expiryShort = new Date(b.expiry_date).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    });

                    return (
                      <article key={b.id} className="amb-card">
                        <div className="amb-top">
                          <div className="amb-title-wrap">
                            <div className="amb-title">{b.medicineName}</div>
                            <div className="amb-sub">
                              <span>{b.categoryName}</span>
                              <span className="amb-dot">·</span>
                              <span className="amb-mono">{b.batch_number}</span>
                            </div>
                          </div>
                          <span className={`expiry-tag ${st.cls} amb-status`}>
                            {st.isWarning ? "Peringatan" : "Aman"}
                          </span>
                        </div>

                        <div className="amb-strip">
                          <span className="amb-stock" style={{ color: hasStock ? "#0f172a" : "#94a3b8" }}>
                            <strong>{b.stock} {b.unitLabel}</strong>
                            {Number(b.reserved_stock || 0) > 0 && (
                              <span className="amb-reserved"> ({b.reserved_stock} tertahan)</span>
                            )}
                          </span>
                          <span className="amb-exp" style={{ color: st.isWarning ? "#b91c1c" : "#475569" }}>
                            <strong>{expiryShort}</strong> · {daysSubtitle}
                          </span>
                        </div>

                        {st.isWarning && (
                          <div className="amb-actions">
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              onClick={() => handleDeleteBatch(b.id, b.medicine_id)}
                            >
                              <Trash2 size={13} color="#ef4444" /> Hapus Stok
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>

              <Pagination
                page={paginatedBatches.page}
                totalItems={paginatedBatches.totalItems}
                pageSize={15}
                onPageChange={setBatchPage}
                itemLabel="stok"
              />
            </div>
          </div>
        );
      })()}

      {/* TAB 4: FEFO STOCK MUTATION AUDIT LOGS */}
      {activeTab === "stock_logs" && (
        <div>
          <div className="admin-toolbar" style={{ flexWrap: "wrap", gap: "10px" }}>
            <AdminDateFilterBar
              preset={logDatePreset}
              customDate={logCustomDate}
              onPresetChange={(p) => {
                setLogDatePreset(p);
                setStockLogPage(1);
                if (p !== "date") setLogCustomDate("");
              }}
              onDateChange={(val) => {
                setLogDatePreset("date");
                setLogCustomDate(val);
                setStockLogPage(1);
              }}
            />
            <div className="admin-log-filters">
              <div className="admin-log-action-row">
                <SelectDropdown
                  className="form-select admin-log-select"
                  value={logTypeFilter}
                  onChange={(e) => {
                    setLogTypeFilter(e.target.value);
                    setStockLogPage(1);
                  }}
                >
                  <option value="all">Semua Jenis</option>
                  <option value="stock_in">Stok Masuk</option>
                  <option value="reservation">Dipesan</option>
                  <option value="stock_out">Terjual</option>
                  <option value="release_reservation">Dikembalikan</option>
                  <option value="adjustment">Penyesuaian</option>
                </SelectDropdown>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm admin-log-export-btn"
                  style={{ height: "36px" }}
                  onClick={handleExportStockLogsCsv}
                >
                  <Download size={14} strokeWidth={1.6} /> CSV ({filteredStockLogs.length})
                </button>
              </div>
              <input
                type="text"
                className="form-input admin-log-search"
                placeholder="Cari produk atau kode stok..."
                value={logSearch}
                onChange={(e) => {
                  setLogSearch(e.target.value);
                  setStockLogPage(1);
                }}
              />
            </div>
          </div>

          <div className="table-container admin-orders-container">
            <table className="data-table admin-desktop-only-table">
              <thead>
                <tr>
                  <th style={{ width: "120px" }}>Waktu</th>
                  <th>Produk</th>
                  <th style={{ width: "175px" }}>Kode Stok</th>
                  <th style={{ width: "125px" }}>Jenis</th>
                  <th style={{ textAlign: "right", width: "130px" }}>Perubahan</th>
                  <th>Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {filteredStockLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                      Tidak ada riwayat stok pada periode ini.
                    </td>
                  </tr>
                ) : (
                  paginatedStockLogs.items.map((log) => {
                    const typeMap = {
                      stock_in: { label: "Stok Masuk", cls: "badge-user" },
                      stock_out: { label: "Terjual", cls: "badge-danger" },
                      adjustment: { label: "Penyesuaian", cls: "badge-admin" },
                      release_reservation: { label: "Dikembalikan", cls: "badge-kurir" },
                      reservation: { label: "Dipesan", cls: "badge-admin" },
                    };
                    const badgeInfo = typeMap[log.activity_type] || { label: log.activity_type, cls: "" };
                    const batchMeta = formatStockLogBatch(log);
                    const isDecrease =
                      log.activity_type === "stock_out" ||
                      log.activity_type === "reservation" ||
                      Number(log.stock_after) < Number(log.stock_before);
                    const deltaLabel = `${isDecrease ? "Berkurang" : "Bertambah"} ${log.quantity}`;

                    return (
                      <tr key={log.id}>
                        <td data-label="Waktu" style={{ whiteSpace: "nowrap", fontSize: "0.78rem", color: "#6b7280", fontVariantNumeric: "tabular-nums" }}>
                          {log.createdAt
                            ? new Date(log.createdAt).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                            : "-"}
                        </td>
                        <td data-label="Produk" className="admin-card-primary-cell">
                          <div style={{ fontWeight: 600, color: "#111827", lineHeight: 1.35 }}>
                            {log.Medicine?.name || `Obat ${log.medicine_id}`}
                          </div>
                          {log.Medicine?.SKU_code && (
                            <div className="admin-med-sku" style={{ marginTop: "2px" }}>
                              {log.Medicine.SKU_code}
                            </div>
                          )}
                        </td>
                        <td data-label="Kode Stok" style={{ whiteSpace: "nowrap" }}>
                          {batchMeta.code ? (
                            <div>
                              <div className="admin-batch-code">{batchMeta.code}</div>
                              {batchMeta.ed && (
                                <div style={{ fontSize: "0.72rem", color: "#6b7280", marginTop: "2px", fontVariantNumeric: "tabular-nums" }}>
                                  {batchMeta.ed}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: "#9ca3af" }}>—</span>
                          )}
                        </td>
                        <td data-label="Jenis" style={{ whiteSpace: "nowrap" }}>
                          <span className={`badge ${badgeInfo.cls}`}>{badgeInfo.label}</span>
                        </td>
                        <td data-label="Perubahan" style={{ textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          <div>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: "0.86rem",
                                color: isDecrease ? "#dc2626" : "#0f766e",
                              }}
                            >
                              {deltaLabel}
                            </div>
                            <div style={{ fontSize: "0.72rem", color: "#6b7280", marginTop: "1px" }}>
                              Sisa {log.stock_after}
                            </div>
                          </div>
                        </td>
                        <td data-label="Keterangan" className="admin-card-detail-cell" style={{ fontSize: "0.83rem", color: "#374151" }}>
                          {formatStockLogNote(log)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Compact Mobile Stock Mutation Cards */}
            <div className="amb-list">
              {filteredStockLogs.length === 0 ? (
                <div className="amo-empty">Tidak ada riwayat stok pada periode ini.</div>
              ) : (
                paginatedStockLogs.items.map((log) => {
                  const typeMap = {
                    stock_in: { label: "Stok Masuk", cls: "badge-user" },
                    stock_out: { label: "Terjual", cls: "badge-danger" },
                    adjustment: { label: "Penyesuaian", cls: "badge-admin" },
                    release_reservation: { label: "Dikembalikan", cls: "badge-kurir" },
                    reservation: { label: "Dipesan", cls: "badge-admin" },
                  };
                  const badgeInfo = typeMap[log.activity_type] || { label: log.activity_type, cls: "" };
                  const batchMeta = formatStockLogBatch(log);
                  const isDecrease =
                    log.activity_type === "stock_out" ||
                    log.activity_type === "reservation" ||
                    Number(log.stock_after) < Number(log.stock_before);
                  const deltaLabel = `${isDecrease ? "Berkurang" : "Bertambah"} ${log.quantity}`;
                  const timeShort = log.createdAt
                    ? new Date(log.createdAt).toLocaleString("id-ID", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                    : "-";

                  return (
                    <article key={log.id} className="amb-card">
                      <div className="amb-top">
                        <div className="amb-title-wrap">
                          <div className="amb-title">
                            {log.Medicine?.name || `Obat ${log.medicine_id}`}
                          </div>
                          <div className="amb-sub">
                            <span>{timeShort}</span>
                            {batchMeta.code && (
                              <>
                                <span className="amb-dot">·</span>
                                <span className="amb-mono">{batchMeta.code}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className={`badge ${badgeInfo.cls} amb-status`}>{badgeInfo.label}</span>
                      </div>

                      <div className="amb-strip">
                        <span className="amb-note">{formatStockLogNote(log)}</span>
                        <span className="amb-delta">
                          <strong style={{ color: isDecrease ? "#dc2626" : "#0f766e" }}>
                            {deltaLabel}
                          </strong>
                          <span className="amb-reserved">
                            {" "}(Sisa {log.stock_after})
                          </span>
                        </span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <Pagination
              page={paginatedStockLogs.page}
              totalItems={paginatedStockLogs.totalItems}
              pageSize={15}
              onPageChange={setStockLogPage}
              itemLabel="mutasi"
            />
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT MEDICINE */}
      {isMedModalOpen && (
        <div className="modal-overlay" onClick={() => setIsMedModalOpen(false)}>
          <div className="modal-container" style={{ maxWidth: "640px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>{editingMedicine ? "Edit Produk" : "Tambah Produk"}</h3>
                {editingMedicine && (
                  <div style={{ fontSize: "0.78rem", color: "#6b7280", marginTop: "2px" }}>
                    {editingMedicine.name}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsMedModalOpen(false)}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveMedicine}>
              <div className="modal-body">
                <div className="med-modal-row-title">
                  <div className="form-group">
                    <label className="form-label">Nama Produk &amp; Dosis *</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={150}
                      className="form-input"
                      placeholder="Contoh: Paracetamol 500 mg Tablet"
                      value={medForm.name}
                      onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                    />
                    <span className="admin-field-hint">
                      Khusus obat tanpa resep, vitamin, susu, dan alat kesehatan.
                    </span>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Kategori *</label>
                    <SelectDropdown
                      className="form-select"
                      value={medForm.category_id}
                      onChange={(e) => setMedForm({ ...medForm, category_id: e.target.value })}
                    >
                      <option value="">Pilih kategori</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </SelectDropdown>
                  </div>
                </div>

                <div className="med-modal-row-2">
                  <div className="form-group">
                    <label className="form-label">Harga Satuan (Rp) *</label>
                    <input
                      type="number"
                      min={500}
                      max={5000000}
                      step={1}
                      required
                      className="form-input"
                      placeholder="Contoh: 15000"
                      value={medForm.price}
                      onChange={(e) => setMedForm({ ...medForm, price: e.target.value })}
                    />
                    <span className="admin-field-hint">Rp 500 – Rp 5.000.000</span>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Kode Produk *</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={40}
                      pattern="[A-Za-z0-9][A-Za-z0-9._-]*"
                      title="Gunakan 3–40 karakter huruf, angka, titik, garis bawah, atau tanda hubung tanpa spasi"
                      className="form-input"
                      placeholder="Contoh: OBT-PCT-500"
                      value={medForm.SKU_code}
                      onChange={(e) => setMedForm({ ...medForm, SKU_code: sanitizeCode(e.target.value) })}
                    />
                    <span className="admin-field-hint">Unik, tanpa spasi</span>
                  </div>
                </div>

                {editingMedicine ? (
                  <div className="med-modal-row-2" style={{ alignItems: "center" }}>
                    <div className="form-group">
                      <label className="form-label">Status Penjualan</label>
                      <SelectDropdown
                        className="form-select"
                        value={medForm.status}
                        onChange={(e) => setMedForm({ ...medForm, status: e.target.value })}
                      >
                        <option value="in stock">Aktif Dijual</option>
                        <option value="out of stock">Nonaktif</option>
                      </SelectDropdown>
                    </div>
                    <div className="form-group" style={{ paddingTop: "18px" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.84rem", fontWeight: 500, cursor: "pointer", color: "#111827" }}>
                        <input
                          type="checkbox"
                          checked={medForm.is_non_prescription}
                          onChange={(e) => setMedForm({ ...medForm, is_non_prescription: e.target.checked })}
                        />
                        Tampil di katalog online
                      </label>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        fontSize: "0.78rem",
                        color: "#0f766e",
                        background: "#f0fdfa",
                        border: "1px solid #99f6e4",
                        borderRadius: "8px",
                        padding: "8px 12px",
                        marginBottom: "14px",
                      }}
                    >
                      Stok aktif setelah tambah <strong>stok masuk</strong> (kedaluwarsa min. 60 hari).
                    </div>
                    <div className="form-group">
                      <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.84rem", fontWeight: 500, cursor: "pointer", color: "#111827" }}>
                        <input
                          type="checkbox"
                          checked={medForm.is_non_prescription}
                          onChange={(e) => setMedForm({ ...medForm, is_non_prescription: e.target.checked })}
                        />
                        Tampil di etalase toko online (Produk Non-Resep)
                      </label>
                    </div>
                  </>
                )}

                <div className="form-group">
                  <label className="form-label">Foto Produk (Opsional)</label>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <label
                      className="btn btn-secondary btn-sm"
                      style={{ cursor: uploadingImage ? "wait" : "pointer", margin: 0, height: "38px" }}
                    >
                      <Upload size={14} />
                      <span>{uploadingImage ? "Mengunggah..." : "Pilih Foto"}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleImageFileUpload}
                        disabled={uploadingImage}
                        style={{ display: "none" }}
                      />
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      style={{ flex: 1, minWidth: "180px", height: "38px" }}
                      placeholder="https://... (opsional)"
                      value={medForm.image}
                      onChange={(e) => setMedForm({ ...medForm, image: e.target.value })}
                    />
                  </div>
                  {medForm.image && (
                    <div style={{ marginTop: "8px", display: "flex", alignItems: "center", gap: "10px", background: "#f9fafb", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(17,24,39,0.08)" }}>
                      <img
                        src={medForm.image}
                        alt="Preview Obat"
                        style={{ width: "40px", height: "40px", objectFit: "cover", borderRadius: "6px", background: "#fff" }}
                      />
                      <span style={{ fontSize: "0.75rem", color: "#6b7280", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {medForm.image}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setMedForm({ ...medForm, image: "" })}
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Deskripsi &amp; Aturan Pakai *</label>
                  <textarea
                    rows={3}
                    required
                    minLength={20}
                    maxLength={1000}
                    className="form-textarea"
                    placeholder="Kegunaan dan aturan pakai..."
                    value={medForm.desc}
                    onChange={(e) => setMedForm({ ...medForm, desc: e.target.value })}
                  />
                  <span className="admin-field-hint">
                    Minimal 20 karakter.
                  </span>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsMedModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingMedicine ? "Simpan Perubahan" : "Simpan Produk"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: BATCH (FEFO) MANAGER + INLINE STOCK ADJUSTMENT */}
      {isBatchModalOpen && selectedMedForBatch && (
        <div
          className="modal-overlay"
          onClick={() => {
            setIsBatchModalOpen(false);
            setAdjustModal((prev) => ({ ...prev, open: false, batch: null }));
          }}
        >
          <div className="modal-container" style={{ maxWidth: "780px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Kelola Stok &amp; Kedaluwarsa</h3>
                <div style={{ fontSize: "0.82rem", color: "#0f766e", fontWeight: 600, marginTop: "2px" }}>
                  {selectedMedForBatch.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsBatchModalOpen(false);
                  setAdjustModal((prev) => ({ ...prev, open: false, batch: null }));
                }}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              {/* Form Tambah Batch Baru */}
              <div className="batch-add-box">
                <h4 className="batch-add-title">
                  <Plus size={15} strokeWidth={2} color="#0f766e" />
                  <span>Tambah Stok</span>
                </h4>
                <form onSubmit={handleAddBatch} className="batch-add-grid">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.74rem" }}>Kode Stok</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={40}
                      pattern="[A-Za-z0-9][A-Za-z0-9._-]*"
                      title="3–40 karakter huruf, angka, titik, garis bawah, atau tanda hubung tanpa spasi"
                      className="form-input"
                      placeholder="BCH-2026-001"
                      value={batchForm.batch_number}
                      onChange={(e) => setBatchForm({ ...batchForm, batch_number: sanitizeCode(e.target.value) })}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.74rem" }}>Tgl Kedaluwarsa</label>
                    <input
                      type="date"
                      required
                      min={getMinSafeExpiryDate()}
                      className="form-input"
                      value={batchForm.expiry_date}
                      onChange={(e) => setBatchForm({ ...batchForm, expiry_date: e.target.value })}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.74rem" }}>
                      Stok ({getPackagingUnit(selectedMedForBatch.name, selectedMedForBatch.Category?.name, selectedMedForBatch.desc).unitLabel})
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      required
                      className="form-input"
                      placeholder="20"
                      value={batchForm.stock}
                      onChange={(e) => setBatchForm({ ...batchForm, stock: e.target.value })}
                    />
                  </div>

                  <button type="submit" className="btn btn-primary">
                    <Plus size={15} /> Tambah
                  </button>
                </form>
              </div>

              {/* List Batches Sorted by FEFO */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
                <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#111827" }}>
                  Daftar Stok <span className="admin-btn-label-desktop">(Urut Kedaluwarsa Terdekat)</span>
                </div>
                <span className="admin-btn-label-desktop" style={{ fontSize: "0.74rem", color: "#0f766e" }}>
                  Penjualan otomatis memotong stok yang paling dekat masa kedaluwarsanya.
                </span>
              </div>

              <div className="table-container admin-orders-container">
                <table className="data-table admin-desktop-only-table">
                  <thead>
                    <tr>
                      <th>Kode Stok</th>
                      <th>Kedaluwarsa</th>
                      <th>Sisa Stok</th>
                      <th>Status</th>
                      <th style={{ textAlign: "right" }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedMedForBatch.batches || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: "center", padding: "24px", color: "var(--color-text-muted)" }}>
                          Belum ada data stok untuk produk ini.
                        </td>
                      </tr>
                    ) : (
                      [...(selectedMedForBatch.batches || [])]
                        .sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date))
                        .map((b) => {
                          const st = getExpiryStatus(b.expiry_date);
                          const hasStock = Number(b.stock || 0) > 0;
                          const unitLabel = getPackagingUnit(
                            selectedMedForBatch.name,
                            selectedMedForBatch.Category?.name,
                            selectedMedForBatch.desc
                          ).unitLabel;
                          const isEditingRow = adjustModal.open && adjustModal.batch?.id === b.id;

                          return (
                            <React.Fragment key={b.id}>
                              <tr>
                                <td><code>{b.batch_number}</code></td>
                                <td style={{ whiteSpace: "nowrap" }}>
                                  {new Date(b.expiry_date).toLocaleDateString("id-ID", {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  })}
                                </td>
                                <td style={{ whiteSpace: "nowrap" }}>
                                  <strong style={{ color: hasStock ? "#0f172a" : "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
                                    {b.stock} {unitLabel}
                                  </strong>
                                </td>
                                <td>
                                  <span className={`expiry-tag ${st.cls}`}>
                                    {st.label}
                                  </span>
                                </td>
                                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                  <div style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}>
                                    {!st.isWarning && (
                                      <button
                                        type="button"
                                        className={`btn btn-sm ${isEditingRow ? "btn-primary" : "btn-secondary"}`}
                                        onClick={() =>
                                          isEditingRow
                                            ? setAdjustModal((prev) => ({ ...prev, open: false, batch: null }))
                                            : openAdjustStockModal({
                                              ...b,
                                              medicineName: selectedMedForBatch.name,
                                              unitLabel,
                                            })
                                        }
                                        title="Ubah jumlah stok"
                                        style={{ padding: "4px 10px" }}
                                      >
                                        {isEditingRow ? "Batal" : "Ubah Stok"}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-secondary"
                                      onClick={() => handleDeleteBatch(b.id, selectedMedForBatch.id)}
                                      title="Hapus data stok"
                                      style={{ padding: "4px 8px" }}
                                    >
                                      <Trash2 size={13} color="#ef4444" />
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {isEditingRow && (
                                <tr className="batch-inline-row">
                                  <td colSpan={5}>
                                    <form className="batch-inline-form" onSubmit={handleSaveStockAdjustment}>
                                      <div className="batch-inline-field" style={{ width: "130px" }}>
                                        <label htmlFor={`inline-stock-${b.id}`}>
                                          Stok Baru ({unitLabel})
                                        </label>
                                        <input
                                          id={`inline-stock-${b.id}`}
                                          type="number"
                                          min={0}
                                          max={100000}
                                          required
                                          autoFocus
                                          className="form-input"
                                          value={adjustModal.stock}
                                          onChange={(e) =>
                                            setAdjustModal((prev) => ({ ...prev, stock: e.target.value }))
                                          }
                                        />
                                      </div>

                                      <div className="batch-inline-field" style={{ flex: 1, minWidth: "180px" }}>
                                        <label htmlFor={`inline-note-${b.id}`}>Catatan (opsional)</label>
                                        <input
                                          id={`inline-note-${b.id}`}
                                          type="text"
                                          maxLength={180}
                                          className="form-input"
                                          placeholder="Alasan (mis. stok opname, rusak)"
                                          value={adjustModal.note}
                                          onChange={(e) =>
                                            setAdjustModal((prev) => ({ ...prev, note: e.target.value }))
                                          }
                                        />
                                      </div>

                                      <div className="batch-inline-actions">
                                        <button
                                          type="button"
                                          className="btn btn-secondary btn-sm"
                                          disabled={adjustModal.saving}
                                          onClick={() =>
                                            setAdjustModal((prev) => ({ ...prev, open: false, batch: null }))
                                          }
                                        >
                                          Batal
                                        </button>
                                        <button
                                          type="submit"
                                          className="btn btn-primary btn-sm"
                                          disabled={adjustModal.saving}
                                        >
                                          {adjustModal.saving ? "Menyimpan..." : "Simpan"}
                                        </button>
                                      </div>
                                    </form>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                    )}
                  </tbody>
                </table>

                {/* Compact Mobile Batch Cards inside Modal */}
                <div className="amb-list">
                  {(selectedMedForBatch.batches || []).length === 0 ? (
                    <div className="amo-empty">Belum ada data stok untuk produk ini.</div>
                  ) : (
                    [...(selectedMedForBatch.batches || [])]
                      .sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date))
                      .map((b) => {
                        const st = getExpiryStatus(b.expiry_date);
                        const hasStock = Number(b.stock || 0) > 0;
                        const unitLabel = getPackagingUnit(
                          selectedMedForBatch.name,
                          selectedMedForBatch.Category?.name,
                          selectedMedForBatch.desc
                        ).unitLabel;
                        const isEditingRow = adjustModal.open && adjustModal.batch?.id === b.id;
                        const expiryShort = new Date(b.expiry_date).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        });

                        return (
                          <div key={b.id} className="amb-card amb-modal-card">
                            <div className="amb-top">
                              <div className="amb-modal-meta">
                                <code className="amb-mono" style={{ fontWeight: 600, fontSize: "0.75rem", color: "#0f172a" }}>
                                  {b.batch_number}
                                </code>
                                <span className="amb-dot">·</span>
                                <span className="amb-exp">{expiryShort}</span>
                              </div>
                              <span className={`expiry-tag ${st.cls} amb-status`}>{st.label}</span>
                            </div>

                            <div className="amb-modal-row">
                              <strong style={{ color: hasStock ? "#0f172a" : "#94a3b8", fontSize: "0.8rem", fontVariantNumeric: "tabular-nums" }}>
                                {b.stock} {unitLabel}
                              </strong>
                              <div className="amb-actions" style={{ gap: "5px", paddingTop: 0 }}>
                                {!st.isWarning && (
                                  <button
                                    type="button"
                                    className={`btn btn-sm amp-btn ${isEditingRow ? "btn-primary" : "btn-secondary"}`}
                                    onClick={() =>
                                      isEditingRow
                                        ? setAdjustModal((prev) => ({ ...prev, open: false, batch: null }))
                                        : openAdjustStockModal({
                                          ...b,
                                          medicineName: selectedMedForBatch.name,
                                          unitLabel,
                                        })
                                    }
                                  >
                                    {isEditingRow ? "Batal" : "Ubah"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-sm btn-secondary admin-cat-icon-btn"
                                  onClick={() => handleDeleteBatch(b.id, selectedMedForBatch.id)}
                                  title="Hapus data stok"
                                  aria-label="Hapus data stok"
                                >
                                  <Trash2 size={13} color="#ef4444" />
                                </button>
                              </div>
                            </div>

                            {isEditingRow && (
                              <form className="amb-inline-adjust" onSubmit={handleSaveStockAdjustment}>
                                <div className="med-modal-row-2">
                                  <div className="form-group" style={{ marginBottom: 0 }}>
                                    <label className="form-label" htmlFor={`m-inline-stock-${b.id}`}>
                                      Stok Baru ({unitLabel})
                                    </label>
                                    <input
                                      id={`m-inline-stock-${b.id}`}
                                      type="number"
                                      min={0}
                                      max={100000}
                                      required
                                      className="form-input"
                                      value={adjustModal.stock}
                                      onChange={(e) =>
                                        setAdjustModal((prev) => ({ ...prev, stock: e.target.value }))
                                      }
                                    />
                                  </div>
                                  <div className="form-group" style={{ marginBottom: 0 }}>
                                    <label className="form-label" htmlFor={`m-inline-note-${b.id}`}>
                                      Catatan
                                    </label>
                                    <input
                                      id={`m-inline-note-${b.id}`}
                                      type="text"
                                      maxLength={180}
                                      className="form-input"
                                      placeholder="Opsional..."
                                      value={adjustModal.note}
                                      onChange={(e) =>
                                        setAdjustModal((prev) => ({ ...prev, note: e.target.value }))
                                      }
                                    />
                                  </div>
                                </div>
                                <div className="amb-actions" style={{ gap: "6px", marginTop: "6px" }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm amp-btn"
                                    disabled={adjustModal.saving}
                                    onClick={() =>
                                      setAdjustModal((prev) => ({ ...prev, open: false, batch: null }))
                                    }
                                  >
                                    Batal
                                  </button>
                                  <button
                                    type="submit"
                                    className="btn btn-primary btn-sm amp-btn"
                                    disabled={adjustModal.saving}
                                  >
                                    {adjustModal.saving ? "Menyimpan..." : "Simpan"}
                                  </button>
                                </div>
                              </form>
                            )}
                          </div>
                        );
                      })
                  )}
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setIsBatchModalOpen(false);
                  setAdjustModal((prev) => ({ ...prev, open: false, batch: null }));
                }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CATEGORY ADD / EDIT */}
      {isCatModalOpen && (
        <div className="modal-overlay" onClick={() => setIsCatModalOpen(false)}>
          <div className="modal-container" style={{ maxWidth: "480px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingCategory ? `Edit Kategori: ${editingCategory.name}` : "Tambah Kategori"}</h3>
              <button
                type="button"
                onClick={() => setIsCatModalOpen(false)}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCategory}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Nama Kategori *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={50}
                    pattern="[A-Za-z0-9][A-Za-z0-9\s&/,().-]*"
                    title="Gunakan 3–50 karakter: huruf, angka, spasi, atau tanda baca (& / , . -)"
                    className="form-input"
                    placeholder="Contoh: Vitamin & Suplemen"
                    value={catForm.name}
                    onChange={(e) => setCatForm({ ...catForm, name: sanitizeCategoryName(e.target.value) })}
                  />
                  <span style={{ fontSize: "0.74rem", color: "var(--color-text-muted)", display: "block", marginTop: "4px" }}>
                    3–50 karakter, tidak duplikat.
                  </span>
                </div>

                <div className="form-group">
                  <label className="form-label">Deskripsi (opsional)</label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    className="form-textarea"
                    placeholder="Deskripsi singkat kategori obat..."
                    value={catForm.desc}
                    onChange={(e) => setCatForm({ ...catForm, desc: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsCatModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingCategory ? "Simpan Perubahan" : "Simpan Kategori"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
