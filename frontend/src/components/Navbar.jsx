import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import { DeliveryMapPicker } from "./DeliveryMapPicker";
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
  KeyRound,
  MapPin,
  Plus,
  Star,
  Pencil,
  Trash2,
  Home,
} from "lucide-react";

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
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState({ type: "", text: "" });

  // Saved Addresses State for Profile Modal
  const [addresses, setAddresses] = useState([]);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [showAddAddressForm, setShowAddAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [storeOrigin, setStoreOrigin] = useState({ lat: -2.5332, lng: 112.9561 });
  const [detectingGps, setDetectingGps] = useState(false);
  const [addrEstimate, setAddrEstimate] = useState(null);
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
    if (role !== "user") return;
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
      message: "Alamat yang dihapus tidak dapat dikembalikan ke buku alamat Anda.",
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
      await updateProfile({ name: profileForm.name, address: profileForm.address });
      setProfileFeedback({ type: "success", text: "Profil & alamat utama berhasil diperbarui." });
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
        text: res?.message || "Password akun berhasil diperbarui.",
      });
      setPasswordForm({ current_password: "", new_password: "", confirm_password: "" });
    } catch (err) {
      setProfileFeedback({ type: "error", text: err.message || "Gagal mengubah password" });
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
              <span>Katalog</span>
            </button>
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
                    aria-label="Troli Belanja"
                    title="Troli Belanja"
                  >
                    <span className="ml-cart-icon-wrap">
                      <ShoppingBag size={20} />
                      {cartCount > 0 && <span className="ml-cart-badge">{cartCount}</span>}
                    </span>
                  </button>
                )}

                {/* User Account Button (Desktop; on mobile accessed via Bottom Nav 'Akun') */}
                <button
                  type="button"
                  className="ml-header-action ml-desktop-only"
                  onClick={handleOpenProfile}
                  title="Pengaturan Profil & Buku Alamat"
                >
                  <User size={18} />
                  <span>{user?.name?.split(" ")[0] || "Akun"}</span>
                </button>

                <button
                  type="button"
                  className="ml-header-action ml-desktop-only"
                  onClick={logout}
                  aria-label="Keluar"
                  title="Keluar"
                >
                  <LogOut size={17} />
                </button>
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
                  aria-label="Troli Belanja"
                  title="Masuk untuk melihat troli"
                >
                  <span className="ml-cart-icon-wrap">
                    <ShoppingBag size={20} />
                    <span className="ml-cart-badge">0</span>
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
          <span>Katalog</span>
        </button>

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

        <button
          type="button"
          className={`ml-bottom-nav-item ${isProfileOpen ? "active" : ""}`}
          onClick={() => (isAuthenticated ? handleOpenProfile() : onSelectTab("login"))}
        >
          <User size={20} />
          <span>{isAuthenticated ? "Akun" : "Masuk"}</span>
        </button>
      </nav>

      {/* MODAL: EDIT USER PROFILE & CHANGE PASSWORD */}
      {isProfileOpen && (
        <div className="modal-overlay" onClick={() => setIsProfileOpen(false)}>
          <div
            className="modal-container"
            style={{ maxWidth: profileTab === "addresses" && showAddAddressForm ? "660px" : "520px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: "1.02rem", fontWeight: 600 }}>Profil &amp; Keamanan</h3>
                <span style={{ fontSize: "0.76rem", color: "#6b7280" }}>
                  {user?.email} • Pelanggan
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ color: "#b91c1c", padding: "5px 10px", fontSize: "0.76rem" }}
                  onClick={() => {
                    setIsProfileOpen(false);
                    logout();
                  }}
                >
                  <LogOut size={13} /> Keluar
                </button>
                <button
                  type="button"
                  onClick={() => setIsProfileOpen(false)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "#6b7280" }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Unified Modal Tab Switcher */}
            <div className="admin-subtabs" style={{ padding: "0 20px", marginBottom: 0 }}>
              <button
                type="button"
                className={`admin-subtab-btn ${profileTab === "biodata" ? "is-active" : ""}`}
                onClick={() => {
                  setProfileTab("biodata");
                  setProfileFeedback({ type: "", text: "" });
                }}
              >
                <User size={14} strokeWidth={1.6} /> Biodata
              </button>
              {role === "user" && (
                <button
                  type="button"
                  className={`admin-subtab-btn ${profileTab === "addresses" ? "is-active" : ""}`}
                  onClick={() => {
                    setProfileTab("addresses");
                    setProfileFeedback({ type: "", text: "" });
                    fetchAddresses();
                  }}
                >
                  <MapPin size={14} strokeWidth={1.6} /> Buku Alamat
                </button>
              )}
              <button
                type="button"
                className={`admin-subtab-btn ${profileTab === "password" ? "is-active" : ""}`}
                onClick={() => {
                  setProfileTab("password");
                  setProfileFeedback({ type: "", text: "" });
                }}
              >
                <KeyRound size={14} strokeWidth={1.6} /> Kata Sandi
              </button>
            </div>

            {profileTab === "addresses" && (
              <div className="modal-body" style={{ maxHeight: "72vh", overflowY: "auto" }}>
                {profileFeedback.text && (
                  <div
                    className={`alert alert-${profileFeedback.type === "error" ? "danger" : "success"}`}
                    style={{ marginBottom: "14px" }}
                  >
                    {profileFeedback.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                    <span>{profileFeedback.text}</span>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                  <div>
                    <span style={{ fontSize: "0.86rem", fontWeight: 600, color: "#111827", display: "block" }}>
                      Buku Alamat Pengantaran
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "#6b7280" }}>
                      Simpan titik peta sekaligus agar ongkir otomatis terhitung saat checkout
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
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
                          is_default: false,
                        });
                        setShowAddAddressForm(true);
                      }
                    }}
                  >
                    <Plus size={13} />
                    {showAddAddressForm ? "Batal" : "Tambah Alamat"}
                  </button>
                </div>

                {showAddAddressForm && (
                  <form onSubmit={handleSaveAddress} style={{ background: "#f7f9f8", border: "1px solid rgba(17,24,39,0.09)", padding: "16px", borderRadius: "10px", marginBottom: "16px" }}>
                    <div style={{ fontSize: "0.84rem", fontWeight: 600, marginBottom: "12px", color: "#111827" }}>
                      {editingAddressId ? "Ubah Alamat & Titik Peta" : "Tambah Alamat & Titik Peta Baru"}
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

                    {addrEstimate && (
                      <div
                        className={`alert ${addrEstimate.is_within_range === false ? "alert-danger" : "alert-success"}`}
                        style={{ marginBottom: "12px", padding: "8px 12px", fontSize: "0.78rem" }}
                      >
                        <MapPin size={14} />
                        <span>
                          {addrEstimate.is_within_range === false
                            ? `Jarak rute ${addrEstimate.distance_km} km melebihi batas maksimal pengantaran apotek.`
                            : `Titik terkunci • Jarak rute ${addrEstimate.distance_km} km • Estimasi ongkir Rp ${Number(addrEstimate.shipping_cost || 0).toLocaleString("id-ID")}`}
                        </span>
                      </div>
                    )}

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ fontSize: "0.75rem" }}>Label (Rumah/Kantor)</label>
                        <input
                          type="text"
                          required
                          className="form-input"
                          placeholder="Contoh: Rumah"
                          value={newAddressForm.label}
                          onChange={(e) => setNewAddressForm({ ...newAddressForm, label: e.target.value })}
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" style={{ fontSize: "0.75rem" }}>Nomor HP Penerima</label>
                        <input
                          type="tel"
                          required
                          className="form-input"
                          placeholder="08xxxxxxxxxx"
                          value={newAddressForm.recipient_phone}
                          onChange={(e) => setNewAddressForm({ ...newAddressForm, recipient_phone: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="form-group" style={{ marginBottom: "10px" }}>
                      <label className="form-label" style={{ fontSize: "0.75rem" }}>Nama Penerima</label>
                      <input
                        type="text"
                        required
                        className="form-input"
                        placeholder="Nama lengkap penerima"
                        value={newAddressForm.recipient_name}
                        onChange={(e) => setNewAddressForm({ ...newAddressForm, recipient_name: e.target.value })}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: "10px" }}>
                      <label className="form-label" style={{ fontSize: "0.75rem" }}>Alamat Lengkap (terisi otomatis dari peta, bisa ditambah patokan)</label>
                      <textarea
                        rows={2}
                        required
                        className="form-textarea"
                        placeholder="Nama jalan, nomor rumah, RT/RW, patokan..."
                        value={newAddressForm.address}
                        onChange={(e) => setNewAddressForm({ ...newAddressForm, address: e.target.value })}
                      />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <label style={{ fontSize: "0.78rem", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={newAddressForm.is_default}
                          onChange={(e) => setNewAddressForm({ ...newAddressForm, is_default: e.target.checked })}
                        />
                        Jadikan alamat utama
                      </label>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={profileSaving}>
                        {profileSaving ? "Menyimpan..." : "Simpan Alamat"}
                      </button>
                    </div>
                  </form>
                )}

                {loadingAddresses ? (
                  <div style={{ textAlign: "center", padding: "20px" }}>
                    <div className="spinner-sm" style={{ margin: "0 auto 8px" }}></div>
                    <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>Memuat alamat...</span>
                  </div>
                ) : addresses.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "24px", color: "var(--color-text-muted)", fontSize: "0.85rem" }}>
                    Belum ada alamat tersimpan di buku alamat.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {addresses.map((addr) => (
                      <div
                        key={addr.id}
                        style={{
                          border: addr.is_default ? "1.5px solid var(--color-primary)" : "1px solid var(--color-border)",
                          borderRadius: "var(--radius-sm)",
                          padding: "12px",
                          background: addr.is_default ? "var(--color-primary-light)" : "var(--color-surface)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>{addr.label}</span>
                            {addr.is_default && (
                              <span className="badge badge-user" style={{ fontSize: "0.68rem" }}>
                                Utama
                              </span>
                            )}
                            {Number(addr.latitude) && Number(addr.longitude) ? (
                              <span className="badge" style={{ fontSize: "0.68rem", background: "#edf7f6", color: "#0f766e", border: "1px solid rgba(15,118,110,0.2)" }}>
                                <MapPin size={10} /> Titik peta tersimpan
                              </span>
                            ) : null}
                          </div>
                          <div style={{ display: "flex", gap: "6px" }}>
                            {!addr.is_default && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ padding: "2px 8px", fontSize: "0.72rem" }}
                                onClick={() => handleSetDefaultAddress(addr.id)}
                              >
                                <Star size={11} /> Jadikan Utama
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ padding: "2px 8px", fontSize: "0.72rem" }}
                              onClick={() => handleStartEditAddress(addr)}
                              title="Ubah alamat"
                            >
                              <Pencil size={11} /> Ubah
                            </button>
                            <button
                              type="button"
                              className="btn-icon-danger"
                              onClick={() => handleDeleteAddress(addr.id)}
                              title="Hapus alamat"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                        <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--color-text-main)" }}>
                          {addr.recipient_name} ({addr.recipient_phone})
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginTop: "4px" }}>
                          {addr.address}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="modal-footer" style={{ marginTop: "14px", padding: "10px 0 0" }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setIsProfileOpen(false)}
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}

            {profileTab === "biodata" && (
              <form onSubmit={handleSaveProfile}>
                <div className="modal-body">
                  {profileFeedback.text && (
                    <div
                      className={`alert alert-${profileFeedback.type === "error" ? "danger" : "success"}`}
                      style={{ marginBottom: "14px" }}
                    >
                      {profileFeedback.type === "error" ? (
                        <AlertCircle size={16} />
                      ) : (
                        <CheckCircle2 size={16} />
                      )}
                      <span>{profileFeedback.text}</span>
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label">Nama Lengkap</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      value={profileForm.name}
                      onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Nomor Telepon / WhatsApp</label>
                    <input
                      type="tel"
                      disabled
                      readOnly
                      className="form-input"
                      placeholder="08xxxxxxxxxx"
                      value={profileForm.phone}
                      style={{ background: "var(--color-bg)", cursor: "not-allowed", opacity: 0.8 }}
                    />
                    <span style={{ fontSize: "0.72rem", color: "var(--color-text-muted)", marginTop: "4px", display: "block" }}>
                      Email dan nomor WhatsApp terverifikasi tidak dapat diubah.
                    </span>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Alamat Pengiriman Utama</label>
                    <textarea
                      rows={3}
                      className="form-textarea"
                      placeholder="Alamat lengkap rumah atau kantor (otomatis terisi saat checkout)"
                      value={profileForm.address}
                      onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                    />
                  </div>
                </div>

                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setIsProfileOpen(false)}
                  >
                    Tutup
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={profileSaving}>
                    {profileSaving ? "Menyimpan..." : "Simpan Biodata"}
                  </button>
                </div>
              </form>
            )}

            {profileTab === "password" && (
              <form onSubmit={handleChangePassword}>
                <div className="modal-body">
                  {profileFeedback.text && (
                    <div
                      className={`alert alert-${profileFeedback.type === "error" ? "danger" : "success"}`}
                      style={{ marginBottom: "14px" }}
                    >
                      {profileFeedback.type === "error" ? (
                        <AlertCircle size={16} />
                      ) : (
                        <CheckCircle2 size={16} />
                      )}
                      <span>{profileFeedback.text}</span>
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label">Password Saat Ini *</label>
                    <input
                      type="password"
                      required
                      className="form-input"
                      placeholder="Masukkan password aktif Anda"
                      value={passwordForm.current_password}
                      onChange={(e) =>
                        setPasswordForm({ ...passwordForm, current_password: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Password Baru * (Min. 6 Karakter)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      className="form-input"
                      placeholder="Masukkan password baru"
                      value={passwordForm.new_password}
                      onChange={(e) =>
                        setPasswordForm({ ...passwordForm, new_password: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Konfirmasi Password Baru *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      className="form-input"
                      placeholder="Ketik ulang password baru"
                      value={passwordForm.confirm_password}
                      onChange={(e) =>
                        setPasswordForm({ ...passwordForm, confirm_password: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setIsProfileOpen(false)}
                  >
                    Tutup
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={profileSaving}>
                    {profileSaving ? "Memperbarui..." : "Perbarui Password"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
