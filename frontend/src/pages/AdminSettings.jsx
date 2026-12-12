import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { AdminDateFilterBar } from "../components/AdminDateFilterBar";
import { Pagination } from "../components/Pagination";
import { SelectDropdown } from "../components/SelectDropdown";
import { paginateList } from "../utils/paginate";
import { matchesDateFilter } from "../utils/dateFilter";
import {
  sanitizePhone,
  sanitizePersonName,
  sanitizeLicensePlate,
  sanitizeSipa,
  isValidPhone,
  isValidPersonName,
  isValidLicensePlate,
  isValidSipa,
  isValidEmail,
} from "../utils/inputSanitizers";
import {
  CheckCircle2,
  AlertCircle,
  Save,
  Plus,
  Building2,
  Coins,
  KeyRound,
  Lock,
  X,
} from "lucide-react";

const BATCH_STATUS_MAP = {
  collecting: { label: "Mengumpulkan", cls: "badge-admin" },
  ready: { label: "Siap Antar", cls: "badge-user" },
  waiting_courier: { label: "Menunggu Kurir", cls: "badge-danger" },
  dispatching: { label: "Sedang Dikirim", cls: "badge-kurir" },
  done: { label: "Selesai", cls: "badge-user" },
};

const ACTIVITY_ACTION_LABELS = {
  UPDATE_ORDER_STATUS: "Ubah Status Pesanan",
  CREATE_MEDICINE: "Tambah Produk",
  UPDATE_MEDICINE: "Ubah Produk",
  DELETE_MEDICINE: "Hapus Produk",
  ADD_MEDICINE_BATCH: "Stok Masuk",
  UPDATE_MEDICINE_BATCH: "Koreksi Stok",
  DELETE_MEDICINE_BATCH: "Hapus Data Stok",
  PULL_EXPIRED_BATCH: "Tarik Stok Kedaluwarsa",
  UPDATE_SYSTEM_SETTINGS: "Ubah Pengaturan",
  CREATE_COURIER_ACCOUNT: "Daftar Kurir Baru",
  RESET_COURIER_PASSWORD: "Reset Sandi Kurir",
  CONFIRM_FAILED_RETURN: "Paket Gagal Kembali",
  UPDATE_USER_BY_ADMIN: "Ubah Data Akun",
  UPDATE_USER_ROLE: "Ubah Peran Akun",
  SYSTEM_INITIALIZE: "Pengaturan Awal",
};

const ACTIVITY_ENTITY_LABELS = {
  SystemSetting: "Pengaturan Gerai",
  MedicineBatch: "Stok Produk",
  Medicine: "Katalog Produk",
  Order: "Pesanan",
  User: "Akun & Kurir",
  Category: "Kategori",
};

const SETTING_KEY_LABELS = {
  shipping_base_fee: { label: "Tarif Dasar Ongkir", fmt: "rp" },
  shipping_cost_default: { label: "Tarif Dasar Ongkir", fmt: "rp" },
  shipping_base_distance_km: { label: "Jarak Dasar", fmt: "km" },
  shipping_per_km_fee: { label: "Tarif Tambahan / KM", fmt: "rp" },
  max_delivery_distance_km: { label: "Batas Jarak Maksimal", fmt: "km" },
  free_shipping_min_order: { label: "Minimal Bebas Ongkir", fmt: "rp" },
  delivery_batch_max_quota: { label: "Kuota Pesanan / Shift", fmt: "pesanan" },
  delivery_dispatch_min_packets: { label: "Minimal Paket Berangkat", fmt: "paket" },
  delivery_wave_wait_minutes: { label: "Waktu Tunggu Shift", fmt: "menit" },
  shift_1_start: { label: "Shift 1 Mulai", fmt: "raw" },
  shift_1_end: { label: "Shift 1 Tutup", fmt: "raw" },
  shift_2_start: { label: "Shift 2 Mulai", fmt: "raw" },
  shift_2_end: { label: "Shift 2 Tutup", fmt: "raw" },
  shift_1_enabled: { label: "Status Shift 1", fmt: "bool" },
  shift_2_enabled: { label: "Status Shift 2", fmt: "bool" },
  order_cutoff_time: { label: "Batas Terima Pesanan", fmt: "raw" },
  cod_max_amount: { label: "Batas Maksimal COD", fmt: "rp" },
  midtrans_payment_deadline_minutes: { label: "Batas Bayar Midtrans", fmt: "menit" },
  apotek_latitude: { label: "Latitude Gerai", fmt: "raw" },
  apotek_longitude: { label: "Longitude Gerai", fmt: "raw" },
  sipa_number: { label: "Nomor SIPA", fmt: "raw" },
  operational_hours: { label: "Jam Operasional", fmt: "raw" },
  store_phone: { label: "Telepon Gerai", fmt: "raw" },
  store_address: { label: "Alamat Gerai", fmt: "raw" },
};

const formatSettingLogVal = (val, fmt) => {
  const s = String(val ?? "").trim();
  if (fmt === "bool") return s === "true" ? "Aktif" : "Tutup";
  const num = Number(s);
  if (fmt === "rp" && Number.isFinite(num)) return `Rp ${num.toLocaleString("id-ID")}`;
  if (fmt === "km" && Number.isFinite(num)) return `${num} KM`;
  if ((fmt === "menit" || fmt === "pesanan" || fmt === "paket") && Number.isFinite(num)) {
    return `${num.toLocaleString("id-ID")} ${fmt}`;
  }
  return s;
};

// Ubah teks log teknis lama ("shipping_base_fee: 8000 -> 10000, ...") menjadi daftar kalimat bahasa sehari-hari
const formatActivityDescriptionLines = (description) => {
  const raw = String(description || "-").trim();
  const prefix = "Admin memperbarui pengaturan:";
  if (!raw.startsWith(prefix)) return [raw];

  const body = raw.slice(prefix.length).trim();
  const parts = body.split(/;\s*|,\s*(?=[A-Za-z0-9_ ]+:\s)/);
  const hasBaseFee = parts.some((p) => p.trim().startsWith("shipping_base_fee:"));

  const lines = [];
  for (const part of parts) {
    const m = part.trim().match(/^([A-Za-z0-9_ /]+?)\s*:\s*(.+?)\s*(?:->|→)\s*(.+)$/);
    if (!m) {
      if (part.trim()) lines.push(part.trim());
      continue;
    }
    const [, keyRaw, oldVal, newVal] = m;
    const key = keyRaw.trim();
    if (key === "shipping_cost_default" && hasBaseFee) continue;
    const meta = SETTING_KEY_LABELS[key];
    if (!meta) {
      lines.push(`${key}: ${oldVal} → ${newVal}`);
    } else {
      lines.push(
        `${meta.label}: ${formatSettingLogVal(oldVal, meta.fmt)} → ${formatSettingLogVal(newVal, meta.fmt)}`
      );
    }
  }
  return lines.length > 0 ? lines : [raw];
};

const formatActionLabel = (action) => ACTIVITY_ACTION_LABELS[action] || action;
const formatEntityLabel = (entityType) => ACTIVITY_ENTITY_LABELS[entityType] || entityType || "-";

export const AdminSettings = ({ initialTab = "settings" }) => {
  const { confirm, prompt, showToast } = useDialog();
  const [activeTab, setActiveTab] = useState(initialTab); // 'settings' | 'users' | 'activity' | 'batches' | 'security'

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      if (initialTab === "security") setPwdFeedback({ type: "", text: "" });
    }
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
  const [userRoleFilter, setUserRoleFilter] = useState("kurir"); // 'kurir' | 'user'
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
  const [userFormErrors, setUserFormErrors] = useState({});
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
  const [userPage, setUserPage] = useState(1);
  const [batchPage, setBatchPage] = useState(1);
  const [logPage, setLogPage] = useState(1);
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

  // Load Users (ambil seluruh akun lalu pisahkan berdasarkan tab peran secara instan)
  const fetchUsers = async () => {
    try {
      setUsersLoading(true);
      const res = await api.getAllUsers();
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
  const fetchLogs = async (actionOverride) => {
    try {
      setLogsLoading(true);
      const params = { limit: 50 };
      const selectedAction = actionOverride !== undefined ? actionOverride : logFilterAction;
      if (selectedAction) params.action = selectedAction;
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
        "shipping_base_fee",
        "shipping_base_distance_km",
        "shipping_per_km_fee",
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

      if (settings.sipa_number !== undefined && !isValidSipa(settings.sipa_number)) {
        setSettingsFeedback({
          type: "error",
          text: "Format Nomor SIPA tidak valid (contoh: 464/SIPA-120/2026).",
        });
        return;
      }

      if (settings.store_phone !== undefined && !isValidPhone(settings.store_phone)) {
        setSettingsFeedback({
          type: "error",
          text: "Format nomor telepon tidak valid (contoh: 0812xxxxxxxx).",
        });
        return;
      }

      const baseDist = Number(settings.shipping_base_distance_km);
      const maxDist = Number(settings.max_delivery_distance_km);
      if (Number.isFinite(baseDist) && Number.isFinite(maxDist) && maxDist < baseDist) {
        setSettingsFeedback({
          type: "error",
          text: "Jarak maksimal tidak boleh lebih kecil dari jarak dasar.",
        });
        return;
      }

      const toMin = (hhmm) => {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(hhmm || ""))) return null;
        const [h, m] = String(hhmm).split(":").map(Number);
        return h * 60 + m;
      };
      const s1s = toMin(settings.shift_1_start ?? "07:00");
      const s1e = toMin(settings.shift_1_end ?? "11:00");
      const s2s = toMin(settings.shift_2_start ?? "13:00");
      const s2e = toMin(settings.shift_2_end ?? "16:30");
      const cutoff = toMin(settings.order_cutoff_time ?? "16:00");
      if (s1s === null || s1e === null || s2s === null || s2e === null || cutoff === null) {
        setSettingsFeedback({ type: "error", text: "Format jam shift dan batas pesanan wajib HH:MM yang valid." });
        return;
      }
      if (s1s >= s1e || s2s >= s2e) {
        setSettingsFeedback({ type: "error", text: "Jam mulai shift harus lebih awal dari jam tutupnya." });
        return;
      }
      if (s1e > s2s) {
        setSettingsFeedback({ type: "error", text: "Jam tutup Shift 1 tidak boleh melewati jam mulai Shift 2." });
        return;
      }
      if (cutoff > s2e) {
        setSettingsFeedback({ type: "error", text: "Batas terima pesanan tidak boleh melewati jam tutup Shift 2." });
        return;
      }

      const formatDotTime = (t) => String(t || "").replace(":", ".");
      const syncedOperationalHours = `Shift 1: ${formatDotTime(settings.shift_1_start ?? "07:00")} - ${formatDotTime(settings.shift_1_end ?? "11:00")} | Shift 2: ${formatDotTime(settings.shift_2_start ?? "13:00")} - ${formatDotTime(settings.shift_2_end ?? "16:30")} WIB (Terima Pesanan ${formatDotTime(settings.shift_1_start ?? "07:00")} - ${formatDotTime(settings.order_cutoff_time ?? "16:00")} WIB)`;

      const payload = {};
      for (const key of keysToSave) {
        if (settings[key] !== undefined && String(settings[key]).trim() !== "") {
          payload[key] = String(settings[key]).trim();
        }
      }
      payload.operational_hours = syncedOperationalHours;
      if (payload.shipping_base_fee !== undefined) {
        payload.shipping_cost_default = payload.shipping_base_fee;
      }
      await api.updateSettings(payload);

      setSettingsFeedback({
        type: "success",
        text: "Pengaturan gerai berhasil disimpan.",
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
  const updateCourierField = (field, value) => {
    setNewUserForm((prev) => ({ ...prev, [field]: value }));
    setUserFormErrors((prev) => (prev[field] ? { ...prev, [field]: "" } : prev));
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!isValidPersonName(newUserForm.name)) {
      errs.name = "Huruf saja (tanpa angka), 2–80 karakter.";
    }
    if (!isValidEmail(newUserForm.email)) {
      errs.email = "Format email tidak valid (contoh: nama@apotekhadinata.com).";
    }
    if (String(newUserForm.password || "").length < 6) {
      errs.password = "Kata sandi minimal 6 karakter.";
    }
    if (!isValidPhone(newUserForm.phone)) {
      errs.phone = "Wajib nomor Indonesia (awali 08 atau +62, 10–14 digit).";
    }
    if (!isValidLicensePlate(newUserForm.license_plate)) {
      errs.license_plate = "Wajib format plat Indonesia (contoh: KH 4218 FA).";
    }
    const trimmedAddr = String(newUserForm.address || "").trim();
    if (trimmedAddr && (trimmedAddr.length < 10 || trimmedAddr.length > 300)) {
      errs.address = "Alamat 10–300 karakter jika diisi.";
    }

    if (Object.keys(errs).length > 0) {
      setUserFormErrors(errs);
      return;
    }

    setUserFormErrors({});
    try {
      setUserSaving(true);
      await api.createUserByAdmin({
        ...newUserForm,
        name: newUserForm.name.trim(),
        email: newUserForm.email.trim().toLowerCase(),
        phone: newUserForm.phone.trim(),
        license_plate: newUserForm.license_plate.trim().toUpperCase(),
        address: trimmedAddr,
      });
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
      setUserFormErrors({});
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
      message: "Perbarui data dan plat kendaraan kurir.",
      fields: [
        { name: "name", label: "Nama Kurir *", defaultValue: u.name || "", required: true },
        { name: "phone", label: "Telepon / WA *", defaultValue: u.phone || "", placeholder: "08xxxxxxxxxx", required: true },
        { name: "license_plate", label: "Plat Kendaraan *", defaultValue: u.license_plate || "", placeholder: "Contoh: KH 4218 FA", required: true },
      ],
      confirmText: "Simpan Perubahan",
    });
    if (!result) return;
    const nextName = String(result.name || "").trim();
    const nextPhone = String(result.phone || "").trim();
    const nextPlate = sanitizeLicensePlate(result.license_plate || "").trim();
    if (!isValidPersonName(nextName)) {
      showToast("Nama kurir hanya boleh huruf (tanpa angka), 2–80 karakter.", "error");
      return;
    }
    if (!isValidPhone(nextPhone)) {
      showToast("Nomor Telepon / WA tidak valid (awali 08 atau +62, 10–14 digit).", "error");
      return;
    }
    if (!isValidLicensePlate(nextPlate)) {
      showToast("Format plat kendaraan tidak valid (contoh: KH 4218 FA).", "error");
      return;
    }
    try {
      await api.updateUserByAdmin(u.id, {
        name: nextName,
        phone: nextPhone,
        license_plate: nextPlate,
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
        <td>${l.admin?.name || `Admin ${l.admin_id || "-"}`}</td>
        <td>${formatActionLabel(l.action)}</td>
        <td>${formatEntityLabel(l.entity_type)}</td>
        <td>${formatActivityDescriptionLines(l.description).join("<br/>")}</td>
      </tr>`
      )
      .join("");
    const win = window.open("", "_blank", "width=900,height=640");
    if (!win) return;
    win.document.write(`<html><head><title>Riwayat Aktivitas - Apotek Hadinata</title><style>body{font-family:Arial,sans-serif;padding:24px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #cbd5e1;padding:8px;font-size:12px;text-align:left;vertical-align:top}th{background:#f1f5f9}</style></head><body><h2>Riwayat Aktivitas Apotek Hadinata</h2><p>Dicetak: ${new Date().toLocaleString("id-ID")}</p><table><thead><tr><th>Waktu</th><th>Petugas</th><th>Jenis Aktivitas</th><th>Bagian</th><th>Detail Perubahan</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="5">Tidak ada aktivitas.</td></tr>'}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`);
    win.document.close();
  };

  // Handle Reset Password Kurir Internal (AD-A07)
  const handleResetCourierPassword = async (userId, userName) => {
    const newPass = await prompt({
      title: `Reset Kata Sandi: ${userName}`,
      message: "Masukkan kata sandi baru (minimal 6 karakter).",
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

  const roleCounts = {
    kurir: users.filter((u) => u.role === "kurir").length,
    user: users.filter((u) => u.role === "user").length,
  };

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter && u.role !== userRoleFilter) return false;
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase();
      const hay = `${u.name || ""} ${u.email || ""} ${u.phone || ""} ${u.license_plate || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const paginatedUsers = paginateList(filteredUsers, userPage, 15);
  const paginatedBatches = paginateList(filteredBatches, batchPage, 15);
  const paginatedLogs = paginateList(filteredLogs, logPage, 15);

  return (
    <div className="animate-fade-in">
      {/* Contextual Top Action (navigasi utama sudah di Sidebar) */}
      {activeTab === "users" && userRoleFilter === "kurir" && (
        <div className="admin-users-desktop-add" style={{ display: "flex", justifyContent: "flex-end", marginBottom: "14px" }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setUserFormErrors({});
              setShowAddUserModal(true);
            }}
          >
            <Plus size={14} strokeWidth={1.6} /> Tambah Kurir
          </button>
        </div>
      )}

      {/* TAB 1: SYSTEM SETTINGS */}
      {activeTab === "settings" && (
        <div>
          {settingsFeedback.text && (
            <div
              className={`alert alert-${settingsFeedback.type === "error" ? "danger" : "success"}`}
              style={{ marginBottom: "16px" }}
            >
              {settingsFeedback.type === "error" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
              <span>{settingsFeedback.text}</span>
            </div>
          )}

          {settingsLoading ? (
            <div className="card" style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat pengaturan...</p>
            </div>
          ) : (
            <form onSubmit={handleSaveSettings}>
              <div className="admin-settings-grid">
                {/* Card 1: Info Gerai */}
                <section className="card admin-settings-card">
                  <h3 className="admin-settings-heading">
                    <Building2 size={17} strokeWidth={1.7} color="var(--color-primary)" />
                    <span>Info Gerai</span>
                  </h3>

                  <div className="form-group">
                    <label className="form-label">Nomor SIPA *</label>
                    <input
                      type="text"
                      required
                      minLength={10}
                      maxLength={35}
                      pattern="\d{1,6}(\.\d{1,4})?/SIPA(-[A-Z0-9]{1,10})?(/[A-Z0-9.-]{1,12}){0,2}/(19|20)\d{2}"
                      title="Format resmi SIPA, contoh: 464/SIPA-120/2026"
                      className="form-input"
                      value={settings.sipa_number ?? ""}
                      onChange={(e) => setSettings({ ...settings, sipa_number: sanitizeSipa(e.target.value) })}
                      placeholder="464/SIPA-120/2026"
                    />
                    <span className="admin-field-hint">Format: 464/SIPA-120/2026</span>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Jam Operasional (Otomatis)</label>
                    <input
                      type="text"
                      readOnly
                      className="form-input"
                      style={{ background: "var(--color-bg)", color: "var(--color-text-muted)", cursor: "not-allowed" }}
                      value={`Shift 1: ${String(settings.shift_1_start ?? "07:00").replace(":", ".")}–${String(settings.shift_1_end ?? "11:00").replace(":", ".")} · Shift 2: ${String(settings.shift_2_start ?? "13:00").replace(":", ".")}–${String(settings.shift_2_end ?? "16:30").replace(":", ".")} WIB`}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Telepon / WhatsApp *</label>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      minLength={9}
                      maxLength={18}
                      pattern="(\+62|62|0)[0-9\s-]{8,16}"
                      title="Contoh: +62 812-7878-5387 atau 0812xxxxxxxx"
                      className="form-input"
                      value={settings.store_phone ?? ""}
                      onChange={(e) => setSettings({ ...settings, store_phone: sanitizePhone(e.target.value) })}
                      placeholder="+62 812-7878-5387"
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Alamat Gerai *</label>
                    <textarea
                      rows={3}
                      required
                      minLength={10}
                      maxLength={300}
                      className="form-textarea"
                      value={settings.store_address ?? ""}
                      onChange={(e) => setSettings({ ...settings, store_address: e.target.value })}
                      placeholder="Jalan Kopi Selatan, Mentawa Baru Hilir, Kec. Mentawa Baru Ketapang, Kabupaten Kotawaringin Timur, Kalimantan Tengah 74321"
                    />
                  </div>

                  <div className="admin-settings-subhead">Titik Lokasi Apotek</div>
                  <div className="admin-settings-pair-grid">
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Latitude *</label>
                      <input
                        type="number"
                        required
                        min={-90}
                        max={90}
                        step="any"
                        className="form-input"
                        value={settings.apotek_latitude ?? "-2.5566608"}
                        onChange={(e) => setSettings({ ...settings, apotek_latitude: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Longitude *</label>
                      <input
                        type="number"
                        required
                        min={-180}
                        max={180}
                        step="any"
                        className="form-input"
                        value={settings.apotek_longitude ?? "112.9564639"}
                        onChange={(e) => setSettings({ ...settings, apotek_longitude: e.target.value })}
                      />
                    </div>
                  </div>
                </section>

                {/* Card 2: Ongkir & Jadwal Shift */}
                <section className="card admin-settings-card">
                  <h3 className="admin-settings-heading">
                    <Coins size={17} strokeWidth={1.7} color="var(--color-primary)" />
                    <span>Ongkir &amp; Pengantaran</span>
                  </h3>

                  <div className="admin-settings-pair-grid">
                    <div className="form-group">
                      <label className="form-label">Ongkir Dasar (Rp) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={100000}
                        step={1}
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
                      <span className="admin-field-hint">Maks. Rp 100.000</span>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Jarak Dasar (KM) *</label>
                      <input
                        type="number"
                        required
                        min={0.5}
                        max={15}
                        step="any"
                        className="form-input"
                        value={settings.shipping_base_distance_km ?? "3"}
                        onChange={(e) => setSettings({ ...settings, shipping_base_distance_km: e.target.value })}
                      />
                      <span className="admin-field-hint">0,5 – 15 KM</span>
                    </div>
                  </div>

                  <div className="admin-settings-pair-grid">
                    <div className="form-group">
                      <label className="form-label">Tambahan / KM (Rp) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={25000}
                        step={1}
                        className="form-input"
                        value={settings.shipping_per_km_fee ?? "2500"}
                        onChange={(e) => setSettings({ ...settings, shipping_per_km_fee: e.target.value })}
                      />
                      <span className="admin-field-hint">Maks. Rp 25.000</span>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Jarak Maksimal (KM) *</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={50}
                        step="any"
                        className="form-input"
                        value={settings.max_delivery_distance_km ?? "25"}
                        onChange={(e) => setSettings({ ...settings, max_delivery_distance_km: e.target.value })}
                      />
                      <span className="admin-field-hint">1 – 50 KM</span>
                    </div>
                  </div>

                  <div className="admin-settings-pair-grid">
                    <div className="form-group">
                      <label className="form-label">Gratis Ongkir Min. (Rp) *</label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={5000000}
                        step={1}
                        className="form-input"
                        value={settings.free_shipping_min_order ?? "150000"}
                        onChange={(e) => setSettings({ ...settings, free_shipping_min_order: e.target.value })}
                      />
                      <span className="admin-field-hint">Maks. Rp 5.000.000</span>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Maks. COD (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        max={2000000}
                        step={1}
                        className="form-input"
                        value={settings.cod_max_amount ?? "200000"}
                        onChange={(e) => setSettings({ ...settings, cod_max_amount: e.target.value })}
                      />
                      <span className="admin-field-hint">Maks. Rp 2.000.000</span>
                    </div>
                  </div>

                  <div className="admin-settings-subhead">Jadwal Shift &amp; Batas Waktu</div>

                  <div className="admin-settings-pair-grid">
                    <div className="form-group admin-settings-span-mobile" style={{ margin: 0 }}>
                      <label className="form-label">Shift 1</label>
                      <div className="admin-shift-time-pair">
                        <input
                          type="time"
                          required
                          className="form-input"
                          value={/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.shift_1_start ?? "") ? settings.shift_1_start : "07:00"}
                          onChange={(e) => setSettings({ ...settings, shift_1_start: e.target.value })}
                        />
                        <input
                          type="time"
                          required
                          className="form-input"
                          value={/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.shift_1_end ?? "") ? settings.shift_1_end : "11:00"}
                          onChange={(e) => setSettings({ ...settings, shift_1_end: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="form-group admin-settings-span-mobile" style={{ margin: 0 }}>
                      <label className="form-label">Shift 2</label>
                      <div className="admin-shift-time-pair">
                        <input
                          type="time"
                          required
                          className="form-input"
                          value={/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.shift_2_start ?? "") ? settings.shift_2_start : "13:00"}
                          onChange={(e) => setSettings({ ...settings, shift_2_start: e.target.value })}
                        />
                        <input
                          type="time"
                          required
                          className="form-input"
                          value={/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.shift_2_end ?? "") ? settings.shift_2_end : "16:30"}
                          onChange={(e) => setSettings({ ...settings, shift_2_end: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Status Shift 1</label>
                      <SelectDropdown
                        className="form-input"
                        value={settings.shift_1_enabled ?? "true"}
                        onChange={(e) => setSettings({ ...settings, shift_1_enabled: e.target.value })}
                      >
                        <option value="true">Buka</option>
                        <option value="false">Tutup</option>
                      </SelectDropdown>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Status Shift 2</label>
                      <SelectDropdown
                        className="form-input"
                        value={settings.shift_2_enabled ?? "true"}
                        onChange={(e) => setSettings({ ...settings, shift_2_enabled: e.target.value })}
                      >
                        <option value="true">Buka</option>
                        <option value="false">Tutup</option>
                      </SelectDropdown>
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Kuota / Shift (1–100) *</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step={1}
                        required
                        className="form-input"
                        value={settings.delivery_batch_max_quota ?? "10"}
                        onChange={(e) => setSettings({ ...settings, delivery_batch_max_quota: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Batas Order Hari Ini</label>
                      <input
                        type="time"
                        required
                        className="form-input"
                        value={/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.order_cutoff_time ?? "") ? settings.order_cutoff_time : "16:00"}
                        onChange={(e) => setSettings({ ...settings, order_cutoff_time: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ margin: 0, gridColumn: "1 / -1" }}>
                      <label className="form-label">Batas Bayar Online (Menit) *</label>
                      <input
                        type="number"
                        min={5}
                        max={1440}
                        step={1}
                        required
                        className="form-input"
                        value={settings.midtrans_payment_deadline_minutes ?? "30"}
                        onChange={(e) =>
                          setSettings({ ...settings, midtrans_payment_deadline_minutes: e.target.value })
                        }
                      />
                      <span className="admin-field-hint">5 – 1440 menit</span>
                    </div>
                  </div>
                </section>
              </div>

              <div className="admin-settings-footer">
                <button type="submit" className="btn btn-primary" disabled={settingsSaving}>
                  <Save size={15} />
                  {settingsSaving ? "Menyimpan..." : "Simpan Pengaturan"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: USER & STAFF MANAGEMENT (KURIR INTERNAL & PELANGGAN) */}
      {activeTab === "users" && (
        <div>
          {/* Role Switcher Pills + Live Search */}
          <div className="admin-toolbar" style={{ marginBottom: "16px" }}>
            <div className="admin-filter-pills has-mobile-select" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {[
                { key: "kurir", label: "Kurir Internal", count: roleCounts.kurir },
                { key: "user", label: "Pelanggan", count: roleCounts.user },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  className={`admin-filter-pill ${userRoleFilter === pill.key ? "is-active" : ""}`}
                  onClick={() => {
                    setUserRoleFilter(pill.key);
                    setUserPage(1);
                  }}
                >
                  <span>{pill.label}</span>
                  <span className="admin-filter-pill-count">{pill.count}</span>
                </button>
              ))}
            </div>

            <div className="admin-users-mobile-row">
              <SelectDropdown
                className="form-select admin-mobile-filter-select"
                value={userRoleFilter}
                onChange={(e) => {
                  setUserRoleFilter(e.target.value);
                  setUserPage(1);
                }}
                aria-label="Filter peran akun"
              >
                <option value="kurir">Kurir Internal ({roleCounts.kurir})</option>
                <option value="user">Pelanggan ({roleCounts.user})</option>
              </SelectDropdown>
              {userRoleFilter === "kurir" && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm admin-users-mobile-add"
                  onClick={() => {
                    setUserFormErrors({});
                    setShowAddUserModal(true);
                  }}
                >
                  <Plus size={14} strokeWidth={1.6} /> Kurir
                </button>
              )}
            </div>

            <div className="admin-users-search-wrap">
              <input
                type="text"
                className="form-input"
                placeholder={
                  userRoleFilter === "kurir"
                    ? "Cari nama kurir, email, atau plat motor..."
                    : "Cari nama, email, atau nomor telepon..."
                }
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUserPage(1);
                }}
              />
            </div>
          </div>

          {usersLoading ? (
            <div className="card" style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat daftar akun...</p>
            </div>
          ) : (
            <div className="table-container admin-orders-container">
              <table className="data-table admin-desktop-only-table">
                <thead>
                  <tr>
                    <th>{userRoleFilter === "kurir" ? "Kurir" : "Pelanggan"}</th>
                    <th>No. Telepon</th>
                    <th>{userRoleFilter === "kurir" ? "Plat Motor & Pool" : "Alamat"}</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedUsers.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}
                      >
                        Akun tidak ditemukan.
                      </td>
                    </tr>
                  ) : (
                    paginatedUsers.items.map((u) => (
                      <tr key={u.id}>
                        <td data-label={userRoleFilter === "kurir" ? "Kurir" : "Pelanggan"} className="admin-card-primary-cell">
                          <div style={{ fontWeight: 600, color: "#0f172a" }}>{u.name}</div>
                          <div style={{ fontSize: "0.78rem", color: "#64748b", wordBreak: "break-word" }}>{u.email}</div>
                        </td>
                        <td data-label="No. Telepon" style={{ fontSize: "0.85rem", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {u.phone || "-"}
                        </td>
                        <td data-label={userRoleFilter === "kurir" ? "Plat & Pool" : "Alamat"} style={{ fontSize: "0.82rem", maxWidth: "280px", color: "#475569" }}>
                          <div>
                            {u.role === "kurir" && (
                              <div style={{ fontWeight: 600, color: "#0f766e", marginBottom: "2px" }}>
                                {u.license_plate || "Plat belum diisi"}
                              </div>
                            )}
                            <div>{u.address || "-"}</div>
                          </div>
                        </td>
                        <td data-label="Status">
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                            <span
                              className={`badge ${u.is_active === false ? "badge-danger" : "badge-user"}`}
                              style={{ fontSize: "0.72rem" }}
                            >
                              {u.is_active === false ? "Nonaktif" : "Aktif"}
                            </span>
                            {u.role === "user" && u.cod_blocked && (
                              <span className="badge badge-danger" style={{ fontSize: "0.72rem" }}>
                                COD Diblokir
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Aksi" className="admin-card-actions-cell" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", gap: "6px", alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                            {u.role === "kurir" && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ fontSize: "0.75rem", padding: "5px 10px" }}
                                  onClick={() => handleEditCourier(u)}
                                >
                                  Ubah Data
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ fontSize: "0.75rem", padding: "5px 10px" }}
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
                                style={{ fontSize: "0.75rem", padding: "5px 10px" }}
                                onClick={() => handleToggleCodBlock(u)}
                              >
                                {u.cod_blocked ? "Buka COD" : "Blokir COD"}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{
                                fontSize: "0.75rem",
                                padding: "5px 10px",
                                color: u.is_active === false ? "var(--color-primary)" : "var(--color-danger)",
                              }}
                              onClick={() => handleToggleUserActive(u)}
                            >
                              {u.is_active === false ? "Aktifkan" : "Nonaktifkan"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* Compact Mobile Account Cards */}
              <div className="amb-list">
                {paginatedUsers.items.length === 0 ? (
                  <div className="amo-empty">Akun tidak ditemukan.</div>
                ) : (
                  paginatedUsers.items.map((u) => (
                    <article key={u.id} className="amb-card">
                      <div className="amb-top">
                        <div className="amb-title-wrap">
                          <div className="amb-title">{u.name}</div>
                          <div className="amb-sub">
                            <span>{u.phone || "-"}</span>
                            <span className="amb-dot">·</span>
                            <span style={{ wordBreak: "break-all" }}>{u.email}</span>
                          </div>
                        </div>
                        <div style={{ display: "inline-flex", gap: "4px", flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <span className={`badge ${u.is_active === false ? "badge-danger" : "badge-user"} amb-status`}>
                            {u.is_active === false ? "Nonaktif" : "Aktif"}
                          </span>
                          {u.role === "user" && u.cod_blocked && (
                            <span className="badge badge-danger amb-status">COD Blokir</span>
                          )}
                        </div>
                      </div>

                      {(u.license_plate || u.address) && (
                        <div className="amb-strip" style={{ justifyContent: "flex-start", gap: "6px", flexWrap: "wrap" }}>
                          {u.role === "kurir" && (
                            <strong style={{ color: "#0f766e", whiteSpace: "nowrap" }}>
                              {u.license_plate || "Plat belum diisi"}
                            </strong>
                          )}
                          {u.role === "kurir" && u.address && <span className="amb-dot">·</span>}
                          {u.address && <span className="amb-note">{u.address}</span>}
                        </div>
                      )}

                      <div className="amb-actions" style={{ gap: "6px", flexWrap: "wrap" }}>
                        {u.role === "kurir" && (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm amp-btn"
                              onClick={() => handleEditCourier(u)}
                            >
                              Ubah Data
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm amp-btn"
                              onClick={() => handleResetCourierPassword(u.id, u.name)}
                            >
                              Reset Sandi
                            </button>
                          </>
                        )}
                        {u.role === "user" && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm amp-btn"
                            onClick={() => handleToggleCodBlock(u)}
                          >
                            {u.cod_blocked ? "Buka COD" : "Blokir COD"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm amp-btn"
                          style={{ color: u.is_active === false ? "var(--color-primary)" : "var(--color-danger)" }}
                          onClick={() => handleToggleUserActive(u)}
                        >
                          {u.is_active === false ? "Aktifkan" : "Nonaktifkan"}
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>

              <Pagination
                page={paginatedUsers.page}
                totalItems={paginatedUsers.totalItems}
                pageSize={15}
                onPageChange={setUserPage}
                itemLabel={userRoleFilter === "kurir" ? "kurir" : "pelanggan"}
              />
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
              {filteredBatches.length} jadwal shift tercatat
            </span>
          </div>

          {batchesLoading ? (
            <div className="card" style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat jadwal pengantaran kurir...</p>
            </div>
          ) : filteredBatches.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
              Belum ada jadwal pengantaran di tanggal ini.
            </div>
          ) : (
            <div className="table-container admin-orders-container">
              <table className="data-table admin-desktop-only-table">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Shift</th>
                    <th>Status</th>
                    <th>Ringkasan Paket</th>
                    <th>Diperbarui</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedBatches.items.map((b) => {
                    const st = BATCH_STATUS_MAP[b.status] || { label: b.status || "Menyiapkan", cls: "badge-kurir" };
                    const ships = b.shippings || [];
                    const deliveredCount = ships.filter((s) => s.shipping_status === "delivered").length;
                    const shippingCount = ships.filter((s) => ["assigned", "shipping"].includes(s.shipping_status)).length;
                    const pendingCount = ships.filter((s) => s.shipping_status === "pending").length;
                    const summaryParts = [];
                    if (shippingCount > 0) summaryParts.push(`${shippingCount} diantar`);
                    if (pendingCount > 0) summaryParts.push(`${pendingCount} menunggu`);
                    if (deliveredCount > 0) summaryParts.push(`${deliveredCount} selesai`);
                    return (
                      <tr key={b.id}>
                        <td data-label="Tanggal" style={{ whiteSpace: "nowrap" }}>{b.delivery_date}</td>
                        <td data-label="Shift" className="admin-card-primary-cell">
                          <span className={`badge ${b.batch_number === 1 ? "badge-kurir" : "badge-admin"}`}>
                            Shift {b.batch_number} ({b.start_time || "07:00"}–{b.end_time || "11:00"})
                          </span>
                        </td>
                        <td data-label="Status">
                          <span className={`badge ${st.cls}`}>{st.label}</span>
                        </td>
                        <td data-label="Paket" style={{ fontSize: "0.84rem" }}>
                          <div>
                            <strong>
                              {ships.length} / {b.capacity || 10} paket
                            </strong>
                            {summaryParts.length > 0 && (
                              <span style={{ color: "var(--color-text-muted)", marginLeft: "6px" }}>
                                ({summaryParts.join(", ")})
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Diperbarui" style={{ fontSize: "0.8rem", color: "#6b7280", whiteSpace: "nowrap" }}>
                          {formatDateTime(b.updatedAt || b.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Compact Mobile Shift Cards */}
              <div className="amb-list">
                {paginatedBatches.items.map((b) => {
                  const st = BATCH_STATUS_MAP[b.status] || { label: b.status || "Menyiapkan", cls: "badge-kurir" };
                  const ships = b.shippings || [];
                  const deliveredCount = ships.filter((s) => s.shipping_status === "delivered").length;
                  const shippingCount = ships.filter((s) => ["assigned", "shipping"].includes(s.shipping_status)).length;
                  const pendingCount = ships.filter((s) => s.shipping_status === "pending").length;
                  const summaryParts = [];
                  if (shippingCount > 0) summaryParts.push(`${shippingCount} diantar`);
                  if (pendingCount > 0) summaryParts.push(`${pendingCount} menunggu`);
                  if (deliveredCount > 0) summaryParts.push(`${deliveredCount} selesai`);

                  return (
                    <article key={b.id} className="amb-card">
                      <div className="amb-top">
                        <div className="amb-title-wrap">
                          <div className="amb-title">
                            Shift {b.batch_number} ({b.start_time || "07:00"}–{b.end_time || "11:00"})
                          </div>
                          <div className="amb-sub">
                            <span>{b.delivery_date}</span>
                            <span className="amb-dot">·</span>
                            <span>{formatDateTime(b.updatedAt || b.createdAt)}</span>
                          </div>
                        </div>
                        <span className={`badge ${st.cls} amb-status`}>{st.label}</span>
                      </div>

                      <div className="amb-strip">
                        <strong style={{ color: "#0f172a" }}>
                          {ships.length} / {b.capacity || 10} paket
                        </strong>
                        <span className="amb-exp">
                          {summaryParts.length > 0 ? summaryParts.join(", ") : "Belum ada paket"}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>

              <Pagination
                page={paginatedBatches.page}
                totalItems={paginatedBatches.totalItems}
                pageSize={15}
                onPageChange={setBatchPage}
                itemLabel="shift"
              />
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
            <div className="admin-activity-filters">
              <SelectDropdown
                className="form-input admin-activity-select"
                value={logFilterAction}
                onChange={(e) => {
                  const next = e.target.value;
                  setLogFilterAction(next);
                  setLogPage(1);
                  fetchLogs(next);
                }}
              >
                <option value="">Semua Jenis Aktivitas</option>
                <option value="UPDATE_ORDER_STATUS">Ubah Status Pesanan</option>
                <option value="CREATE_MEDICINE">Tambah Produk</option>
                <option value="UPDATE_MEDICINE">Ubah Produk</option>
                <option value="DELETE_MEDICINE">Hapus Produk</option>
                <option value="ADD_MEDICINE_BATCH">Stok Masuk</option>
                <option value="UPDATE_MEDICINE_BATCH">Koreksi Stok</option>
                <option value="DELETE_MEDICINE_BATCH">Hapus Data Stok</option>
                <option value="PULL_EXPIRED_BATCH">Tarik Stok Kedaluwarsa</option>
                <option value="UPDATE_SYSTEM_SETTINGS">Ubah Pengaturan</option>
                <option value="CREATE_COURIER_ACCOUNT">Daftar Kurir Baru</option>
                <option value="RESET_COURIER_PASSWORD">Reset Sandi Kurir</option>
                <option value="CONFIRM_FAILED_RETURN">Paket Gagal Kembali</option>
                <option value="UPDATE_USER_BY_ADMIN">Ubah Data Akun</option>
                <option value="UPDATE_USER_ROLE">Ubah Peran Akun</option>
              </SelectDropdown>
              <button type="button" className="btn btn-secondary btn-sm admin-activity-print-btn" onClick={handlePrintActivityLogs}>
                Cetak<span className="admin-btn-label-desktop"> Riwayat</span>
              </button>
            </div>
          </div>

          {logsLoading ? (
            <div className="card" style={{ textAlign: "center", padding: "40px" }}>
              <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
              <p style={{ color: "var(--color-text-muted)" }}>Memuat riwayat aktivitas...</p>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "36px", color: "var(--color-text-muted)" }}>
              Belum ada aktivitas di periode ini.
            </div>
          ) : (
            <div className="table-container admin-orders-container">
              <table className="data-table admin-desktop-only-table">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Petugas</th>
                    <th>Jenis Aktivitas</th>
                    <th>Bagian</th>
                    <th>Detail Perubahan</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedLogs.items.map((log) => {
                    const detailLines = formatActivityDescriptionLines(log.description);
                    return (
                      <tr key={log.id}>
                        <td data-label="Waktu" style={{ fontSize: "0.8rem", whiteSpace: "nowrap", color: "var(--color-text-muted)" }}>
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td data-label="Petugas" style={{ fontWeight: 600, fontSize: "0.85rem", whiteSpace: "nowrap" }}>
                          {log.admin?.name || "Admin Apotek"}
                        </td>
                        <td data-label="Aktivitas" className="admin-card-primary-cell" style={{ whiteSpace: "nowrap" }}>
                          <span className="badge badge-admin" style={{ fontSize: "0.75rem" }}>
                            {formatActionLabel(log.action)}
                          </span>
                        </td>
                        <td data-label="Bagian" style={{ fontSize: "0.82rem", color: "var(--color-text-muted)", whiteSpace: "nowrap" }}>
                          {formatEntityLabel(log.entity_type)}
                        </td>
                        <td data-label="Detail" className="admin-card-detail-cell" style={{ fontSize: "0.84rem", maxWidth: "460px", lineHeight: 1.5 }}>
                          {detailLines.length > 1 ? (
                            <ul style={{ margin: 0, paddingLeft: "16px", display: "grid", gap: "2px" }}>
                              {detailLines.map((line, idx) => (
                                <li key={idx}>{line}</li>
                              ))}
                            </ul>
                          ) : (
                            detailLines[0]
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Compact Mobile Activity Log Cards */}
              <div className="amb-list">
                {paginatedLogs.items.map((log) => {
                  const detailLines = formatActivityDescriptionLines(log.description);
                  return (
                    <article key={log.id} className="amb-card">
                      <div className="amb-top">
                        <div className="amb-modal-meta">
                          <span className="badge badge-admin amb-status">
                            {formatActionLabel(log.action)}
                          </span>
                          <span className="amb-sub" style={{ marginTop: 0 }}>
                            {formatEntityLabel(log.entity_type)}
                          </span>
                        </div>
                        <span className="amb-exp" style={{ fontSize: "0.68rem" }}>
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>

                      <div className="amb-activity-detail">
                        {detailLines.length > 1 ? (
                          <ul style={{ margin: 0, paddingLeft: "14px", display: "grid", gap: "2px" }}>
                            {detailLines.map((line, idx) => (
                              <li key={idx}>{line}</li>
                            ))}
                          </ul>
                        ) : (
                          detailLines[0]
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              <Pagination
                page={paginatedLogs.page}
                totalItems={paginatedLogs.totalItems}
                pageSize={15}
                onPageChange={setLogPage}
                itemLabel="aktivitas"
              />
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
          <p style={{ color: "var(--color-text-muted)", fontSize: "0.84rem", marginBottom: "20px" }}>
            Ubah kata sandi akun Admin.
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
        <div
          className="modal-overlay"
          onClick={() => {
            setShowAddUserModal(false);
            setUserFormErrors({});
          }}
        >
          <div className="modal-container" style={{ maxWidth: "520px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Tambah Kurir</h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddUserModal(false);
                  setUserFormErrors({});
                }}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateUser} noValidate>
              <div className="modal-body">
                <div className="med-modal-row-2">
                  <div className="form-group">
                    <label className="form-label">Nama Lengkap *</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      className={`form-input ${userFormErrors.name ? "is-invalid" : ""}`}
                      placeholder="Nama lengkap kurir"
                      value={newUserForm.name}
                      onChange={(e) => updateCourierField("name", sanitizePersonName(e.target.value))}
                    />
                    {userFormErrors.name ? (
                      <span className="admin-field-error">{userFormErrors.name}</span>
                    ) : (
                      <span className="admin-field-hint">Huruf saja, min. 2 karakter</span>
                    )}
                  </div>

                  <div className="form-group">
                    <label className="form-label">Email *</label>
                    <input
                      type="email"
                      required
                      maxLength={100}
                      className={`form-input ${userFormErrors.email ? "is-invalid" : ""}`}
                      placeholder="nama@apotekhadinata.com"
                      value={newUserForm.email}
                      onChange={(e) => updateCourierField("email", e.target.value.replace(/\s+/g, ""))}
                    />
                    {userFormErrors.email ? (
                      <span className="admin-field-error">{userFormErrors.email}</span>
                    ) : (
                      <span className="admin-field-hint">Email aktif untuk login</span>
                    )}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Kata Sandi *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={64}
                    className={`form-input ${userFormErrors.password ? "is-invalid" : ""}`}
                    placeholder="Minimal 6 karakter"
                    value={newUserForm.password}
                    onChange={(e) => updateCourierField("password", e.target.value)}
                  />
                  {userFormErrors.password ? (
                    <span className="admin-field-error">{userFormErrors.password}</span>
                  ) : (
                    <span className="admin-field-hint">Min. 6 karakter</span>
                  )}
                </div>

                <div className="med-modal-row-2">
                  <div className="form-group">
                    <label className="form-label">Telepon / WA *</label>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      maxLength={18}
                      className={`form-input ${userFormErrors.phone ? "is-invalid" : ""}`}
                      placeholder="0812xxxxxxxx"
                      value={newUserForm.phone}
                      onChange={(e) => updateCourierField("phone", sanitizePhone(e.target.value))}
                    />
                    {userFormErrors.phone ? (
                      <span className="admin-field-error">{userFormErrors.phone}</span>
                    ) : (
                      <span className="admin-field-hint">Awali 08 / +62 (10–14 digit)</span>
                    )}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Plat Kendaraan *</label>
                    <input
                      type="text"
                      required
                      maxLength={11}
                      className={`form-input ${userFormErrors.license_plate ? "is-invalid" : ""}`}
                      placeholder="KH 4218 FA"
                      value={newUserForm.license_plate}
                      onChange={(e) => updateCourierField("license_plate", sanitizeLicensePlate(e.target.value))}
                    />
                    {userFormErrors.license_plate ? (
                      <span className="admin-field-error">{userFormErrors.license_plate}</span>
                    ) : (
                      <span className="admin-field-hint">Format: KH 4218 FA</span>
                    )}
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Alamat (Opsional)</label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    className={`form-textarea ${userFormErrors.address ? "is-invalid" : ""}`}
                    placeholder="Alamat domisili kurir..."
                    value={newUserForm.address}
                    onChange={(e) => updateCourierField("address", e.target.value)}
                  />
                  {userFormErrors.address && (
                    <span className="admin-field-error">{userFormErrors.address}</span>
                  )}
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowAddUserModal(false);
                    setUserFormErrors({});
                  }}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={userSaving}>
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

