import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import {
  Search,
  ShoppingBag,
  LogOut,
  User,
  Package,
  Truck,
  Layers,
  MessageSquare,
  Bell,
  LayoutDashboard,
  X,
  CheckCircle2,
  AlertCircle,
  Store,
  KeyRound,
  SlidersHorizontal,
  MapPin,
  Plus,
  Star,
  Menu,
  Pencil,
  ShieldCheck,
  Home,
} from "lucide-react";

export const Navbar = ({
  currentTab,
  onSelectTab,
  cartCount = 0,
  searchValue = "",
  onSearchChange,
  onSearchSubmit,
  isHomeOverlay = false,
}) => {
  const { user, isAuthenticated, role, logout, updateProfile } = useAuth();
  const { confirm } = useDialog();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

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
  const [newAddressForm, setNewAddressForm] = useState({
    label: "Rumah",
    recipient_name: "",
    recipient_phone: "",
    address: "",
    is_default: false,
  });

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
      is_default: false,
    });
    setShowAddAddressForm(false);
    setProfileFeedback({ type: "", text: "" });
    setIsProfileOpen(true);
    fetchAddresses();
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
    setNewAddressForm({
      label: addr.label || "Rumah",
      recipient_name: addr.recipient_name || "",
      recipient_phone: addr.recipient_phone || "",
      address: addr.address || "",
      is_default: Boolean(addr.is_default),
    });
    setShowAddAddressForm(true);
    setProfileFeedback({ type: "", text: "" });
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    try {
      setProfileSaving(true);
      setProfileFeedback({ type: "", text: "" });
      const payload = {
        label: newAddressForm.label || "Rumah",
        recipient_name: newAddressForm.recipient_name || user?.name || "Penerima",
        recipient_phone: newAddressForm.recipient_phone || user?.phone || "08123456789",
        address: newAddressForm.address,
        is_default: Boolean(newAddressForm.is_default),
      };
      if (editingAddressId) {
        await api.updateAddress(editingAddressId, payload);
      } else {
        await api.createAddress(payload);
      }
      setShowAddAddressForm(false);
      setEditingAddressId(null);
      setNewAddressForm({
        label: "Rumah",
        recipient_name: user?.name || "",
        recipient_phone: user?.phone || "",
        address: "",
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

  const handleFormSearch = (e) => {
    e.preventDefault();
    if (onSearchSubmit) {
      onSearchSubmit(searchValue);
    }
    setIsDrawerOpen(false);
  };

  const navigateFromDrawer = (tab) => {
    onSelectTab(tab);
    setIsDrawerOpen(false);
  };

  return (
    <>
      {/* MEDILAZAR MAIN HEADER (OVERLAY ON HERO / WHITE ON SUB-PAGES) */}
      <header className={`ml-header-wrap ${isHomeOverlay ? "is-overlay" : ""}`}>
        <div className="ml-container ml-header-inner">
          {/* Left: Teal Menu Pill */}
          <div className="ml-header-left">
            <button
              type="button"
              className="ml-menu-pill"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Buka Menu Navigasi"
            >
              <Menu size={17} />
              <span>Menu</span>
            </button>
          </div>

          {/* Center: Apotek Hadinata Wordmark */}
          <div
            className="ml-brand-center"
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

          {/* Right: Auth / Profile / Notifications / Cart */}
          <div className="ml-header-right">
            {isAuthenticated ? (
              <>
                {role === "user" && (
                  <>
                    <button
                      type="button"
                      className="ml-header-action"
                      onClick={() => onSelectTab("catalog")}
                      title="Katalog Obat & Vitamin"
                    >
                      <Store size={18} />
                      <span className="nav-btn-label">Katalog</span>
                    </button>
                    <button
                      type="button"
                      className="ml-header-action"
                      onClick={() => onSelectTab("orders")}
                      title="Pesanan Saya"
                    >
                      <Package size={18} />
                      <span className="nav-btn-label">Pesanan</span>
                    </button>
                  </>
                )}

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

                {/* User Account Button */}
                <button
                  type="button"
                  className="ml-header-action"
                  onClick={handleOpenProfile}
                  title="Pengaturan Profil & Buku Alamat"
                >
                  <User size={18} />
                  <span>{user?.name?.split(" ")[0] || "Akun"}</span>
                </button>

                {/* Shopping Cart Icon + Rose Badge */}
                {role === "user" && (
                  <button
                    type="button"
                    className="ml-cart-trigger"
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

                <button
                  type="button"
                  className="ml-header-action"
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
                  onClick={() => onSelectTab("catalog")}
                  title="Katalog Obat"
                >
                  <Store size={18} />
                  <span className="nav-btn-label">Katalog</span>
                </button>

                <button
                  type="button"
                  className="ml-header-action"
                  onClick={() => onSelectTab("login")}
                >
                  <User size={18} />
                  <span>MASUK / DAFTAR</span>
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

      {/* SLIDE-OUT MEDILAZAR MENU DRAWER */}
      {isDrawerOpen && (
        <div className="ml-drawer-backdrop" onClick={() => setIsDrawerOpen(false)}>
          <div className="ml-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingBottom: "16px",
                marginBottom: "16px",
                borderBottom: "1px solid #eaeaea",
              }}
            >
              <div className="ml-brand-mark" style={{ fontSize: "20px" }}>
                <img
                  src="/logo-apotek.png"
                  alt="Logo Apotek Hadinata"
                  className="ml-brand-logo"
                  style={{ width: "26px", height: "26px" }}
                />
                <span>Apotek Hadinata</span>
              </div>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                style={{
                  background: "#f3f5f9",
                  border: "none",
                  borderRadius: "50%",
                  width: "32px",
                  height: "32px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Search inside Drawer */}
            <form onSubmit={handleFormSearch} style={{ marginBottom: "18px", display: "flex", gap: "6px" }}>
              <input
                type="text"
                className="form-input"
                placeholder="Cari obat..."
                value={searchValue}
                onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm" style={{ padding: "0 12px" }}>
                <Search size={15} />
              </button>
            </form>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1 }}>
              {(!isAuthenticated || role === "user") && (
                <>
                  <button
                    type="button"
                    className={`ml-drawer-nav-item ${currentTab === "home" ? "active" : ""}`}
                    onClick={() => navigateFromDrawer("home")}
                  >
                    <Home size={17} /> Beranda
                  </button>
                  <button
                    type="button"
                    className={`ml-drawer-nav-item ${currentTab === "catalog" ? "active" : ""}`}
                    onClick={() => navigateFromDrawer("catalog")}
                  >
                    <Store size={17} /> Katalog Obat &amp; Vitamin
                  </button>
                  <button
                    type="button"
                    className={`ml-drawer-nav-item ${currentTab === "chat" ? "active" : ""}`}
                    onClick={() => navigateFromDrawer(isAuthenticated ? "chat" : "login")}
                  >
                    <MessageSquare size={17} /> Konsultasi Obat
                  </button>
                  <button
                    type="button"
                    className={`ml-drawer-nav-item ${currentTab === "orders" ? "active" : ""}`}
                    onClick={() => navigateFromDrawer(isAuthenticated ? "orders" : "login")}
                  >
                    <Package size={17} /> Pesanan Saya
                  </button>
                  <button
                    type="button"
                    className={`ml-drawer-nav-item ${currentTab === "cart" ? "active" : ""}`}
                    onClick={() => navigateFromDrawer(isAuthenticated ? "cart" : "login")}
                  >
                    <ShoppingBag size={17} /> Troli Belanja {cartCount > 0 ? `(${cartCount})` : ""}
                  </button>
                  {isAuthenticated && (
                    <button
                      type="button"
                      className={`ml-drawer-nav-item ${currentTab === "notifications" ? "active" : ""}`}
                      onClick={() => navigateFromDrawer("notifications")}
                    >
                      <Bell size={17} /> Notifikasi {unreadCount > 0 ? `(${unreadCount})` : ""}
                    </button>
                  )}
                </>
              )}

              {role === "user" && (
                <button
                  type="button"
                  className="ml-drawer-nav-item"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    handleOpenProfile();
                  }}
                >
                  <MapPin size={17} /> Profil &amp; Buku Alamat
                </button>
              )}

              {role === "admin" && (
                <>
                  <button
                    type="button"
                    className="ml-drawer-nav-item"
                    onClick={() => navigateFromDrawer("admin_dashboard")}
                  >
                    <LayoutDashboard size={17} /> Panel Admin Apotek
                  </button>
                  <button
                    type="button"
                    className="ml-drawer-nav-item"
                    onClick={() => navigateFromDrawer("admin_medicines")}
                  >
                    <Layers size={17} /> Inventori FEFO
                  </button>
                  <button
                    type="button"
                    className="ml-drawer-nav-item"
                    onClick={() => navigateFromDrawer("admin_settings")}
                  >
                    <SlidersHorizontal size={17} /> Pengaturan &amp; Kurir
                  </button>
                </>
              )}

              {role === "kurir" && (
                <button
                  type="button"
                  className="ml-drawer-nav-item"
                  onClick={() => navigateFromDrawer("courier_jobs")}
                >
                  <Truck size={17} /> Portal Kurir Internal
                </button>
              )}

              <div style={{ margin: "14px 0", borderTop: "1px solid #eaeaea" }} />

              <div style={{ fontSize: "11px", fontWeight: 700, color: "#9ba3b4", padding: "0 14px 4px", textTransform: "uppercase" }}>
                Portal Petugas
              </div>
              <button
                type="button"
                className="ml-drawer-nav-item"
                onClick={() => navigateFromDrawer("admin_dashboard")}
              >
                <ShieldCheck size={17} /> Portal Admin
              </button>
              <button
                type="button"
                className="ml-drawer-nav-item"
                onClick={() => navigateFromDrawer("courier_jobs")}
              >
                <Truck size={17} /> Portal Kurir
              </button>
            </div>

            {isAuthenticated ? (
              <button
                type="button"
                className="btn btn-secondary btn-block"
                style={{ marginTop: "16px" }}
                onClick={() => {
                  setIsDrawerOpen(false);
                  logout();
                }}
              >
                <LogOut size={15} /> Keluar Akun
              </button>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "16px" }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigateFromDrawer("login")}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => navigateFromDrawer("register")}
                >
                  Daftar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: EDIT USER PROFILE & CHANGE PASSWORD */}
      {isProfileOpen && (
        <div className="modal-overlay" onClick={() => setIsProfileOpen(false)}>
          <div className="modal-container" style={{ maxWidth: "540px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: "1.05rem" }}>Pengaturan Profil & Keamanan</h3>
                <span style={{ fontSize: "0.76rem", color: "var(--color-text-muted)" }}>
                  {user?.email} • Peran: {role}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsProfileOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Tab Switcher */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: role === "user" ? "1fr 1.15fr 1fr" : "1fr 1fr",
                gap: "8px",
                padding: "12px 20px 0",
              }}
            >
              <button
                type="button"
                className={`btn btn-sm ${profileTab === "biodata" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setProfileTab("biodata");
                  setProfileFeedback({ type: "", text: "" });
                }}
              >
                <User size={14} /> Biodata
              </button>
              {role === "user" && (
                <button
                  type="button"
                  className={`btn btn-sm ${profileTab === "addresses" ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => {
                    setProfileTab("addresses");
                    setProfileFeedback({ type: "", text: "" });
                    fetchAddresses();
                  }}
                >
                  <MapPin size={14} /> Buku Alamat
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm ${profileTab === "password" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => {
                  setProfileTab("password");
                  setProfileFeedback({ type: "", text: "" });
                }}
              >
                <KeyRound size={14} /> Password
              </button>
            </div>

            {profileTab === "addresses" && (
              <div className="modal-body" style={{ maxHeight: "65vh", overflowY: "auto" }}>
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
                  <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--color-text-main)" }}>
                    Buku Alamat Pengantaran
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      if (showAddAddressForm) {
                        setShowAddAddressForm(false);
                        setEditingAddressId(null);
                      } else {
                        setEditingAddressId(null);
                        setNewAddressForm({
                          label: "Rumah",
                          recipient_name: user?.name || "",
                          recipient_phone: user?.phone || "",
                          address: "",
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
                  <form onSubmit={handleSaveAddress} style={{ background: "var(--color-bg)", border: "1px solid var(--color-border)", padding: "14px", borderRadius: "var(--radius-sm)", marginBottom: "16px" }}>
                    <div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "10px", color: "#1d2a38" }}>
                      {editingAddressId ? "Ubah Alamat Pengantaran" : "Tambah Alamat Baru"}
                    </div>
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
                      <label className="form-label" style={{ fontSize: "0.75rem" }}>Alamat Lengkap</label>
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
