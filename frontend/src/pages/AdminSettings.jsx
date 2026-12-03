import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { AdminDateFilterBar } from "../components/AdminDateFilterBar";
import { matchesDateFilter } from "../utils/dateFilter";
import {
  SlidersHorizontal,
  Users,
  ScrollText,
  Truck,
  CheckCircle2,
  AlertCircle,
  Save,
  Plus,
  RefreshCw,
  Search,
  Building2,
  Coins,
  KeyRound,
  Lock,
} from "lucide-react";

const BATCH_STATUS_MAP = {
  collecting: { label: "Mengumpulkan", cls: "badge-admin" },
  ready: { label: "Siap Antar", cls: "badge-user" },
  waiting_courier: { label: "Menunggu Kurir", cls: "badge-danger" },
  dispatching: { label: "Sedang Dikirim", cls: "badge-kurir" },
  done: { label: "Selesai", cls: "badge-user" },
};

export const AdminSettings = ({ initialTab = "settings" }) => {
  const { confirm, prompt, showToast } = useDialog();
  const [activeTab, setActiveTab] = useState(initialTab); // 'settings' | 'users' | 'activity' | 'batches' | 'security'

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // Admin Change Password State
  const [pwdForm, setPwdForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState({ type: "", text: "" });

  // Settings State
  const [settings, setSettings] = useState({});
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState({ type: "", text: "" });

  // Users State
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("");
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    name: "",
    email: "",
    password: "",
    phone: "",
    role: "kurir",
    license_plate: "",
    address: "",
  });
  const [userSaving, setUserSaving] = useState(false);

  // Activity Logs State
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logFilterAction, setLogFilterAction] = useState("");
  const [logDatePreset, setLogDatePreset] = useState("today");
  const [logCustomDate, setLogCustomDate] = useState("");

  // Delivery Batches State
  const [batches, setBatches] = useState([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [batchDatePreset, setBatchDatePreset] = useState("today");
  const [batchCustomDate, setBatchCustomDate] = useState("");

  // Load Settings
  const fetchSettings = async () => {
    try {
      setSettingsLoading(true);
      const res = await api.getAllSettingsAdmin();
      if (Array.isArray(res?.data)) {
        const map = {};
        res.data.forEach((s) => {
          map[s.setting_key] = s.setting_value;
        });
        setSettings(map);
      }
    } catch (err) {
      setSettingsFeedback({ type: "error", text: err.message || "Gagal memuat pengaturan apotek." });
    } finally {
      setSettingsLoading(false);
    }
  };

  // Load Users
  const fetchUsers = async () => {
    try {
      setUsersLoading(true);
      const params = {};
      if (userRoleFilter) params.role = userRoleFilter;
      if (userSearch) params.search = userSearch;
      const res = await api.getAllUsers(params);
      if (res?.data && Array.isArray(res.data)) {
        setUsers(res.data);
      }
    } catch (err) {
      console.error("Gagal memuat staf:", err);
    } finally {
      setUsersLoading(false);
    }
  };

  // Load Activity Logs
  const fetchLogs = async () => {
    try {
      setLogsLoading(true);
      const params = { limit: 50 };
      if (logFilterAction) params.action = logFilterAction;
      const res = await api.getActivityLogs(params);
      if (res?.data && Array.isArray(res.data)) {
        setLogs(res.data);
      }
    } catch (err) {
      console.error("Gagal memuat audit log:", err);
    } finally {
      setLogsLoading(false);
    }
  };

  // Load Delivery Batches
  const fetchBatches = async () => {
    try {
      setBatchesLoading(true);
      const res = await api.getDeliveryBatches();
      if (res?.data && Array.isArray(res.data)) {
        setBatches(res.data);
      }
    } catch (err) {
      console.error("Gagal memuat gelombang kurir:", err);
    } finally {
      setBatchesLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "settings") fetchSettings();
    if (activeTab === "users") fetchUsers();
    if (activeTab === "activity") fetchLogs();
    if (activeTab === "batches") fetchBatches();
  }, [activeTab]);

  // Handle Setting Save
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      setSettingsSaving(true);
      setSettingsFeedback({ type: "", text: "" });

      const keysToSave = [
        "sipa_number",
        "operational_hours",
        "store_phone",
        "store_address",
        "apotek_latitude",
        "apotek_longitude",
        "shipping_cost_default",
        "free_shipping_min_order",
        "delivery_batch_max_quota",
        "delivery_dispatch_min_packets",
        "delivery_wave_wait_minutes",
        "shift_1_start",
        "shift_1_end",
        "shift_2_start",
        "shift_2_end",
        "shift_1_enabled",
        "shift_2_enabled",
        "order_cutoff_time",
        "cod_max_amount",
        "max_delivery_distance_km",
        "midtrans_payment_deadline_minutes",
      ];

      const payload = {};
      for (const key of keysToSave) {
        if (settings[key] !== undefined) {
          payload[key] = String(settings[key]);
        }
      }
      await api.updateSettings(payload);

      setSettingsFeedback({
        type: "success",
        text: "Semua konfigurasi operasional gerai berhasil diperbarui.",
      });
      await fetchSettings();
    } catch (err) {
      setSettingsFeedback({
        type: "error",
        text: err.message || "Gagal memperbarui pengaturan gerai.",
      });
    } finally {
      setSettingsSaving(false);
    }
  };

  // Handle Admin Change Password
  const handleChangeAdminPassword = async (e) => {
    e.preventDefault();
    setPwdFeedback({ type: "", text: "" });
    if (pwdForm.new_password.length < 6) {
      setPwdFeedback({ type: "error", text: "Kata sandi baru minimal 6 karakter." });
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      setPwdFeedback({ type: "error", text: "Konfirmasi kata sandi baru tidak cocok." });
      return;
    }
    try {
      setPwdSaving(true);
      await api.changePassword({
        current_password: pwdForm.current_password,
        new_password: pwdForm.new_password,
      });
      setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
      setPwdFeedback({ type: "success", text: "Kata sandi akun Admin berhasil diperbarui." });
      showToast("Kata sandi akun Admin berhasil diperbarui.", "success");
    } catch (err) {
      setPwdFeedback({
        type: "error",
        text: err.message || "Gagal memperbarui kata sandi Admin.",
      });
    } finally {
      setPwdSaving(false);
    }
  };

  // Handle Create User
  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      setUserSaving(true);
      await api.createUserByAdmin(newUserForm);
      setShowAddUserModal(false);
      setNewUserForm({
        name: "",
        email: "",
        password: "",
        phone: "",
        role: "kurir",
        license_plate: "",
        address: "",
      });
      await fetchUsers();
      showToast("Akun Kurir Internal baru berhasil didaftarkan.", "success");
    } catch (err) {
      showToast(err.message || "Gagal mendaftarkan akun kurir baru.", "error");
    } finally {
      setUserSaving(false);
    }
  };

  // Handle Edit Kurir Internal (Nama, WA, Plat Motor - AD-A07)
  const handleEditCourier = async (u) => {
    const result = await prompt({
      title: `Ubah Data Kurir: ${u.name || ""}`,
      message: "Perbarui identitas dan nomor plat kendaraan kurir internal.",
      fields: [
        { name: "name", label: "Nama Kurir *", defaultValue: u.name || "", required: true },
        { name: "phone", label: "Nomor WhatsApp Kurir", defaultValue: u.phone || "", placeholder: "08xxxxxxxxxx" },
        { name: "license_plate", label: "Nomor Plat Motor", defaultValue: u.license_plate || "", placeholder: "Contoh: KH 4218 FA" },
      ],
      confirmText: "Simpan Perubahan",
    });
    if (!result) return;
    try {
      await api.updateUserByAdmin(u.id, {
        name: String(result.name || "").trim() || u.name,
        phone: String(result.phone || "").trim(),
        license_plate: String(result.license_plate || "").trim(),
      });
      await fetchUsers();
      showToast("Data kurir internal berhasil diperbarui.", "success");
    } catch (err) {
      showToast(err.message || "Gagal memperbarui data kurir.", "error");
    }
  };

  const handleToggleUserActive = async (u) => {
    const nextActive = u.is_active === false;
    const ok = await confirm({
      title: `${nextActive ? "Aktifkan Kembali" : "Nonaktifkan"} Akun?`,
      message: `${nextActive ? "Aktifkan kembali" : "Nonaktifkan"} akun "${u.name}"?`,
      confirmText: nextActive ? "Ya, Aktifkan" : "Ya, Nonaktifkan",
      variant: nextActive ? "primary" : "danger",
    });
    if (!ok) return;
    try {
      await api.updateUserByAdmin(u.id, { is_active: nextActive });
      await fetchUsers();
      showToast(`Akun "${u.name}" berhasil diperbarui.`, "success");
    } catch (err) {
      showToast(err.message || "Gagal memperbarui status aktif pengguna.", "error");
    }
  };

  const handleToggleCodBlock = async (u) => {
    const nextBlocked = !Boolean(u.cod_blocked);
    const ok = await confirm({
      title: `${nextBlocked ? "Blokir Fitur COD" : "Buka Blokir COD"}?`,
      message: `${nextBlocked ? "Blokir fitur COD" : "Buka blokir COD"} untuk Pelanggan "${u.name}"?`,
      confirmText: nextBlocked ? "Ya, Blokir COD" : "Ya, Buka Blokir",
      variant: nextBlocked ? "danger" : "primary",
    });
    if (!ok) return;
    try {
      await api.updateUserByAdmin(u.id, { cod_blocked: nextBlocked });
      await fetchUsers();
      showToast(`Status COD "${u.name}" berhasil diperbarui.`, "success");
    } catch (err) {
      showToast(err.message || "Gagal memperbarui status COD pelanggan.", "error");
    }
  };

  const handlePrintActivityLogs = () => {
    const printableLogs = logs.filter((l) =>
      matchesDateFilter(l.createdAt, logDatePreset, logCustomDate)
    );
    const rowsHtml = printableLogs
      .map(
        (l) => `
      <tr>
        <td>${formatDateTime(l.createdAt)}</td>
        <td>${l.admin?.name || `Admin #${l.admin_id || "-"}`}</td>
        <td>${l.action}</td>
        <td>${l.description || "-"}</td>
      </tr>`
      )
      .join("");
    const win = window.open("", "_blank", "width=900,height=640");
    if (!win) return;
    win.document.write(`<html><head><title>Riwayat Aktivitas - Apotek Hadinata</title><style>body{font-family:Arial,sans-serif;padding:24px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;text-align:left}th{background:#f1f5f9}</style></head><body><h2>Riwayat Aktivitas Sistem Apotek Hadinata</h2><p>Dicetak: ${new Date().toLocaleString("id-ID")}</p><table><thead><tr><th>Waktu</th><th>Admin</th><th>Aksi</th><th>Keterangan</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="4">Tidak ada log.</td></tr>'}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  // Handle Reset Password Kurir Internal (AD-A07)
  const handleResetCourierPassword = async (userId, userName) => {
    const newPass = await prompt({
      title: `Reset Kata Sandi: ${userName}`,
      message: "Masukkan kata sandi baru untuk Kurir Internal ini (minimal 6 karakter).",
      inputType: "password",
      placeholder: "Minimal 6 karakter",
      confirmText: "Reset Kata Sandi",
    });
    if (newPass === null) return;
    if (newPass.trim().length < 6) {
      showToast("Kata sandi baru minimal 6 karakter.", "warning");
      return;
    }
    try {
      const res = await api.resetCourierPassword(userId, newPass.trim());
      showToast(res?.message || `Kata sandi ${userName} berhasil direset.`, "success");
    } catch (err) {
      showToast(err.message || "Gagal mereset kata sandi kurir.", "error");
    }
  };

  const formatDateTime = (isoStr) => {
    if (!isoStr) return "-";
    const d = new Date(isoStr);
    return d.toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  const filteredBatches = batches.filter((b) =>
    matchesDateFilter(b.delivery_date || b.createdAt, batchDatePreset, batchCustomDate)
  );
  const filteredLogs = logs.filter((l) =>
    matchesDateFilter(l.createdAt, logDatePreset, logCustomDate)
  );

  return (
    <div className="animate-fade-in">
      {/* Unified Sub-Tabs + Contextual Action */}
      <div className="admin-page-bar" style={{ marginBottom: "16px" }}>
        <div className="admin-subtabs" style={{ marginBottom: 0, flex: 1 }}>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "settings" ? "is-active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <SlidersHorizontal size={15} strokeWidth={1.6} /> Operasional &amp; Ongkir
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "users" ? "is-active" : ""}`}
            onClick={() => setActiveTab("users")}
          >
            <Users size={15} strokeWidth={1.6} /> Kurir &amp; Akun
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "batches" ? "is-active" : ""}`}
            onClick={() => setActiveTab("batches")}
          >
            <Truck size={15} strokeWidth={1.6} /> Jadwal Shift
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "activity" ? "is-active" : ""}`}
            onClick={() => setActiveTab("activity")}
          >
            <ScrollText size={15} strokeWidth={1.6} /> Riwayat Aktivitas
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${activeTab === "security" ? "is-active" : ""}`}
            onClick={() => {
              setPwdFeedback({ type: "", text: "" });
              setActiveTab("security");
            }}
          >
            <KeyRound size={15} strokeWidth={1.6} /> Ubah Sandi
          </button>
        </div>

        <div className="admin-page-bar-right">
          {activeTab === "settings" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={fetchSettings} disabled={settingsLoading}>
              <RefreshCw size={14} strokeWidth={1.6} /> Segarkan
            </button>
          )}
          {activeTab === "users" && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAddUserModal(true)}>
              <Plus size={14} strokeWidth={1.6} /> Tambah Kurir
            </button>
          )}
          {activeTab === "activity" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={fetchLogs} disabled={logsLoading}>
              <RefreshCw size={14} strokeWidth={1.6} /> Segarkan Log
            </button>
          )}
          {activeTab === "batches" && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={fetchBatches} disabled={batchesLoading}>
              <RefreshCw size={14} strokeWidth={1.6} /> Segarkan Shift
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: SYSTEM SETTINGS */}
      {activeTab === "settings" && (
        <div className="card" style={{ padding: "28px" }}>
          {settingsFeedback.text && (
            <div
              className={`alert alert-${settingsFeedback.type === "error" ? "danger" : "success"}`}
              style={{ marginBottom: "20px" }}
            >
              {settingsFeedback.type === "error" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
              <span>{settingsFeedback.text}</span>
            </div>
          )}

          {settingsLoading ? (
            <div style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat parameter apotek...</p>
            </div>
          ) : (
            <form onSubmit={handleSaveSettings}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "20px", marginBottom: "24px" }}>
                <div>
                  <h3 style={{ fontSize: "1.1rem", marginBottom: "14px", display: "flex", alignItems: "center", gap: "8px" }}>
                    <Building2 size={18} color="var(--color-primary)" />
                    Legalitas & Kontak Gerai
                  </h3>

                  <div className="form-group">
                    <label className="form-label">Nomor Registrasi Izin Apotek (SIPA) *</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      value={settings.sipa_number || ""}
                      onChange={(e) => setSettings({ ...settings, sipa_number: e.target.value })}
                      placeholder="464/SIPA-120/2026"
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Jam Operasional Layanan Pengantaran *</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      value={settings.operational_hours || ""}
                      onChange={(e) => setSettings({ ...settings, operational_hours: e.target.value })}
                      placeholder="Shift 1: 07.00 - 11.00 | Shift 2: 13.00 - 16.30 WIB"
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Nomor Telepon / WhatsApp CS Resmi *</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      value={settings.store_phone || ""}
                      onChange={(e) => setSettings({ ...settings, store_phone: e.target.value })}
                      placeholder="+62 812-7878-5387"
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Alamat Fisik Gerai Farmasi *</label>
                    <textarea
                      rows={3}
                      required
                      className="form-textarea"
                      value={settings.store_address || ""}
                      onChange={(e) => setSettings({ ...settings, store_address: e.target.value })}
                      placeholder="Jl. Jenderal Sudirman No. 12, Sampit, Kotawaringin Timur"
                    />
                  </div>
                </div>

                <div>
                  <h3 style={{ fontSize: "1.1rem", marginBottom: "14px", display: "flex", alignItems: "center", gap: "8px" }}>
                    <Coins size={18} color="var(--color-primary)" />
                    Tarif Logistik &amp; Geolocation
                  </h3>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div className="form-group">
                      <label className="form-label">Tarif Dasar Ongkir (Rp) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        step={500}
                        className="form-input"
                        value={settings.shipping_base_fee ?? settings.shipping_cost_default ?? "8000"}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            shipping_base_fee: e.target.value,
                            shipping_cost_default: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Jarak Dasar (KM) *</label>
                      <input
                        type="number"
                        required
                        min={1}
                        step={0.5}
                        className="form-input"
                        value={settings.shipping_base_distance_km || "3"}
                        onChange={(e) => setSettings({ ...settings, shipping_base_distance_km: e.target.value })}
                      />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div className="form-group">
                      <label className="form-label">Tarif Tambahan / KM (Rp) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        step={500}
                        className="form-input"
                        value={settings.shipping_per_km_fee || "2500"}
                        onChange={(e) => setSettings({ ...settings, shipping_per_km_fee: e.target.value })}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Batas Jarak Maks. (KM) *</label>
                      <input
                        type="number"
                        required
                        min={1}
                        step={1}
                        className="form-input"
                        value={settings.max_delivery_distance_km || "25"}
                        onChange={(e) => setSettings({ ...settings, max_delivery_distance_km: e.target.value })}
                      />
                    </div>
                  </div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block", marginTop: "-8px", marginBottom: "14px" }}>
                    Jarak dihitung otomatis mengikuti rute jalan raya (OSRM OpenStreetMap, fallback faktor kelok 1,35×).
                  </span>

                  <div className="form-group">
                    <label className="form-label">Ambang Belanja Bebas Ongkir (Rupiah) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      step={10000}
                      className="form-input"
                      value={settings.free_shipping_min_order || "150000"}
                      onChange={(e) => setSettings({ ...settings, free_shipping_min_order: e.target.value })}
                    />
                    <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                      Pesanan mencapai nominal ini otomatis mendapatkan fasilitas gratis ongkir.
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "16px" }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Latitude Gerai *</label>
                      <input
                        type="text"
                        required
                        className="form-input"
                        value={settings.apotek_latitude || "-2.5332"}
                        onChange={(e) => setSettings({ ...settings, apotek_latitude: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Longitude Gerai *</label>
                      <input
                        type="text"
                        required
                        className="form-input"
                        value={settings.apotek_longitude || "112.9561"}
                        onChange={(e) => setSettings({ ...settings, apotek_longitude: e.target.value })}
                      />
                    </div>
                  </div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", display: "block", marginTop: "6px" }}>
                    Koordinat Sampit untuk kalkulasi rute terdekat (`route_order`) kurir via rumus Haversine.
                  </span>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "14px" }}>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Kuota Pesanan per Shift (Bawaan 10) *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        className="form-input"
                        value={settings.delivery_batch_max_quota || "10"}
                        onChange={(e) => setSettings({ ...settings, delivery_batch_max_quota: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Timer Tunggu Kumpul (Menit) *</label>
                      <input
                        type="number"
                        min={1}
                        required
                        className="form-input"
                        value={settings.delivery_wave_wait_minutes || "30"}
                        onChange={(e) => setSettings({ ...settings, delivery_wave_wait_minutes: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Shift 1 (Mulai – Tutup)</label>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <input
                          type="text"
                          className="form-input"
                          value={settings.shift_1_start || "07:00"}
                          onChange={(e) => setSettings({ ...settings, shift_1_start: e.target.value })}
                        />
                        <input
                          type="text"
                          className="form-input"
                          value={settings.shift_1_end || "11:00"}
                          onChange={(e) => setSettings({ ...settings, shift_1_end: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Shift 2 (Mulai – Tutup)</label>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <input
                          type="text"
                          className="form-input"
                          value={settings.shift_2_start || "13:00"}
                          onChange={(e) => setSettings({ ...settings, shift_2_start: e.target.value })}
                        />
                        <input
                          type="text"
                          className="form-input"
                          value={settings.shift_2_end || "16:30"}
                          onChange={(e) => setSettings({ ...settings, shift_2_end: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Status Shift 1</label>
                      <select
                        className="form-input"
                        value={settings.shift_1_enabled || "true"}
                        onChange={(e) => setSettings({ ...settings, shift_1_enabled: e.target.value })}
                      >
                        <option value="true">Buka (Aktif)</option>
                        <option value="false">Tutup Sementara</option>
                      </select>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Status Shift 2</label>
                      <select
                        className="form-input"
                        value={settings.shift_2_enabled || "true"}
                        onChange={(e) => setSettings({ ...settings, shift_2_enabled: e.target.value })}
                      >
                        <option value="true">Buka (Aktif)</option>
                        <option value="false">Tutup Sementara</option>
                      </select>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Batas Terima Pesanan Online</label>
                      <input
                        type="text"
                        className="form-input"
                        value={settings.order_cutoff_time || "16:00"}
                        onChange={(e) => setSettings({ ...settings, order_cutoff_time: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Batas Maksimal COD (Rupiah)</label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        className="form-input"
                        value={settings.cod_max_amount || "200000"}
                        onChange={(e) => setSettings({ ...settings, cod_max_amount: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0, gridColumn: "1 / -1" }}>
                      <label className="form-label">Batas Bayar Midtrans (Menit) *</label>
                      <input
                        type="number"
                        min={5}
                        required
                        className="form-input"
                        value={settings.midtrans_payment_deadline_minutes || "30"}
                        onChange={(e) =>
                          setSettings({ ...settings, midtrans_payment_deadline_minutes: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ paddingTop: "18px", borderTop: "1px solid var(--color-border)", display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="btn btn-primary" disabled={settingsSaving}>
                  <Save size={16} />
                  {settingsSaving ? "Menyimpan Perubahan..." : "Simpan Pengaturan Apotek"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: USER & STAFF MANAGEMENT */}
      {activeTab === "users" && (
        <div className="card" style={{ padding: "20px" }}>
          {/* Filter Bar */}
          <div style={{ display: "flex", gap: "12px", marginBottom: "18px", flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ position: "relative", flex: 1, minWidth: "220px" }}>
              <input
                type="text"
                className="form-input"
                placeholder="Cari nama atau email akun..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchUsers()}
              />
            </div>
            <select
              className="form-input"
              style={{ width: "160px" }}
              value={userRoleFilter}
              onChange={(e) => {
                setUserRoleFilter(e.target.value);
              }}
            >
              <option value="">Semua Peran</option>
              <option value="admin">Admin</option>
              <option value="kurir">Kurir Internal</option>
              <option value="user">Pelanggan</option>
            </select>
            <button className="btn btn-secondary btn-sm" onClick={fetchUsers}>
              <Search size={14} /> Filter
            </button>
          </div>

          {usersLoading ? (
            <div style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat daftar akun...</p>
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Nama & Email</th>
                    <th>No. Telepon</th>
                    <th>Plat Motor / Alamat</th>
                    <th>Peran & Status</th>
                    <th>Kelola Akun</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}>#{u.id}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{u.name}</div>
                        <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>{u.email}</div>
                      </td>
                      <td style={{ fontSize: "0.85rem" }}>{u.phone || "-"}</td>
                      <td style={{ fontSize: "0.82rem", maxWidth: "220px" }}>
                        {u.role === "kurir" && (
                          <div style={{ fontWeight: 700, color: "var(--color-primary)" }}>
                            Plat: {u.license_plate || "-"}
                          </div>
                        )}
                        <div>{u.address || "-"}</div>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px", alignItems: "flex-start" }}>
                          <span
                            className={`badge ${
                              u.role === "admin"
                                ? "badge-admin"
                                : u.role === "kurir"
                                ? "badge-kurir"
                                : "badge-user"
                            }`}
                          >
                            {u.role === "admin" ? "Admin" : u.role === "kurir" ? "Kurir" : "Pelanggan"}
                          </span>
                          <span className={`badge ${u.is_active === false ? "badge-danger" : "badge-user"}`} style={{ fontSize: "0.68rem" }}>
                            {u.is_active === false ? "Nonaktif" : "Aktif"}
                          </span>
                          {u.role === "user" && u.cod_blocked && (
                            <span className="badge badge-danger" style={{ fontSize: "0.68rem" }}>
                              COD Diblokir
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                          {u.role === "kurir" && (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                                onClick={() => handleEditCourier(u)}
                              >
                                Ubah Data
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                                onClick={() => handleResetCourierPassword(u.id, u.name)}
                              >
                                Reset Sandi
                              </button>
                            </>
                          )}
                          {u.role === "user" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                              onClick={() => handleToggleCodBlock(u)}
                            >
                              {u.cod_blocked ? "Buka COD" : "Blokir COD"}
                            </button>
                          )}
                          {u.role !== "admin" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{
                                fontSize: "0.75rem",
                                padding: "4px 8px",
                                color: u.is_active === false ? "var(--color-primary)" : "var(--color-danger)",
                              }}
                              onClick={() => handleToggleUserActive(u)}
                            >
                              {u.is_active === false ? "Aktifkan" : "Nonaktifkan"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: COURIER DELIVERY BATCHES */}
      {activeTab === "batches" && (
        <div>
          <div className="admin-toolbar">
            <AdminDateFilterBar
              preset={batchDatePreset}
              customDate={batchCustomDate}
              onPresetChange={(p) => {
                setBatchDatePreset(p);
                if (p !== "date") setBatchCustomDate("");
              }}
              onDateChange={(val) => {
                setBatchDatePreset("date");
                setBatchCustomDate(val);
              }}
            />
            <span style={{ fontSize: "0.8rem", color: "#6b7280", fontVariantNumeric: "tabular-nums" }}>
              {filteredBatches.length} kloter shift tercatat
            </span>
          </div>

          {batchesLoading ? (
            <div className="card" style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat jadwal pengantaran kurir...</p>
            </div>
          ) : filteredBatches.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
              Tidak ada antrean shift pengantaran pada tanggal ini.
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Tanggal</th>
                    <th>Shift &amp; Kloter</th>
                    <th>Status Antrean</th>
                    <th>Pemicu</th>
                    <th>Kapasitas / Paket</th>
                    <th>Dibuat Pada</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.map((b) => {
                    const st = BATCH_STATUS_MAP[b.status] || { label: b.status || "Mengumpulkan", cls: "badge-kurir" };
                    return (
                      <tr key={b.id}>
                        <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>#{b.id}</td>
                        <td>{b.delivery_date}</td>
                        <td>
                          <span className={`badge ${b.batch_number === 1 ? "badge-kurir" : "badge-admin"}`}>
                            Shift {b.batch_number} ({b.start_time || "07:00"}–{b.end_time || "11:00"}) • Kloter #{b.wave_number || 1}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${st.cls}`}>{st.label}</span>
                        </td>
                        <td style={{ fontSize: "0.8rem", color: "#4b5563" }}>{b.dispatch_trigger || "-"}</td>
                        <td style={{ fontWeight: 600 }}>
                          {b.shippings?.length || 0} / {b.capacity || 10} paket
                        </td>
                        <td style={{ fontSize: "0.8rem", color: "#6b7280" }}>
                          {formatDateTime(b.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AUDIT ACTIVITY LOGS */}
      {activeTab === "activity" && (
        <div>
          {/* Daily & Action Filter Bar */}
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
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              <select
                className="form-input"
                style={{ width: "220px" }}
                value={logFilterAction}
                onChange={(e) => {
                  setLogFilterAction(e.target.value);
                }}
              >
                <option value="">Semua Jenis Aksi</option>
                <option value="UPDATE_ORDER_STATUS">Perubahan Status Pesanan</option>
                <option value="CREATE_MEDICINE">Tambah Obat</option>
                <option value="UPDATE_MEDICINE">Ubah Data Obat</option>
                <option value="DELETE_MEDICINE">Hapus Obat</option>
                <option value="ADD_MEDICINE_BATCH">Penerimaan Kloter Obat</option>
                <option value="UPDATE_MEDICINE_BATCH">Koreksi Kloter Obat</option>
                <option value="DELETE_MEDICINE_BATCH">Hapus Kloter Obat</option>
                <option value="UPDATE_SYSTEM_SETTINGS">Pembaruan Pengaturan</option>
                <option value="CREATE_COURIER_ACCOUNT">Pendaftaran Kurir Internal</option>
                <option value="RESET_COURIER_PASSWORD">Reset Kata Sandi Kurir</option>
                <option value="PULL_EXPIRED_BATCH">Penarikan Kloter Kedaluwarsa</option>
                <option value="CONFIRM_FAILED_RETURN">Konfirmasi Paket Gagal Kembali</option>
                <option value="UPDATE_USER_BY_ADMIN">Perubahan Data / Status Akun</option>
                <option value="UPDATE_USER_ROLE">Perubahan Peran Akun</option>
                <option value="SYSTEM_INITIALIZE">Inisialisasi Sistem</option>
              </select>
              <button type="button" className="btn btn-secondary btn-sm" onClick={fetchLogs}>
                <RefreshCw size={14} /> Terapkan
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handlePrintActivityLogs}>
                Cetak Log
              </button>
            </div>
          </div>

          {logsLoading ? (
            <div className="card" style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat rekam jejak aktivitas...</p>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
              Tidak ada log aktivitas pada filter tanggal ini.
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Petugas / Admin</th>
                    <th>Aksi</th>
                    <th>Keterangan Aktivitas</th>
                    <th>Entitas Terkait</th>
                    <th>IP Address</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ fontSize: "0.78rem", fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td style={{ fontWeight: 600, fontSize: "0.85rem" }}>
                        {log.admin?.name || `Admin #${log.admin_id || "-"}`}
                      </td>
                      <td>
                        <span className="badge badge-admin" style={{ fontSize: "0.7rem", fontFamily: "var(--font-mono)" }}>
                          {log.action}
                        </span>
                      </td>
                      <td style={{ fontSize: "0.84rem", maxWidth: "340px" }}>
                        {log.description}
                      </td>
                      <td style={{ fontSize: "0.78rem", fontFamily: "var(--font-mono)", color: "var(--color-text-muted)" }}>
                        {log.entity_type ? `${log.entity_type} #${log.entity_id || ""}` : "-"}
                      </td>
                      <td style={{ fontSize: "0.76rem", fontFamily: "var(--font-mono)", color: "var(--color-text-muted)" }}>
                        {log.ip_address || "127.0.0.1"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: KEAMANAN AKUN ADMIN (UBAH KATA SANDI) */}
      {activeTab === "security" && (
        <div className="card" style={{ padding: "28px", maxWidth: "560px" }}>
          <h3 style={{ fontSize: "1.15rem", marginBottom: "6px", display: "flex", alignItems: "center", gap: "8px" }}>
            <Lock size={18} color="var(--color-primary)" />
            Ubah Kata Sandi Akun Admin
          </h3>
          <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem", marginBottom: "20px" }}>
            Perbarui kata sandi akun Administrator Apotek Hadinata secara berkala untuk menjaga keamanan panel operasional.
          </p>

          {pwdFeedback.text && (
            <div
              className={`alert alert-${pwdFeedback.type === "error" ? "danger" : "success"}`}
              style={{ marginBottom: "18px" }}
            >
              {pwdFeedback.type === "error" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
              <span>{pwdFeedback.text}</span>
            </div>
          )}

          <form onSubmit={handleChangeAdminPassword}>
            <div className="form-group">
              <label className="form-label">Kata Sandi Saat Ini *</label>
              <input
                type="password"
                required
                className="form-input"
                placeholder="Masukkan kata sandi Admin saat ini"
                value={pwdForm.current_password}
                onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Kata Sandi Baru * (Min. 6 Karakter)</label>
              <input
                type="password"
                required
                minLength={6}
                className="form-input"
                placeholder="Masukkan kata sandi baru"
                value={pwdForm.new_password}
                onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Konfirmasi Kata Sandi Baru *</label>
              <input
                type="password"
                required
                minLength={6}
                className="form-input"
                placeholder="Ketik ulang kata sandi baru"
                value={pwdForm.confirm_password}
                onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "20px" }}>
              <button type="submit" className="btn btn-primary" disabled={pwdSaving}>
                <KeyRound size={15} />
                {pwdSaving ? "Memperbarui..." : "Simpan Kata Sandi Baru"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: TAMBAH KURIR INTERNAL BARU */}
      {showAddUserModal && (
        <div className="modal-overlay" onClick={() => setShowAddUserModal(false)}>
          <div className="modal-container" style={{ maxWidth: "480px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ fontSize: "1.05rem" }}>Pendaftaran Kurir Internal Baru</h3>
            </div>
            <form onSubmit={handleCreateUser}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Nama Lengkap *</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="Nama kurir internal apotek"
                    value={newUserForm.name}
                    onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Email Login *</label>
                  <input
                    type="email"
                    required
                    className="form-input"
                    placeholder="nama@apotekhadinata.com"
                    value={newUserForm.email}
                    onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Password Sementara * (Min. 6 Karakter)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    className="form-input"
                    placeholder="password123"
                    value={newUserForm.password}
                    onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                  <div className="form-group">
                    <label className="form-label">Nomor Telepon / WA</label>
                    <input
                      type="tel"
                      className="form-input"
                      placeholder="08xxxxxxxxxx"
                      value={newUserForm.phone}
                      onChange={(e) => setNewUserForm({ ...newUserForm, phone: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Peran Akun *</label>
                    <select
                      className="form-input"
                      value={newUserForm.role}
                      onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
                    >
                      <option value="kurir">Kurir Internal</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Nomor Plat Motor Kurir</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Contoh: KH 4218 FA"
                    value={newUserForm.license_plate}
                    onChange={(e) => setNewUserForm({ ...newUserForm, license_plate: e.target.value })}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Alamat / Pool Penugasan</label>
                  <textarea
                    rows={2}
                    className="form-textarea"
                    placeholder="Alamat domisili atau pool logistik..."
                    value={newUserForm.address}
                    onChange={(e) => setNewUserForm({ ...newUserForm, address: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowAddUserModal(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={userSaving}>
                  {userSaving ? "Mendaftarkan..." : "Daftarkan Kurir"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

