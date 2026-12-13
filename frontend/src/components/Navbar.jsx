import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import { DeliveryMapPicker } from "./DeliveryMapPicker";
import { AccountMenu } from "./AccountMenu";
import {
  sanitizePersonName,
  sanitizePhone,
  sanitizeAddressLabel,
} from "../utils/inputSanitizers";
import {
  ShoppingBag,
  LogOut,
  User,
  Package,
  MessageSquare,
  Bell,
  X,
  CheckCircle2,
  AlertCircle,
  Store,
  MapPin,
  Plus,
  Star,
  Pencil,
  Trash2,
  Home,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ChevronRight,
} from "lucide-react";

const getInitials = (name) => {
  const parts = String(name || "A")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "A";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const Navbar = ({
  currentTab,
  onSelectTab,
  cartCount = 0,
  isHomeOverlay = false,
}) => {
  const { user, isAuthenticated, role, logout, updateProfile } = useAuth();
  const { confirm } = useDialog();

  // Notifications State (unread count synced via polling + custom event)
  const [notifications, setNotifications] = useState([]);

  // Profile Modal State
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [profileTab, setProfileTab] = useState("biodata"); // 'biodata' | 'password'
  const [profileForm, setProfileForm] = useState({
    name: "",
    phone: "",
    address: "",
  });
  const [passwordForm, setPasswordForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [showPwd, setShowPwd] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState({ type: "", text: "" });

  // Saved Addresses State for Profile Modal
  const [addresses, setAddresses] = useState([]);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [showAddAddressForm, setShowAddAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [storeOrigin, setStoreOrigin] = useState({ lat: -2.5566608, lng: 112.9564639 });
  const [detectingGps, setDetectingGps] = useState(false);
  const [addrEstimate, setAddrEstimate] = useState(null);
  const manualAddrEditRef = useRef(false);
  const [newAddressForm, setNewAddressForm] = useState({
    label: "Rumah",
    recipient_name: "",
    recipient_phone: "",
    address: "",
    latitude: null,
    longitude: null,
    is_default: false,
  });

  const requestAddressEstimate = async (lat, lng) => {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
      setAddrEstimate(null);
      return;
    }
    try {
      const res = await api.estimateShipping({ latitude: Number(lat), longitude: Number(lng), subtotal: 0 });
      if (res?.data) {
        setAddrEstimate(res.data);
      }
    } catch {
      setAddrEstimate(null);
    }
  };

  const handleSelectAddressPin = async (loc) => {
    if (!loc) return;
    if (!loc.addressOnly) {
      manualAddrEditRef.current = false;
    }
    if (loc.addressOnly) {
      if (loc.address && !manualAddrEditRef.current) {
        setNewAddressForm((prev) => ({ ...prev, address: loc.address }));
      }
      return;
    }
    setNewAddressForm((prev) => ({
      ...prev,
      latitude: loc.latitude,
      longitude: loc.longitude,
      address: loc.address ? loc.address : prev.address,
    }));
    await requestAddressEstimate(loc.latitude, loc.longitude);
  };

  const handleDetectAddressGps = () => {
    if (!navigator.geolocation) {
      setProfileFeedback({ type: "error", text: "Browser tidak mendukung GPS." });
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        let resolvedAddr = "";
        try {
          const rev = await api.reverseGeocode(lat, lng);
          resolvedAddr = rev?.data?.address || "";
        } catch {
          // ignore
        }
        setNewAddressForm((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          address: resolvedAddr || prev.address,
        }));
        await requestAddressEstimate(lat, lng);
        setDetectingGps(false);
      },
      () => {
        setDetectingGps(false);
        setProfileFeedback({ type: "error", text: "Gagal mendeteksi GPS. Silakan klik lokasi langsung di peta." });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const fetchAddresses = async () => {
    try {
      setLoadingAddresses(true);
      const res = await api.getMyAddresses();
      if (res?.data && Array.isArray(res.data)) {
        setAddresses(res.data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingAddresses(false);
    }
  };

  const loadNotifications = async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      return;
    }
    try {
      const res = await api.getNotifications();
      if (res?.data && Array.isArray(res.data)) {
        setNotifications(res.data);
      }
    } catch {
      // silent background fetch
    }
  };

  useEffect(() => {
    loadNotifications();
    if (!isAuthenticated) return;
    const interval = setInterval(loadNotifications, 10000);
    const onExternalUpdate = () => loadNotifications();
    window.addEventListener("apotek:notifications-updated", onExternalUpdate);
    return () => {
      clearInterval(interval);
      window.removeEventListener("apotek:notifications-updated", onExternalUpdate);
    };
  }, [isAuthenticated, currentTab]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleOpenNotificationsPage = () => {
    if (role === "admin") onSelectTab("admin_notifications");
    else if (role === "kurir") onSelectTab("courier_notifications");
    else onSelectTab("notifications");
  };

  const handleOpenProfile = () => {
    if (role === "admin") {
      onSelectTab("admin_dashboard");
      return;
    }
    if (role === "kurir") {
      onSelectTab("courier_jobs");
      return;
    }
    setProfileTab("biodata");
    setProfileForm({
      name: user?.name || "",
      phone: user?.phone || "",
      address: user?.address || "",
    });
    setPasswordForm({
      current_password: "",
      new_password: "",
      confirm_password: "",
    });
    setNewAddressForm({
      label: "Rumah",
      recipient_name: user?.name || "",
      recipient_phone: user?.phone || "",
      address: "",
      latitude: null,
      longitude: null,
      is_default: false,
    });
    setAddrEstimate(null);
    setShowAddAddressForm(false);
    setProfileFeedback({ type: "", text: "" });
    setIsProfileOpen(true);
    fetchAddresses();
    api
      .getPublicSettings()
      .then((res) => {
        const s = res?.data || {};
        const lat = Number(s.apotek_latitude);
        const lng = Number(s.apotek_longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
          setStoreOrigin({ lat, lng });
        }
      })
      .catch(() => {});
  };

  const handleSetDefaultAddress = async (id) => {
    try {
      await api.setDefaultAddress(id);
      await fetchAddresses();
      setProfileFeedback({ type: "success", text: "Alamat utama berhasil diperbarui." });
    } catch (err) {
      setProfileFeedback({ type: "error", text: err.message || "Gagal mengubah alamat utama." });
    }
  };

  const handleDeleteAddress = async (id) => {
    const ok = await confirm({
      title: "Hapus Alamat?",
      message: "Alamat ini akan dihapus dari Buku Alamat.",
      confirmText: "Ya, Hapus",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteAddress(id);
      await fetchAddresses();
      setProfileFeedback({ type: "success", text: "Alamat berhasil dihapus." });
    } catch (err) {
      setProfileFeedback({ type: "error", text: err.message || "Gagal menghapus alamat." });
    }
  };

  const handleStartEditAddress = (addr) => {
    setEditingAddressId(addr.id);
    const hasCoords = Number.isFinite(Number(addr.latitude)) && Number.isFinite(Number(addr.longitude)) && Number(addr.latitude) !== 0;
    setNewAddressForm({
      label: addr.label || "Rumah",
      recipient_name: addr.recipient_name || "",
      recipient_phone: addr.recipient_phone || "",
      address: addr.address || "",
      latitude: hasCoords ? Number(addr.latitude) : null,
      longitude: hasCoords ? Number(addr.longitude) : null,
      is_default: Boolean(addr.is_default),
    });
    setAddrEstimate(null);
    if (hasCoords) {
      requestAddressEstimate(Number(addr.latitude), Number(addr.longitude));
    }
    setShowAddAddressForm(true);
    setProfileFeedback({ type: "", text: "" });
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (addrEstimate?.is_within_range === false) {
      setProfileFeedback({
        type: "error",
        text: `Lokasi berada di luar jangkauan pengantaran (${addrEstimate.distance_km} km). Pilih titik di dalam radius apotek.`,
      });
      return;
    }
    try {
      setProfileSaving(true);
      setProfileFeedback({ type: "", text: "" });
      let lat = newAddressForm.latitude;
      let lng = newAddressForm.longitude;
      if ((!lat || !lng) && newAddressForm.address?.trim()) {
        try {
          const geo = await api.geocodeAddress(newAddressForm.address.trim());
          const first = Array.isArray(geo?.data) && geo.data[0];
          if (first) {
            lat = first.latitude;
            lng = first.longitude;
          }
        } catch {
          // fallback to backend default if geocode unavailable
        }
      }
      const payload = {
        label: newAddressForm.label || "Rumah",
        recipient_name: newAddressForm.recipient_name || user?.name || "Penerima",
        recipient_phone: newAddressForm.recipient_phone || user?.phone || "08123456789",
        address: newAddressForm.address,
        latitude: lat ?? undefined,
        longitude: lng ?? undefined,
        is_default: Boolean(newAddressForm.is_default),
      };
      if (editingAddressId) {
        await api.updateAddress(editingAddressId, payload);
      } else {
        await api.createAddress(payload);
      }
      setShowAddAddressForm(false);
      setEditingAddressId(null);
      setAddrEstimate(null);
      setNewAddressForm({
        label: "Rumah",
        recipient_name: user?.name || "",
        recipient_phone: user?.phone || "",
        address: "",
        latitude: null,
        longitude: null,
        is_default: false,
      });
      await fetchAddresses();
      setProfileFeedback({
        type: "success",
        text: editingAddressId
          ? "Alamat berhasil diperbarui."
          : "Alamat baru berhasil ditambahkan ke buku alamat.",
      });
    } catch (err) {
      setProfileFeedback({ type: "error", text: err.message || "Gagal menyimpan alamat." });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      setProfileSaving(true);
      setProfileFeedback({ type: "", text: "" });
      await updateProfile({ name: profileForm.name });
      setProfileFeedback({ type: "success", text: "Profil berhasil diperbarui." });
      setTimeout(() => {
        setIsProfileOpen(false);
      }, 900);
    } catch (err) {
      setProfileFeedback({ type: "error", text: err.message || "Gagal memperbarui profil" });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (passwordForm.new_password.length < 6) {
      setProfileFeedback({ type: "error", text: "Password baru minimal 6 karakter." });
      return;
    }
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      setProfileFeedback({ type: "error", text: "Konfirmasi password baru tidak cocok." });
      return;
    }

    try {
      setProfileSaving(true);
      setProfileFeedback({ type: "", text: "" });
      const res = await api.changePassword({
        current_password: passwordForm.current_password,
        new_password: passwordForm.new_password,
      });
      setProfileFeedback({
        type: "success",
        text: res?.message || "Kata sandi berhasil diperbarui.",
      });
      setPasswordForm({ current_password: "", new_password: "", confirm_password: "" });
    } catch (err) {
      setProfileFeedback({ type: "error", text: err.message || "Gagal mengubah kata sandi" });
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <>
      {/* DESKTOP NAVBAR + COMPACT MOBILE TOP HEADER */}
      <header className={`ml-header-wrap ${isHomeOverlay ? "is-overlay" : ""}`}>
        <div className="ml-container ml-header-inner">
          {/* Left: Apotek Hadinata Wordmark */}
          <div
            className="ml-header-left ml-brand-left"
            onClick={() =>
              onSelectTab(
                role === "admin"
                  ? "admin_dashboard"
                  : role === "kurir"
                  ? "courier_jobs"
                  : "home"
              )
            }
          >
            <div className="ml-brand-mark">
              <img src="/logo-apotek.png" alt="Logo Apotek Hadinata" className="ml-brand-logo" />
              <span>Apotek Hadinata</span>
            </div>
          </div>

          {/* Center: Desktop Navigation Links (hidden on mobile -> moved to bottom nav) */}
          <nav className="ml-desktop-nav" aria-label="Navigasi Utama">
            <button
              type="button"
              className={`ml-desktop-nav-link ${currentTab === "home" ? "active" : ""}`}
              onClick={() => onSelectTab("home")}
            >
              <Home size={16} />
              <span>Beranda</span>
            </button>
            <button
              type="button"
              className={`ml-desktop-nav-link ${currentTab === "catalog" ? "active" : ""}`}
              onClick={() => onSelectTab("catalog")}
            >
              <Store size={16} />
              <span>Produk</span>
            </button>
            {(!isAuthenticated || role === "user") && (
              <>
                <button
                  type="button"
                  className={`ml-desktop-nav-link ${currentTab === "orders" ? "active" : ""}`}
                  onClick={() => onSelectTab(isAuthenticated ? "orders" : "login")}
                >
                  <Package size={16} />
                  <span>Pesanan</span>
                </button>
                <button
                  type="button"
                  className={`ml-desktop-nav-link ${currentTab === "chat" ? "active" : ""}`}
                  onClick={() => onSelectTab(isAuthenticated ? "chat" : "login")}
                >
                  <MessageSquare size={16} />
                  <span>Konsultasi</span>
                </button>
              </>
            )}
          </nav>

          {/* Right: Notifications / Cart / Account / Logout */}
          <div className="ml-header-right">
            {isAuthenticated ? (
              <>
                {/* Notification Bell -> Full Page */}
                <button
                  type="button"
                  className={`ml-header-action ${currentTab === "notifications" ? "active" : ""}`}
                  onClick={handleOpenNotificationsPage}
                  aria-label="Notifikasi"
                  title="Buka Pusat Notifikasi"
                >
                  <span className="ml-cart-icon-wrap">
                    <Bell size={19} />
                    {unreadCount > 0 && <span className="ml-cart-badge">{unreadCount}</span>}
                  </span>
                </button>

                {/* Shopping Cart Icon + Rose Badge */}
                {role === "user" && (
                  <button
                    type="button"
                    className={`ml-cart-trigger ${currentTab === "cart" ? "active" : ""}`}
                    onClick={() => onSelectTab("cart")}
                    aria-label="Keranjang"
                    title="Keranjang"
                  >
                    <span className="ml-cart-icon-wrap">
                      <ShoppingBag size={20} />
                      {cartCount > 0 && (
                        <span key={cartCount} className="ml-cart-badge">
                          {cartCount}
                        </span>
                      )}
                    </span>
                  </button>
                )}

                {/* User Account Dropdown (Desktop; on mobile accessed via Bottom Nav 'Akun') */}
                <span className="admin-topbar-divider ml-desktop-only" aria-hidden="true" />
                <AccountMenu
                  className="ml-desktop-only"
                  isOverlay={isHomeOverlay}
                  name={user?.name || "Akun"}
                  email={user?.email}
                  subtitle={user?.email}
                  profileLabel={role === "admin" ? "Panel Admin" : role === "kurir" ? "Portal Kurir" : "Profil & Alamat"}
                  onOpenProfile={handleOpenProfile}
                  onLogout={logout}
                />
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="ml-header-action"
                  onClick={() => onSelectTab("login")}
                >
                  <User size={16} strokeWidth={1.5} />
                  <span>Masuk</span>
                </button>

                <button
                  type="button"
                  className="ml-cart-trigger"
                  onClick={() => onSelectTab("login")}
                  aria-label="Keranjang"
                  title="Masuk untuk melihat keranjang"
                >
                  <span className="ml-cart-icon-wrap">
                    <ShoppingBag size={20} />
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE BOTTOM NAVIGATION BAR (tampil otomatis di layar HP <= 860px) */}
      <nav className="ml-mobile-bottom-nav" aria-label="Navigasi Mobile">
        <button
          type="button"
          className={`ml-bottom-nav-item ${currentTab === "home" ? "active" : ""}`}
          onClick={() => onSelectTab("home")}
        >
          <Home size={20} />
          <span>Beranda</span>
        </button>

        <button
          type="button"
          className={`ml-bottom-nav-item ${currentTab === "catalog" ? "active" : ""}`}
          onClick={() => onSelectTab("catalog")}
        >
          <Store size={20} />
          <span>Produk</span>
        </button>

        {(!isAuthenticated || role === "user") && (
          <>
            <button
              type="button"
              className={`ml-bottom-nav-item ${currentTab === "orders" ? "active" : ""}`}
              onClick={() => onSelectTab(isAuthenticated ? "orders" : "login")}
            >
              <Package size={20} />
              <span>Pesanan</span>
            </button>

            <button
              type="button"
              className={`ml-bottom-nav-item ${currentTab === "chat" ? "active" : ""}`}
              onClick={() => onSelectTab(isAuthenticated ? "chat" : "login")}
            >
              <MessageSquare size={20} />
              <span>Chat</span>
            </button>
          </>
        )}

        <button
          type="button"
          className={`ml-bottom-nav-item ${isProfileOpen ? "active" : ""}`}
          onClick={() => (isAuthenticated ? handleOpenProfile() : onSelectTab("login"))}
        >
          <User size={20} />
          <span>{isAuthenticated ? "Akun" : "Masuk"}</span>
        </button>
      </nav>

      {/* MODAL: ACCOUNT CENTER (BIODATA, BUKU ALAMAT, KEAMANAN) */}
      {isProfileOpen && (
        <div
          className="modal-overlay prof-overlay"
          onClick={() => setIsProfileOpen(false)}
        >
          <div
            className={`prof-modal ${profileTab === "addresses" && showAddAddressForm ? "is-wide" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left Sidebar: Identity + Navigation */}
            <aside className="prof-sidebar">
              <div className="prof-sidebar-top">
                <div className="prof-identity">
                  <div className="prof-avatar" aria-hidden="true">
                    <span>{getInitials(user?.name || profileForm.name)}</span>
                    <span className="prof-avatar-dot" />
                  </div>
                  <div className="prof-identity-text">
                    <div className="prof-identity-name">{user?.name || "Akun Saya"}</div>
                    <div className="prof-identity-email">{user?.email || "-"}</div>
                    {user?.phone && (
                      <div className="prof-identity-phone">
                        <Phone size={11} strokeWidth={1.8} />
                        <span>{user.phone}</span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="prof-close-mobile"
                    aria-label="Tutup"
                    onClick={() => setIsProfileOpen(false)}
                  >
                    <X size={18} strokeWidth={1.8} />
                  </button>
                </div>

                <nav className="prof-nav" aria-label="Menu akun">
                  <button
                    type="button"
                    className={`prof-nav-item ${profileTab === "biodata" ? "is-active" : ""}`}
                    onClick={() => {
                      setProfileTab("biodata");
                      setProfileFeedback({ type: "", text: "" });
                    }}
                  >
                    <User size={16} strokeWidth={1.7} />
                    <span>Biodata Diri</span>
                  </button>

                  {role === "user" && (
                    <button
                      type="button"
                      className={`prof-nav-item ${profileTab === "addresses" ? "is-active" : ""}`}
                      onClick={() => {
                        setProfileTab("addresses");
                        setProfileFeedback({ type: "", text: "" });
                        fetchAddresses();
                      }}
                    >
                      <MapPin size={16} strokeWidth={1.7} />
                      <span>Buku Alamat</span>
                      {addresses.length > 0 && (
                        <span className="prof-nav-count">{addresses.length}</span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    className={`prof-nav-item ${profileTab === "password" ? "is-active" : ""}`}
                    onClick={() => {
                      setProfileTab("password");
                      setProfileFeedback({ type: "", text: "" });
                    }}
                  >
                    <Lock size={16} strokeWidth={1.7} />
                    <span>Kata Sandi</span>
                  </button>
                </nav>
              </div>

              <div className="prof-sidebar-footer">
                {role === "user" && (
                  <button
                    type="button"
                    className="prof-side-action"
                    onClick={() => {
                      setIsProfileOpen(false);
                      onSelectTab("orders");
                    }}
                  >
                    <Package size={15} strokeWidth={1.7} />
                    <span>Pesanan Saya</span>
                    <ChevronRight size={14} strokeWidth={1.7} style={{ marginLeft: "auto", opacity: 0.5 }} />
                  </button>
                )}
                <button
                  type="button"
                  className="prof-side-logout"
                  onClick={() => {
                    setIsProfileOpen(false);
                    logout();
                  }}
                >
                  <LogOut size={15} strokeWidth={1.7} />
                  <span>Keluar Akun</span>
                </button>
              </div>
            </aside>

            {/* Right Main Content Pane */}
            <section className="prof-main">
              <header className="prof-main-header">
                <div>
                  <h3 className="prof-main-title">
                    {profileTab === "biodata"
                      ? "Biodata Diri"
                      : profileTab === "addresses"
                      ? "Buku Alamat"
                      : "Ubah Kata Sandi"}
                  </h3>
                  <p className="prof-main-subtitle">
                    {profileTab === "biodata"
                      ? "Data identitas untuk pemesanan"
                      : profileTab === "addresses"
                      ? "Alamat & titik peta pengantaran"
                      : "Ubah kata sandi akun"}
                  </p>
                </div>
                <button
                  type="button"
                  className="prof-close-btn"
                  aria-label="Tutup"
                  onClick={() => setIsProfileOpen(false)}
                >
                  <X size={18} strokeWidth={1.8} />
                </button>
              </header>

              {/* TAB: BIODATA */}
              {profileTab === "biodata" && (
                <form className="prof-form-shell" onSubmit={handleSaveProfile}>
                  <div className="prof-main-body">
                    {profileFeedback.text && (
                      <div
                        className={`alert alert-${profileFeedback.type === "error" ? "danger" : "success"}`}
                        style={{ marginBottom: "16px" }}
                      >
                        {profileFeedback.type === "error" ? (
                          <AlertCircle size={16} />
                        ) : (
                          <CheckCircle2 size={16} />
                        )}
                        <span>{profileFeedback.text}</span>
                      </div>
                    )}

                    <div className="prof-verified-grid">
                      <div className="prof-verified-card">
                        <div className="prof-verified-label">
                          <Mail size={13} strokeWidth={1.7} />
                          <span>Email</span>
                          <span className="prof-verified-chip">Terverifikasi</span>
                        </div>
                        <div className="prof-verified-value">{user?.email || "-"}</div>
                      </div>
                      <div className="prof-verified-card">
                        <div className="prof-verified-label">
                          <Phone size={13} strokeWidth={1.7} />
                          <span>WhatsApp</span>
                          <span className="prof-verified-chip">Terverifikasi</span>
                        </div>
                        <div className="prof-verified-value is-num">{profileForm.phone || "-"}</div>
                      </div>
                    </div>

                    <div className="prof-field" style={{ marginBottom: 0 }}>
                      <label className="prof-label" htmlFor="prof-fullname">
                        Nama Lengkap
                      </label>
                      <input
                        id="prof-fullname"
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        className="prof-input"
                        placeholder="Masukkan nama lengkap"
                        value={profileForm.name}
                        onChange={(e) => setProfileForm({ ...profileForm, name: sanitizePersonName(e.target.value) })}
                      />
                    </div>
                  </div>

                  <div className="prof-main-footer">
                    <button
                      type="button"
                      className="prof-btn-ghost"
                      onClick={() => setIsProfileOpen(false)}
                    >
                      Batal
                    </button>
                    <button type="submit" className="prof-btn-primary" disabled={profileSaving}>
                      {profileSaving ? "Menyimpan..." : "Simpan Perubahan"}
                    </button>
                  </div>
                </form>
              )}

              {/* TAB: BUKU ALAMAT */}
              {profileTab === "addresses" && (
                <div className="prof-form-shell">
                  <div className="prof-main-body">
                    {profileFeedback.text && (
                      <div
                        className={`alert alert-${profileFeedback.type === "error" ? "danger" : "success"}`}
                        style={{ marginBottom: "16px" }}
                      >
                        {profileFeedback.type === "error" ? (
                          <AlertCircle size={16} />
                        ) : (
                          <CheckCircle2 size={16} />
                        )}
                        <span>{profileFeedback.text}</span>
                      </div>
                    )}

                    <div className="prof-addr-toolbar">
                      <span className="prof-addr-count">
                        {addresses.length > 0
                          ? `${addresses.length} alamat tersimpan`
                          : "Belum ada alamat tersimpan"}
                      </span>
                      <button
                        type="button"
                        className={showAddAddressForm ? "prof-btn-ghost is-sm" : "prof-btn-outline is-sm"}
                        onClick={() => {
                          if (showAddAddressForm) {
                            setShowAddAddressForm(false);
                            setEditingAddressId(null);
                            setAddrEstimate(null);
                          } else {
                            setEditingAddressId(null);
                            setAddrEstimate(null);
                            setNewAddressForm({
                              label: "Rumah",
                              recipient_name: user?.name || "",
                              recipient_phone: user?.phone || "",
                              address: "",
                              latitude: null,
                              longitude: null,
                              is_default: addresses.length === 0,
                            });
                            setShowAddAddressForm(true);
                          }
                        }}
                      >
                        {showAddAddressForm ? <X size={13} strokeWidth={1.8} /> : <Plus size={14} strokeWidth={1.8} />}
                        <span>{showAddAddressForm ? "Batal" : "Tambah Alamat"}</span>
                      </button>
                    </div>

                    {showAddAddressForm && (
                      <form onSubmit={handleSaveAddress} className="prof-addr-form">
                        <div className="prof-addr-form-title">
                          {editingAddressId ? "Ubah Alamat" : "Alamat Pengantaran Baru"}
                        </div>

                        <div style={{ marginBottom: "12px" }}>
                          <DeliveryMapPicker
                            originLat={storeOrigin.lat}
                            originLng={storeOrigin.lng}
                            destLat={newAddressForm.latitude}
                            destLng={newAddressForm.longitude}
                            routeGeometry={addrEstimate?.route_geometry || null}
                            routeSource={addrEstimate?.route_source || "osrm"}
                            onSelectLocation={handleSelectAddressPin}
                            onDetectGps={handleDetectAddressGps}
                            detectingGps={detectingGps}
                          />
                        </div>

                        {addrEstimate?.is_within_range === false && (
                          <div
                            className="alert alert-danger"
                            style={{ marginBottom: "12px", padding: "8px 12px", fontSize: "0.78rem" }}
                          >
                            <MapPin size={14} />
                            <span>
                              Lokasi di luar jangkauan pengantaran ({addrEstimate.distance_km} km).
                            </span>
                          </div>
                        )}

                        <div className="prof-field-grid">
                          <div className="prof-field" style={{ marginBottom: 0 }}>
                            <label className="prof-label">Simpan Sebagai</label>
                            <input
                              type="text"
                              required
                              minLength={2}
                              maxLength={30}
                              className="prof-input"
                              placeholder="Rumah / Kantor"
                              value={newAddressForm.label}
                              onChange={(e) =>
                                setNewAddressForm({ ...newAddressForm, label: sanitizeAddressLabel(e.target.value) })
                              }
                            />
                          </div>
                          <div className="prof-field" style={{ marginBottom: 0 }}>
                            <label className="prof-label">Nomor HP Penerima</label>
                            <input
                              type="tel"
                              inputMode="tel"
                              required
                              minLength={9}
                              maxLength={18}
                              className="prof-input"
                              placeholder="08xxxxxxxxxx"
                              value={newAddressForm.recipient_phone}
                              onChange={(e) =>
                                setNewAddressForm({
                                  ...newAddressForm,
                                  recipient_phone: sanitizePhone(e.target.value),
                                })
                              }
                            />
                          </div>
                        </div>

                        <div className="prof-field" style={{ marginTop: "10px" }}>
                          <label className="prof-label">Nama Penerima</label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={80}
                            className="prof-input"
                            placeholder="Nama penerima"
                            value={newAddressForm.recipient_name}
                            onChange={(e) =>
                              setNewAddressForm({
                                ...newAddressForm,
                                recipient_name: sanitizePersonName(e.target.value),
                              })
                            }
                          />
                        </div>

                        <div className="prof-field" style={{ marginBottom: "10px" }}>
                          <label className="prof-label">Alamat Lengkap</label>
                          <textarea
                            rows={2}
                            required
                            className="prof-textarea"
                            placeholder="Nama jalan, nomor rumah, patokan"
                            value={newAddressForm.address}
                            onChange={(e) => {
                              manualAddrEditRef.current = true;
                              setNewAddressForm({ ...newAddressForm, address: e.target.value });
                            }}
                          />
                        </div>

                        <div className="prof-addr-form-footer">
                          <label className="prof-checkbox-label">
                            <input
                              type="checkbox"
                              checked={newAddressForm.is_default}
                              onChange={(e) =>
                                setNewAddressForm({ ...newAddressForm, is_default: e.target.checked })
                              }
                            />
                            <span>Jadikan alamat utama</span>
                          </label>
                          <button
                            type="submit"
                            className="prof-btn-primary is-sm"
                            disabled={profileSaving || addrEstimate?.is_within_range === false}
                          >
                            {profileSaving ? "Menyimpan..." : "Simpan Alamat"}
                          </button>
                        </div>
                      </form>
                    )}

                    {loadingAddresses ? (
                      <div className="prof-empty-state">
                        <div className="spinner-sm" style={{ margin: "0 auto 8px" }} />
                        <span>Memuat daftar alamat...</span>
                      </div>
                    ) : addresses.length === 0 ? (
                      <div className="prof-empty-state">
                        <MapPin size={22} strokeWidth={1.5} style={{ color: "#94a3b8", marginBottom: "8px" }} />
                        <div style={{ fontWeight: 600, color: "#0f172a", marginBottom: "4px" }}>
                          Belum ada alamat tersimpan
                        </div>
                        <span>Tambahkan alamat agar proses checkout lebih cepat</span>
                      </div>
                    ) : (
                      <div className="prof-addr-list">
                        {addresses.map((addr) => {
                          const hasPin = Boolean(Number(addr.latitude) && Number(addr.longitude));
                          return (
                            <article
                              key={addr.id}
                              className={`prof-addr-card ${addr.is_default ? "is-default" : ""}`}
                            >
                              <div className="prof-addr-top">
                                <div className="prof-addr-badges">
                                  <span className="prof-addr-label">{addr.label}</span>
                                  {addr.is_default && <span className="prof-pill-primary">Utama</span>}
                                  {hasPin && (
                                    <span className="prof-pill-pin">
                                      <MapPin size={11} strokeWidth={1.8} />
                                      Titik peta
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="prof-addr-recipient">
                                <span>{addr.recipient_name}</span>
                                <span className="prof-dot">·</span>
                                <span className="is-num">{addr.recipient_phone}</span>
                              </div>
                              <p className="prof-addr-text">{addr.address}</p>

                              <div className="prof-addr-actions">
                                <button
                                  type="button"
                                  className="prof-addr-link"
                                  onClick={() => handleStartEditAddress(addr)}
                                >
                                  <Pencil size={13} strokeWidth={1.7} />
                                  <span>Ubah</span>
                                </button>
                                {!addr.is_default && (
                                  <button
                                    type="button"
                                    className="prof-addr-link"
                                    onClick={() => handleSetDefaultAddress(addr.id)}
                                  >
                                    <Star size={13} strokeWidth={1.7} />
                                    <span>Jadikan Utama</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="prof-addr-link is-danger"
                                  style={{ marginLeft: "auto" }}
                                  onClick={() => handleDeleteAddress(addr.id)}
                                >
                                  <Trash2 size={13} strokeWidth={1.7} />
                                  <span>Hapus</span>
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: KEAMANAN / KATA SANDI */}
              {profileTab === "password" && (
                <form className="prof-form-shell" onSubmit={handleChangePassword}>
                  <div className="prof-main-body">
                    {profileFeedback.text && (
                      <div
                        className={`alert alert-${profileFeedback.type === "error" ? "danger" : "success"}`}
                        style={{ marginBottom: "16px" }}
                      >
                        {profileFeedback.type === "error" ? (
                          <AlertCircle size={16} />
                        ) : (
                          <CheckCircle2 size={16} />
                        )}
                        <span>{profileFeedback.text}</span>
                      </div>
                    )}

                    <div className="prof-field">
                      <label className="prof-label" htmlFor="prof-pwd-current">
                        Kata Sandi Saat Ini
                      </label>
                      <div className="prof-pwd-wrap">
                        <input
                          id="prof-pwd-current"
                          type={showPwd.current ? "text" : "password"}
                          required
                          className="prof-input has-icon-right"
                          placeholder="Masukkan kata sandi saat ini"
                          value={passwordForm.current_password}
                          onChange={(e) =>
                            setPasswordForm({ ...passwordForm, current_password: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="prof-pwd-toggle"
                          aria-label={showPwd.current ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                          onClick={() => setShowPwd((p) => ({ ...p, current: !p.current }))}
                        >
                          {showPwd.current ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="prof-field">
                      <label className="prof-label" htmlFor="prof-pwd-new">
                        Kata Sandi Baru
                      </label>
                      <div className="prof-pwd-wrap">
                        <input
                          id="prof-pwd-new"
                          type={showPwd.next ? "text" : "password"}
                          required
                          minLength={6}
                          className="prof-input has-icon-right"
                          placeholder="Minimal 6 karakter"
                          value={passwordForm.new_password}
                          onChange={(e) =>
                            setPasswordForm({ ...passwordForm, new_password: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="prof-pwd-toggle"
                          aria-label={showPwd.next ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                          onClick={() => setShowPwd((p) => ({ ...p, next: !p.next }))}
                        >
                          {showPwd.next ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="prof-field" style={{ marginBottom: 0 }}>
                      <label className="prof-label" htmlFor="prof-pwd-confirm">
                        Konfirmasi Kata Sandi Baru
                      </label>
                      <div className="prof-pwd-wrap">
                        <input
                          id="prof-pwd-confirm"
                          type={showPwd.confirm ? "text" : "password"}
                          required
                          minLength={6}
                          className="prof-input has-icon-right"
                          placeholder="Ketik ulang kata sandi baru"
                          value={passwordForm.confirm_password}
                          onChange={(e) =>
                            setPasswordForm({ ...passwordForm, confirm_password: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="prof-pwd-toggle"
                          aria-label={showPwd.confirm ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                          onClick={() => setShowPwd((p) => ({ ...p, confirm: !p.confirm }))}
                        >
                          {showPwd.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      <span className="prof-hint">
                        Minimal 6 karakter
                      </span>
                    </div>
                  </div>

                  <div className="prof-main-footer">
                    <button
                      type="button"
                      className="prof-btn-ghost"
                      onClick={() => setIsProfileOpen(false)}
                    >
                      Batal
                    </button>
                    <button type="submit" className="prof-btn-primary" disabled={profileSaving}>
                      {profileSaving ? "Memperbarui..." : "Perbarui Kata Sandi"}
                    </button>
                  </div>
                </form>
              )}

              {/* Mobile-only footer logout */}
              <div className="prof-mobile-logout-bar">
                <button
                  type="button"
                  className="prof-side-logout"
                  onClick={() => {
                    setIsProfileOpen(false);
                    logout();
                  }}
                >
                  <LogOut size={15} strokeWidth={1.7} />
                  <span>Keluar Akun</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  );
};
