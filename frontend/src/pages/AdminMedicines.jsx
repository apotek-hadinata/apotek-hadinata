import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { AdminDateFilterBar } from "../components/AdminDateFilterBar";
import { matchesDateFilter } from "../utils/dateFilter";
import { 
  Layers, 
  Plus, 
  Edit, 
  Trash2, 
  AlertTriangle, 
  CheckCircle2, 
  Pill, 
  X, 
  ShieldAlert,
  Tag,
  Boxes,
  Upload,
  Download,
  History
} from "lucide-react";

export const AdminMedicines = () => {
  const { confirm, showToast } = useDialog();
  const [activeTab, setActiveTab] = useState("medicines"); // 'medicines' | 'categories' | 'fefo_audit' | 'expired' | 'stock_logs'
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [stockLogs, setStockLogs] = useState([]);
  const [logDatePreset, setLogDatePreset] = useState("today");
  const [logCustomDate, setLogCustomDate] = useState("");
  const [expiredBatches, setExpiredBatches] = useState([]);
  const [expiredFilterDays, setExpiredFilterDays] = useState(90);
  const [loading, setLoading] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [notification, setNotification] = useState({ type: "", message: "" });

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
  };

  const loadAll = async (daysOverride) => {
    const expDays = daysOverride !== undefined ? daysOverride : expiredFilterDays;
    try {
      setLoading(true);
      const [medRes, catRes, logRes, expRes] = await Promise.allSettled([
        api.getMedicines({ include_all: "true" }),
        api.getCategories(),
        api.getStockLogs(),
        api.getExpiredBatches(expDays),
      ]);
      if (medRes.status === "fulfilled" && medRes.value?.data) setMedicines(medRes.value.data);
      if (catRes.status === "fulfilled" && catRes.value?.data) setCategories(catRes.value.data);
      if (logRes.status === "fulfilled" && Array.isArray(logRes.value?.data)) setStockLogs(logRes.value.data);
      if (expRes.status === "fulfilled" && Array.isArray(expRes.value?.data)) setExpiredBatches(expRes.value.data);
    } catch (err) {
      notify("error", err.message || "Gagal memuat data master");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [expiredFilterDays]);

  const handlePrintExpiredList = () => {
    const rowsHtml = expiredBatches
      .map(
        (b, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${b.Medicine?.name || `Obat #${b.medicine_id}`} (${b.Medicine?.SKU_code || "-"})</td>
        <td>${b.batch_number}</td>
        <td>${b.expiry_date}</td>
        <td>${b.risk_category === "expired" ? "Merah - Sudah ED" : b.risk_category === "quarantine_30d" ? "Oranye - Karantina <=30h" : "Kuning - Waspada <=90h"}</td>
        <td>${b.stock} unit</td>
      </tr>`
      )
      .join("");
    const win = window.open("", "_blank", "width=820,height=640");
    if (!win) return;
    win.document.write(`<html><head><title>Daftar Penarikan Obat ED - Apotek Hadinata</title><style>body{font-family:Arial,sans-serif;padding:24px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;text-align:left}th{background:#f1f5f9}</style></head><body><h2>Daftar Pemantauan &amp; Penarikan Obat Kedaluwarsa</h2><p>Apotek Hadinata Sampit • Dicetak: ${new Date().toLocaleString("id-ID")}</p><table><thead><tr><th>No</th><th>Nama Obat &amp; SKU</th><th>No. Batch</th><th>Tanggal ED</th><th>Kategori Risiko</th><th>Stok</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="6">Tidak ada data.</td></tr>'}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  const handlePullExpiredBatch = async (batch) => {
    const ok = await confirm({
      title: `Tarik Kloter ${batch.batch_number}?`,
      message: `Stok kloter ini (${batch.stock} unit) akan dinolkan dan ditarik dari rak jual apotek.`,
      confirmText: "Ya, Tarik Kloter",
      variant: "danger",
    });
    if (!ok) return;
    try {
      const res = await api.pullExpiredBatch(batch.id);
      notify("success", res?.message || `Kloter ${batch.batch_number} berhasil ditarik dari rak.`);
      await loadAll();
    } catch (err) {
      notify("error", err.message || "Gagal menarik kloter kedaluwarsa.");
    }
  };

  // Filtered medicines
  const filteredMedicines = medicines.filter((m) => {
    const matchesSearch = m.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          m.SKU_code?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = categoryFilter ? String(m.category_id) === String(categoryFilter) : true;
    return matchesSearch && matchesCat;
  });

  // Calculate days until expiration
  const getExpiryStatus = (dateStr) => {
    const today = new Date();
    const exp = new Date(dateStr);
    const diffTime = exp.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays <= 0) {
      return { label: "Sudah Kadaluwarsa", cls: "expiry-urgent", days: diffDays };
    } else if (diffDays <= 30) {
      return { label: `${diffDays} hari lagi (Kritis)`, cls: "expiry-urgent", days: diffDays };
    } else if (diffDays <= 90) {
      return { label: `${diffDays} hari lagi`, cls: "expiry-warning", days: diffDays };
    } else {
      return { label: `${diffDays} hari lagi`, cls: "expiry-safe", days: diffDays };
    }
  };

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

  const filteredStockLogs = stockLogs.filter((l) =>
    matchesDateFilter(l.createdAt, logDatePreset, logCustomDate)
  );

  const handleExportStockLogsCsv = () => {
    if (filteredStockLogs.length === 0) {
      showToast("Belum ada catatan mutasi stok FEFO pada periode ini untuk diunduh.", "warning");
      return;
    }
    const headers = ["Waktu", "SKU", "Nama Obat", "Nomor Batch", "Kedaluwarsa", "Tipe Mutasi", "Qty", "Stok Awal", "Stok Akhir", "Keterangan"];
    const rows = filteredStockLogs.map((l) => [
      l.createdAt ? new Date(l.createdAt).toLocaleString("id-ID") : "-",
      l.Medicine?.SKU_code || "-",
      l.Medicine?.name || "-",
      l.MedicineBatch?.batch_number || "-",
      l.MedicineBatch?.expiry_date || "-",
      l.activity_type,
      l.quantity,
      l.stock_before,
      l.stock_after,
      (l.notes || "").replace(/"/g, '""'),
    ]);
    const csvContent =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) => r.map((v) => `"${v}"`).join(","))
        .join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-mutasi-fefo-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveMedicine = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        category_id: parseInt(medForm.category_id),
        name: medForm.name,
        price: parseInt(medForm.price),
        SKU_code: medForm.SKU_code,
        status: medForm.status,
        desc: medForm.desc,
        image: medForm.image,
        is_non_prescription: Boolean(medForm.is_non_prescription),
      };

      if (editingMedicine) {
        await api.updateMedicine(editingMedicine.id, payload);
        notify("success", `Data obat "${medForm.name}" berhasil diperbarui!`);
      } else {
        await api.createMedicine(payload);
        notify("success", `Obat baru "${medForm.name}" berhasil ditambahkan!`);
      }

      setIsMedModalOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err.message || "Gagal menyimpan obat", "error");
    }
  };

  const handleDeleteMedicine = async (med) => {
    const ok = await confirm({
      title: `Hapus Obat "${med.name}"?`,
      message: "Seluruh kloter stok batch milik obat ini juga akan dihapus permanen.",
      confirmText: "Ya, Hapus Obat",
      variant: "danger",
    });
    if (ok) {
      try {
        await api.deleteMedicine(med.id);
        notify("success", `Obat "${med.name}" berhasil dihapus dari sistem.`);
        await loadAll();
      } catch (err) {
        showToast(err.message || "Gagal menghapus obat", "error");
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

  const handleAddBatch = async (e) => {
    e.preventDefault();
    try {
      await api.addMedicineBatch({
        medicine_id: selectedMedForBatch.id,
        batch_number: batchForm.batch_number,
        expiry_date: batchForm.expiry_date,
        stock: parseInt(batchForm.stock)
      });

      notify("success", `Kloter batch ${batchForm.batch_number} berhasil ditambahkan!`);
      // Reload medicine detail to refresh batches
      const updatedMed = await api.getMedicineById(selectedMedForBatch.id);
      setSelectedMedForBatch(updatedMed.data);
      setBatchForm({
        batch_number: `BCH-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
        expiry_date: "",
        stock: 20
      });
      await loadAll();
    } catch (err) {
      showToast(err.message || "Gagal menambahkan kloter batch", "error");
    }
  };

  const handleDeleteBatch = async (batchId) => {
    const ok = await confirm({
      title: "Hapus Kloter Batch?",
      message: "Kloter stok batch ini akan dihapus dari data obat.",
      confirmText: "Ya, Hapus",
      variant: "danger",
    });
    if (ok) {
      try {
        await api.deleteMedicineBatch(batchId);
        notify("success", "Kloter batch berhasil dihapus.");
        const updatedMed = await api.getMedicineById(selectedMedForBatch.id);
        setSelectedMedForBatch(updatedMed.data);
        await loadAll();
      } catch (err) {
        showToast(err.message || "Gagal menghapus batch", "error");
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
    try {
      if (editingCategory) {
        await api.updateCategory(editingCategory.id, catForm);
        notify("success", `Kategori "${catForm.name}" berhasil diperbarui!`);
      } else {
        await api.createCategory(catForm);
        notify("success", `Kategori baru "${catForm.name}" berhasil dibuat!`);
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
      message: "Kategori yang dihapus tidak lagi tampil pada katalog maupun filter obat.",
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

  // Aggregated all batches for FEFO Audit
  const allBatches = [];
  medicines.forEach((med) => {
    (med.batches || []).forEach((b) => {
      allBatches.push({
        ...b,
        medicineName: med.name,
        SKU: med.SKU_code,
        price: med.price,
        categoryName: med.Category?.name
      });
    });
  });
  // Sort strictly by expiry_date ascending (FEFO)
  allBatches.sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date));

  return (
    <div className="animate-fade-in">
      {notification.message && (
        <div className={`alert alert-${notification.type === "error" ? "error" : "success"} animate-fade-in`} style={{ marginBottom: "16px" }}>
          {notification.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Unified Sub-Tabs + Contextual Primary Action */}
      <div className="admin-page-bar" style={{ marginBottom: "16px" }}>
        <div className="admin-subtabs" style={{ marginBottom: 0, flex: 1 }}>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "medicines" ? "is-active" : ""}`}
            onClick={() => setActiveTab("medicines")}
          >
            <Layers size={15} strokeWidth={1.6} />
            <span>Katalog Obat</span>
            <span className="admin-subtab-count">{medicines.length}</span>
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "categories" ? "is-active" : ""}`}
            onClick={() => setActiveTab("categories")}
          >
            <Tag size={15} strokeWidth={1.6} />
            <span>Kategori</span>
            <span className="admin-subtab-count">{categories.length}</span>
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "fefo_audit" ? "is-active" : ""}`}
            onClick={() => setActiveTab("fefo_audit")}
          >
            <ShieldAlert size={15} strokeWidth={1.6} />
            <span>Urutan FEFO</span>
            <span className="admin-subtab-count">{allBatches.length}</span>
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "expired" ? "is-active" : ""}`}
            onClick={() => setActiveTab("expired")}
          >
            <AlertTriangle size={15} strokeWidth={1.6} />
            <span>Kedaluwarsa</span>
            <span className="admin-subtab-count">{expiredBatches.length}</span>
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "stock_logs" ? "is-active" : ""}`}
            onClick={() => setActiveTab("stock_logs")}
          >
            <History size={15} strokeWidth={1.6} />
            <span>Log Mutasi</span>
            <span className="admin-subtab-count">{filteredStockLogs.length}</span>
          </button>
        </div>

        <div className="admin-page-bar-right">
          {activeTab === "medicines" && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleOpenAddMed}>
              <Plus size={15} strokeWidth={1.6} /> Tambah Obat
            </button>
          )}
          {activeTab === "categories" && (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleOpenAddCategory}>
              <Plus size={15} strokeWidth={1.6} /> Tambah Kategori
            </button>
          )}
          {activeTab === "stock_logs" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportStockLogsCsv}>
              <Download size={14} strokeWidth={1.6} /> Export CSV ({filteredStockLogs.length})
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: MEDICINES TABLE */}
      {activeTab === "medicines" && (
        <div>
          {/* Filter Bar */}
          <div style={{ display: "flex", gap: "12px", marginBottom: "16px", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: "240px", position: "relative" }}>
              <input
                type="text"
                className="form-input"
                placeholder="Cari berdasarkan nama obat atau kode SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="form-select"
              style={{ width: "auto", minWidth: "180px" }}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Obat</th>
                  <th>Kategori</th>
                  <th>Kode SKU</th>
                  <th>Harga Satuan</th>
                  <th>Stok Total Online</th>
                  <th>Kloter FEFO Terdekat</th>
                  <th style={{ textAlign: "right" }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                      {loading ? "Memuat katalog obat..." : "Belum ada obat yang terdaftar. Klik '+ Tambah Obat Baru'."}
                    </td>
                  </tr>
                ) : (
                  filteredMedicines.map((med) => {
                    const sortedBatches = [...(med.batches || [])].sort(
                      (a, b) => new Date(a.expiry_date) - new Date(b.expiry_date)
                    );
                    const totalStock = sortedBatches.reduce((s, b) => s + (b.stock || 0), 0);
                    const nearestBatch = sortedBatches[0];
                    const expStatus = nearestBatch ? getExpiryStatus(nearestBatch.expiry_date) : null;

                    return (
                      <tr key={med.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <div style={{ 
                              width: "38px", 
                              height: "38px", 
                              borderRadius: "var(--radius-sm)", 
                              background: "var(--color-bg)", 
                              display: "flex", 
                              alignItems: "center", 
                              justifyContent: "center",
                              border: "1px solid var(--color-border)",
                              overflow: "hidden",
                              flexShrink: 0
                            }}>
                              {med.image ? (
                                <img src={med.image} alt={med.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                              ) : (
                                <Pill size={18} color="var(--color-primary)" />
                              )}
                            </div>
                            <div>
                              <strong>{med.name}</strong>
                              <div style={{ fontSize: "0.74rem", color: "var(--color-text-muted)", display: "flex", alignItems: "center", gap: "5px", marginTop: "2px" }}>
                                <span className={`status-dot ${med.status === "in stock" ? "status-dot-active" : "status-dot-inactive"}`} />
                                <span>{med.status === "in stock" ? "Aktif" : "Nonaktif"}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="badge badge-user">
                            {med.Category?.name || "Tanpa Kategori"}
                          </span>
                        </td>
                        <td><code>{med.SKU_code}</code></td>
                        <td><strong>Rp {Number(med.price).toLocaleString("id-ID")}</strong></td>
                        <td>
                          <span style={{ 
                            fontWeight: 700, 
                            color: totalStock > 0 ? "var(--color-primary)" : "var(--color-danger)" 
                          }}>
                            {totalStock} unit
                          </span>
                          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginLeft: "4px" }}>
                            ({med.batches?.length || 0} kloter)
                          </span>
                        </td>
                        <td>
                          {nearestBatch ? (
                            <div>
                              <span className={`expiry-tag ${expStatus.cls}`}>
                                {expStatus.label}
                              </span>
                              <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
                                {nearestBatch.batch_number} ({new Date(nearestBatch.expiry_date).toLocaleDateString("id-ID")})
                              </div>
                            </div>
                          ) : (
                            <span className="badge badge-danger">
                              Belum ada batch
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            <button 
                              className="btn btn-sm btn-outline-primary"
                              onClick={() => handleOpenBatchManager(med)}
                              title="Kelola Kloter Batch & Kadaluwarsa"
                            >
                              <Boxes size={14} /> Batch ({med.batches?.length || 0})
                            </button>
                            <button 
                              className="btn btn-sm btn-secondary"
                              onClick={() => handleOpenEditMed(med)}
                              title="Edit Data Obat"
                            >
                              <Edit size={14} />
                            </button>
                            <button 
                              className="btn btn-sm btn-secondary"
                              onClick={() => handleDeleteMedicine(med)}
                              title="Hapus Obat"
                            >
                              <Trash2 size={14} color="#ef4444" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CATEGORIES MANAGEMENT */}
      {activeTab === "categories" && (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Nama Kategori Obat</th>
                <th>Deskripsi</th>
                <th style={{ textAlign: "right" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                    Belum ada kategori obat. Silakan klik '+ Tambah Kategori'.
                  </td>
                </tr>
              ) : (
                categories.map((cat) => (
                  <tr key={cat.id}>
                    <td><code>#{cat.id}</code></td>
                    <td>
                      <strong>{cat.name}</strong>
                    </td>
                    <td style={{ color: "var(--color-text-muted)" }}>
                      {cat.desc || "-"}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <button 
                          className="btn btn-sm btn-secondary"
                          onClick={() => handleOpenEditCategory(cat)}
                        >
                          <Edit size={14} /> Edit
                        </button>
                        <button 
                          className="btn btn-sm btn-secondary"
                          onClick={() => handleDeleteCategory(cat)}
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
        </div>
      )}

      {/* TAB 3: FEFO AUDIT MONITORING */}
      {activeTab === "fefo_audit" && (
        <div>
          <div className="card" style={{ marginBottom: "16px", background: "var(--color-bg)" }}>
            <h3 style={{ fontSize: "1rem", color: "var(--color-text-main)", marginBottom: "4px" }}>
              Prinsip Audit First Expire First Out (FEFO)
            </h3>
            <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
              Daftar seluruh kloter obat di bawah ini telah diurutkan dari <strong>tanggal kedaluwarsa terdekat (paling atas)</strong>. Sistem transaksi online otomatis memotong kloter teratas terlebih dahulu.
            </p>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Prioritas FEFO</th>
                  <th>Nama Obat</th>
                  <th>Nomor Batch</th>
                  <th>Tanggal Kadaluwarsa</th>
                  <th>Sisa Stok Batch</th>
                  <th>Status Risiko</th>
                </tr>
              </thead>
              <tbody>
                {allBatches.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                      Belum ada kloter batch obat yang diinput ke sistem.
                    </td>
                  </tr>
                ) : (
                  allBatches.map((b, idx) => {
                    const st = getExpiryStatus(b.expiry_date);
                    return (
                      <tr key={b.id}>
                        <td>
                          <span style={{ 
                            fontSize: "0.74rem", 
                            fontWeight: 700, 
                            padding: "2px 8px", 
                            borderRadius: "var(--radius-sm)",
                            background: idx === 0 ? "var(--color-primary-light)" : "var(--color-bg)",
                            color: idx === 0 ? "var(--color-primary)" : "var(--color-text-muted)",
                            border: `1px solid ${idx === 0 ? "var(--color-primary-border)" : "var(--color-border)"}`
                          }}>
                            {idx === 0 ? "Prioritas #1" : `#${idx + 1}`}
                          </span>
                        </td>
                        <td>
                          <strong>{b.medicineName}</strong>
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                            SKU: {b.SKU}
                          </div>
                        </td>
                        <td><code>{b.batch_number}</code></td>
                        <td>{new Date(b.expiry_date).toLocaleDateString("id-ID", { year: "numeric", month: "long", day: "numeric" })}</td>
                        <td>
                          <strong>{b.stock} unit</strong>
                        </td>
                        <td>
                          <span className={`expiry-tag ${st.cls}`}>
                            {st.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3B: INVENTORY KADALUWARSA (Merah <=0, Oranye 1-30 hr, Kuning 31-90 hr) */}
      {activeTab === "expired" && (
        <div>
          <div
            className="card"
            style={{
              marginBottom: "16px",
              background: "var(--color-bg)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
            }}
          >
            <div>
              <h3 style={{ fontSize: "1rem", color: "var(--color-danger)", marginBottom: "4px" }}>
                Pemantauan &amp; Penarikan Obat Kedaluwarsa / Karantina
              </h3>
              <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                Merah (Sudah ED), Oranye (Karantina 1–30 hari, otomatis tersembunyi dari etalase), Kuning (Waspada FEFO 31–90 hari).
              </p>
            </div>

            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <select
                className="form-select"
                style={{ width: "auto", minWidth: "200px" }}
                value={expiredFilterDays}
                onChange={(e) => setExpiredFilterDays(Number(e.target.value))}
              >
                <option value={0}>Merah: Sudah ED (&le; 0 hari)</option>
                <option value={30}>Merah + Oranye: Karantina (&le; 30 hari)</option>
                <option value={90}>Semua Risiko (&le; 90 hari)</option>
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handlePrintExpiredList}
              >
                Cetak Daftar Penarikan
              </button>
            </div>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nama Obat &amp; SKU</th>
                  <th>Nomor Batch</th>
                  <th>Tanggal Kedaluwarsa &amp; Risiko</th>
                  <th>Sisa Stok Fisik</th>
                  <th>Stok Tertahan</th>
                  <th style={{ textAlign: "right" }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {expiredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                      Tidak ada kloter obat kedaluwarsa atau karantina pada rentang ini.
                    </td>
                  </tr>
                ) : (
                  expiredBatches.map((b) => {
                    const risk = b.risk_category || "expired";
                    const badgeStyle =
                      risk === "expired"
                        ? { background: "#fee2e2", color: "#b91c1c", borderColor: "#fca5a5" }
                        : risk === "quarantine_30d"
                        ? { background: "#ffedd5", color: "#c2410c", borderColor: "#fdba74" }
                        : { background: "#fef9c3", color: "#a16207", borderColor: "#fde047" };
                    const riskLabel =
                      risk === "expired"
                        ? `Merah • Sudah ED (${b.expiry_date})`
                        : risk === "quarantine_30d"
                        ? `Oranye • Karantina (${b.days_remaining} hr)`
                        : `Kuning • Waspada (${b.days_remaining} hr)`;
                    return (
                      <tr key={b.id}>
                        <td>
                          <strong>{b.Medicine?.name || `Obat #${b.medicine_id}`}</strong>
                          {b.Medicine?.SKU_code && (
                            <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>
                              <code>{b.Medicine.SKU_code}</code>
                            </div>
                          )}
                        </td>
                        <td>
                          <code>{b.batch_number}</code>
                        </td>
                        <td>
                          <span className="badge" style={badgeStyle}>
                            {riskLabel}
                          </span>
                        </td>
                        <td style={{ fontWeight: 700 }}>{b.stock} unit</td>
                        <td style={{ color: "var(--color-text-muted)" }}>{b.reserved_stock || 0} unit</td>
                        <td style={{ textAlign: "right" }}>
                          {b.stock > 0 ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => handlePullExpiredBatch(b)}
                            >
                              Tarik Kloter
                            </button>
                          ) : (
                            <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>Sudah ditarik</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: FEFO STOCK MUTATION AUDIT LOGS */}
      {activeTab === "stock_logs" && (
        <div>
          <div className="admin-toolbar">
            <AdminDateFilterBar
              preset={logDatePreset}
              customDate={logCustomDate}
              onPresetChange={(p) => {
                setLogDatePreset(p);
                if (p !== "date") setLogCustomDate("");
              }}
              onDateChange={(val) => {
                setLogDatePreset("date");
                setLogCustomDate(val);
              }}
            />
            <span style={{ fontSize: "0.8rem", color: "#6b7280", fontVariantNumeric: "tabular-nums" }}>
              Menampilkan {filteredStockLogs.length} catatan mutasi FEFO
            </span>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Nama Obat &amp; SKU</th>
                  <th>Kloter Batch</th>
                  <th>Tipe Aktivitas</th>
                  <th>Perubahan Stok</th>
                  <th>Keterangan Audit</th>
                </tr>
              </thead>
              <tbody>
                {filteredStockLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
                      Tidak ada catatan mutasi stok pada filter tanggal ini.
                    </td>
                  </tr>
                ) : (
                  filteredStockLogs.map((log) => {
                    const typeMap = {
                      stock_in: { label: "Stok Masuk", cls: "badge-user" },
                      stock_out: { label: "Keluar FEFO", cls: "badge-danger" },
                      adjustment: { label: "Penyesuaian", cls: "badge-admin" },
                      release_reservation: { label: "Pengembalian", cls: "badge-kurir" },
                      reservation: { label: "Reservasi", cls: "badge-admin" },
                    };
                    const badgeInfo = typeMap[log.activity_type] || { label: log.activity_type, cls: "" };

                    return (
                      <tr key={log.id}>
                        <td style={{ whiteSpace: "nowrap", fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
                          {log.createdAt
                            ? new Date(log.createdAt).toLocaleString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "-"}
                        </td>
                        <td>
                          <strong>{log.Medicine?.name || `Obat #${log.medicine_id}`}</strong>
                          {log.Medicine?.SKU_code && (
                            <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>
                              <code>{log.Medicine.SKU_code}</code>
                            </div>
                          )}
                        </td>
                        <td>
                          {log.MedicineBatch ? (
                            <>
                              <code>{log.MedicineBatch.batch_number}</code>
                              <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                                ED: {log.MedicineBatch.expiry_date}
                              </div>
                            </>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td>
                          <span className={`badge ${badgeInfo.cls}`}>{badgeInfo.label}</span>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span style={{ color: "var(--color-text-muted)" }}>{log.stock_before}</span>
                          {" -> "}
                          <strong>{log.stock_after}</strong>{" "}
                          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                            ({log.activity_type === "stock_out" ? `-${log.quantity}` : `+${log.quantity}`})
                          </span>
                        </td>
                        <td style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                          {log.notes || "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT MEDICINE */}
      {isMedModalOpen && (
        <div className="modal-overlay">
          <div className="modal-container">
            <div className="modal-header">
              <h3 style={{ fontSize: "1.1rem" }}>
                {editingMedicine ? `Edit Obat: ${editingMedicine.name}` : "Tambah Obat Non-Resep Baru"}
              </h3>
              <button 
                onClick={() => setIsMedModalOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer" }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveMedicine}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Kategori Obat</label>
                  <select
                    className="form-select"
                    required
                    value={medForm.category_id}
                    onChange={(e) => setMedForm({ ...medForm, category_id: e.target.value })}
                  >
                    <option value="">-- Pilih Kategori --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Nama Obat & Dosis</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="Contoh: Paracetamol 500mg Tablet"
                    value={medForm.name}
                    onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div className="form-group">
                    <label className="form-label">Harga Satuan (Rp)</label>
                    <input
                      type="number"
                      min={100}
                      required
                      className="form-input"
                      placeholder="Contoh: 15000"
                      value={medForm.price}
                      onChange={(e) => setMedForm({ ...medForm, price: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Kode SKU / Barcode</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      placeholder="Contoh: MED-PCT-500"
                      value={medForm.SKU_code}
                      onChange={(e) => setMedForm({ ...medForm, SKU_code: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Status Ketersediaan</label>
                  <select
                    className="form-select"
                    value={medForm.status}
                    onChange={(e) => setMedForm({ ...medForm, status: e.target.value })}
                  >
                    <option value="in stock">In Stock (Tersedia untuk Dijual)</option>
                    <option value="out of stock">Out of Stock (Nonaktifkan)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.86rem", fontWeight: 600, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={medForm.is_non_prescription}
                      onChange={(e) => setMedForm({ ...medForm, is_non_prescription: e.target.checked })}
                    />
                    Obat Non-Resep (Bebas / Bebas Terbatas — tampil di katalog online)
                  </label>
                </div>

                <div className="form-group">
                  <label className="form-label">Foto Produk Obat (Upload File atau URL)</label>
                  <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                    <label
                      className="btn btn-secondary btn-sm"
                      style={{ cursor: uploadingImage ? "wait" : "pointer", margin: 0 }}
                    >
                      <Upload size={14} />
                      <span>{uploadingImage ? "Mengunggah..." : "Pilih File Foto"}</span>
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
                      style={{ flex: 1, minWidth: "180px" }}
                      placeholder="Atau tempel URL gambar (opsional)..."
                      value={medForm.image}
                      onChange={(e) => setMedForm({ ...medForm, image: e.target.value })}
                    />
                  </div>
                  {medForm.image && (
                    <div style={{ marginTop: "8px", display: "flex", alignItems: "center", gap: "10px", background: "var(--color-bg)", padding: "8px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                      <img
                        src={medForm.image}
                        alt="Preview Obat"
                        style={{ width: "44px", height: "44px", objectFit: "cover", borderRadius: "var(--radius-xs)", background: "#fff" }}
                      />
                      <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {medForm.image}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setMedForm({ ...medForm, image: "" })}
                      >
                        Hapus Foto
                      </button>
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label">Deskripsi & Aturan Pakai</label>
                  <textarea
                    rows={3}
                    className="form-textarea"
                    placeholder="Indikasi, kegunaan, petunjuk konsumsi, dan perhatian..."
                    value={medForm.desc}
                    onChange={(e) => setMedForm({ ...medForm, desc: e.target.value })}
                  />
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
                  {editingMedicine ? "Simpan Perubahan" : "Simpan Obat Baru"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: BATCH (FEFO) MANAGER */}
      {isBatchModalOpen && selectedMedForBatch && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: "700px" }}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: "1.1rem" }}>
                  Manajemen Kloter Batch FEFO
                </h3>
                <span style={{ fontSize: "0.85rem", color: "var(--color-primary)", fontWeight: 700 }}>
                  {selectedMedForBatch.name}
                </span>
              </div>
              <button 
                onClick={() => setIsBatchModalOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer" }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              {/* Form Tambah Batch Baru */}
              <div className="card" style={{ background: "var(--color-bg)", padding: "16px", marginBottom: "20px" }}>
                <h4 style={{ fontSize: "0.9rem", marginBottom: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Plus size={16} /> Tambah Kloter Stok Baru
                </h4>
                <form onSubmit={handleAddBatch} style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 1fr auto", gap: "8px", alignItems: "flex-end" }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.75rem" }}>Nomor Batch</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      placeholder="Nomor Kloter"
                      value={batchForm.batch_number}
                      onChange={(e) => setBatchForm({ ...batchForm, batch_number: e.target.value })}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.75rem" }}>Tgl Kadaluwarsa</label>
                    <input
                      type="date"
                      required
                      className="form-input"
                      value={batchForm.expiry_date}
                      onChange={(e) => setBatchForm({ ...batchForm, expiry_date: e.target.value })}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontSize: "0.75rem" }}>Stok (Unit)</label>
                    <input
                      type="number"
                      min={1}
                      required
                      className="form-input"
                      placeholder="Jml"
                      value={batchForm.stock}
                      onChange={(e) => setBatchForm({ ...batchForm, stock: e.target.value })}
                    />
                  </div>

                  <button type="submit" className="btn btn-primary" style={{ padding: "10px 14px" }}>
                    + Tambah
                  </button>
                </form>
              </div>

              {/* List Batches Sorted by FEFO */}
              <h4 style={{ fontSize: "0.9rem", marginBottom: "8px" }}>
                Urutan Penjualan FEFO (Kloter Terdekat Dijual Lebih Dulu):
              </h4>

              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Urutan FEFO</th>
                      <th>Nomor Batch</th>
                      <th>Tgl Kadaluwarsa</th>
                      <th>Sisa Stok</th>
                      <th>Status</th>
                      <th style={{ textAlign: "right" }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedMedForBatch.batches || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: "24px", color: "var(--color-text-muted)" }}>
                          Belum ada kloter stok untuk obat ini.
                        </td>
                      </tr>
                    ) : (
                      [...(selectedMedForBatch.batches || [])]
                        .sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date))
                        .map((b, idx) => {
                          const st = getExpiryStatus(b.expiry_date);
                          return (
                            <tr key={b.id}>
                              <td>
                                <span style={{ 
                                  fontSize: "0.72rem", 
                                  fontWeight: 700, 
                                  padding: "2px 7px", 
                                  borderRadius: "var(--radius-sm)",
                                  background: idx === 0 ? "var(--color-primary-light)" : "var(--color-bg)",
                                  color: idx === 0 ? "var(--color-primary)" : "var(--color-text-muted)",
                                  border: `1px solid ${idx === 0 ? "var(--color-primary-border)" : "var(--color-border)"}`
                                }}>
                                  {idx === 0 ? "Prioritas #1" : `Antrean #${idx + 1}`}
                                </span>
                              </td>
                              <td><code>{b.batch_number}</code></td>
                              <td>{new Date(b.expiry_date).toLocaleDateString("id-ID")}</td>
                              <td><strong>{b.stock} unit</strong></td>
                              <td>
                                <span className={`expiry-tag ${st.cls}`}>
                                  {st.label}
                                </span>
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <button 
                                  className="btn btn-sm btn-secondary" 
                                  onClick={() => handleDeleteBatch(b.id)}
                                  title="Hapus kloter ini"
                                  style={{ padding: "4px 8px" }}
                                >
                                  <Trash2 size={13} color="#ef4444" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary"
                onClick={() => setIsBatchModalOpen(false)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CATEGORY ADD / EDIT */}
      {isCatModalOpen && (
        <div className="modal-overlay">
          <div className="modal-container">
            <div className="modal-header">
              <h3 style={{ fontSize: "1.1rem" }}>
                {editingCategory ? `Edit Kategori: ${editingCategory.name}` : "Tambah Kategori Obat Baru"}
              </h3>
              <button 
                onClick={() => setIsCatModalOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer" }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveCategory}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Nama Kategori</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="Contoh: Vitamin & Suplemen"
                    value={catForm.name}
                    onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Deskripsi</label>
                  <textarea
                    rows={2}
                    className="form-textarea"
                    placeholder="Deskripsi kategori obat..."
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
