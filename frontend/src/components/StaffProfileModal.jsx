import React, { useState } from "react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import {
  sanitizePersonName,
  sanitizeEmail,
  isValidPersonName,
  isValidEmail,
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
} from "../utils/inputSanitizers";
import {
  User,
  Lock,
  LogOut,
  X,
  CheckCircle2,
  AlertCircle,
  Mail,
  Phone,
  Eye,
  EyeOff,
  Truck,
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

export const StaffProfileModal = ({ isOpen, onClose, user, roleLabel, onLogout }) => {
  const { updateProfile } = useAuth();
  const { showToast } = useDialog();
  const canEditName = user?.role === "admin";
  const [tab, setTab] = useState("profile");
  const [draftName, setDraftName] = useState(null);
  const [draftEmail, setDraftEmail] = useState(null);
  const [pwdForm, setPwdForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [showPwd, setShowPwd] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  if (!isOpen) return null;

  const displayName = draftName ?? (user?.name || "");
  const trimmedName = displayName.trim().replace(/\s+/g, " ");
  const displayEmail = draftEmail ?? (user?.email || "");
  const trimmedEmail = displayEmail.trim().toLowerCase();
  const isProfileChanged =
    trimmedName !== String(user?.name || "").trim() ||
    trimmedEmail !== String(user?.email || "").trim().toLowerCase();

  const handleClose = () => {
    setDraftName(null);
    setDraftEmail(null);
    setFeedback({ type: "", text: "" });
    onClose();
  };

  const handleSaveName = async (e) => {
    e.preventDefault();
    setFeedback({ type: "", text: "" });
    if (!isValidPersonName(trimmedName)) {
      showToast("Nama hanya boleh berisi huruf (2–80 karakter).", "error");
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      showToast("Format email tidak valid.", "error");
      return;
    }
    try {
      setSaving(true);
      await updateProfile({ name: trimmedName, email: trimmedEmail });
      setDraftName(null);
      setDraftEmail(null);
      showToast("Profil akun berhasil diperbarui.", "success");
    } catch (err) {
      showToast(err.message || "Gagal memperbarui profil akun.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setFeedback({ type: "", text: "" });
    if (!isStrongPassword(pwdForm.new_password)) {
      showToast(STRONG_PASSWORD_MESSAGE, "error");
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      showToast("Konfirmasi kata sandi baru tidak cocok.", "error");
      return;
    }
    try {
      setSaving(true);
      await api.changePassword({
        current_password: pwdForm.current_password,
        new_password: pwdForm.new_password,
      });
      setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
      showToast("Kata sandi berhasil diperbarui.", "success");
    } catch (err) {
      showToast(err.message || "Gagal memperbarui kata sandi.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay prof-overlay" onClick={handleClose}>
      <div className="prof-modal" onClick={(e) => e.stopPropagation()}>
        {/* Left Sidebar: Identity + Navigation */}
        <aside className="prof-sidebar">
          <div className="prof-sidebar-top">
            <div className="prof-identity">
              <div className="prof-avatar" aria-hidden="true">
                <span>{getInitials(user?.name)}</span>
                <span className="prof-avatar-dot" />
              </div>
              <div className="prof-identity-text">
                <div className="prof-identity-name">{user?.name || "Akun Petugas"}</div>
                <div className="prof-identity-email">{user?.email || "-"}</div>
              </div>
              <button
                type="button"
                className="prof-close-mobile"
                aria-label="Tutup"
                onClick={handleClose}
              >
                <X size={18} strokeWidth={1.8} />
              </button>
            </div>

            <nav className="prof-nav" aria-label="Menu akun petugas">
              <button
                type="button"
                className={`prof-nav-item ${tab === "profile" ? "is-active" : ""}`}
                onClick={() => {
                  setTab("profile");
                  setFeedback({ type: "", text: "" });
                }}
              >
                <User size={16} strokeWidth={1.7} />
                <span>Biodata Diri</span>
              </button>
              <button
                type="button"
                className={`prof-nav-item ${tab === "password" ? "is-active" : ""}`}
                onClick={() => {
                  setTab("password");
                  setFeedback({ type: "", text: "" });
                }}
              >
                <Lock size={16} strokeWidth={1.7} />
                <span>Kata Sandi</span>
              </button>
            </nav>
          </div>

          <div className="prof-sidebar-footer">
            <button
              type="button"
              className="prof-side-logout"
              onClick={() => {
                handleClose();
                onLogout();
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
                {tab === "profile" ? "Biodata Diri" : "Ubah Kata Sandi"}
              </h3>
              <p className="prof-main-subtitle">
                {tab === "profile" ? "Informasi akun petugas" : "Ubah kata sandi akun"}
              </p>
            </div>
            <button
              type="button"
              className="prof-close-btn"
              aria-label="Tutup modal"
              onClick={handleClose}
            >
              <X size={18} strokeWidth={1.8} />
            </button>
          </header>

          {tab === "profile" ? (
            <form className="prof-form-shell" onSubmit={handleSaveName}>
              <div className="prof-main-body">
                {feedback.text && (
                  <div
                    className={`alert alert-${feedback.type === "error" ? "danger" : "success"}`}
                    style={{ marginBottom: "16px" }}
                  >
                    {feedback.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                    <span>{feedback.text}</span>
                  </div>
                )}

                {canEditName && (
                  <>
                    <div className="prof-field" style={{ marginBottom: "14px" }}>
                      <label className="prof-label" htmlFor="staff-display-name">
                        Nama Tampilan
                      </label>
                      <input
                        id="staff-display-name"
                        type="text"
                        className="prof-input"
                        value={displayName}
                        onChange={(e) => setDraftName(sanitizePersonName(e.target.value))}
                        maxLength={80}
                        required
                      />
                    </div>
                    <div className="prof-field" style={{ marginBottom: "18px" }}>
                      <label className="prof-label" htmlFor="staff-email">
                        Email
                      </label>
                      <input
                        id="staff-email"
                        type="email"
                        className="prof-input"
                        value={displayEmail}
                        onChange={(e) => setDraftEmail(sanitizeEmail(e.target.value))}
                        maxLength={100}
                        required
                      />
                    </div>
                  </>
                )}

                <div className="prof-verified-grid">
                  {!canEditName && (
                    <div className="prof-verified-card">
                      <div className="prof-verified-label">
                        <Mail size={13} strokeWidth={1.7} />
                        <span>Email</span>
                        <span className="prof-verified-chip">Aktif</span>
                      </div>
                      <div className="prof-verified-value">{user?.email || "-"}</div>
                    </div>
                  )}
                  <div className="prof-verified-card">
                    <div className="prof-verified-label">
                      <Phone size={13} strokeWidth={1.7} />
                      <span>No. Telepon</span>
                    </div>
                    <div className="prof-verified-value is-num">{user?.phone || "-"}</div>
                  </div>
                </div>

                <div className="prof-verified-grid" style={{ marginBottom: 0 }}>
                  {!canEditName && (
                    <div className="prof-verified-card">
                      <div className="prof-verified-label">
                        <User size={13} strokeWidth={1.7} />
                        <span>Nama Lengkap</span>
                      </div>
                      <div className="prof-verified-value">{user?.name || "-"}</div>
                    </div>
                  )}
                  {user?.license_plate && (
                    <div className="prof-verified-card">
                      <div className="prof-verified-label">
                        <Truck size={13} strokeWidth={1.7} />
                        <span>Plat Kendaraan</span>
                      </div>
                      <div className="prof-verified-value is-num">{user.license_plate}</div>
                    </div>
                  )}
                  {user?.address && (
                    <div
                      className="prof-verified-card"
                      style={{ gridColumn: "1 / -1" }}
                    >
                      <div className="prof-verified-label">
                        <span>Alamat</span>
                      </div>
                      <div className="prof-verified-value" style={{ fontWeight: 500, color: "#334155" }}>
                        {user.address}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className={`prof-main-footer ${!canEditName ? "is-close-only" : ""}`}>
                <button type="button" className="prof-btn-ghost" onClick={handleClose}>
                  Tutup
                </button>
                {canEditName && (
                  <button
                    type="submit"
                    className="prof-btn-primary"
                    disabled={saving || !isProfileChanged || !trimmedName || !trimmedEmail}
                  >
                    {saving ? "Menyimpan..." : "Simpan Perubahan"}
                  </button>
                )}
              </div>
            </form>
          ) : (
            <form className="prof-form-shell" onSubmit={handleChangePassword}>
              <div className="prof-main-body">
                {feedback.text && (
                  <div
                    className={`alert alert-${feedback.type === "error" ? "danger" : "success"}`}
                    style={{ marginBottom: "16px" }}
                  >
                    {feedback.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                    <span>{feedback.text}</span>
                  </div>
                )}

                <div className="prof-field">
                  <label className="prof-label" htmlFor="staff-pwd-current">
                    Kata Sandi Saat Ini
                  </label>
                  <div className="prof-pwd-wrap">
                    <input
                      id="staff-pwd-current"
                      type={showPwd.current ? "text" : "password"}
                      required
                      className="prof-input has-icon-right"
                      value={pwdForm.current_password}
                      onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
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
                  <label className="prof-label" htmlFor="staff-pwd-new">
                    Kata Sandi Baru
                  </label>
                  <div className="prof-pwd-wrap">
                    <input
                      id="staff-pwd-new"
                      type={showPwd.next ? "text" : "password"}
                      required
                      minLength={6}
                      className="prof-input has-icon-right"
                      value={pwdForm.new_password}
                      onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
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
                  <label className="prof-label" htmlFor="staff-pwd-confirm">
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <div className="prof-pwd-wrap">
                    <input
                      id="staff-pwd-confirm"
                      type={showPwd.confirm ? "text" : "password"}
                      required
                      minLength={6}
                      className="prof-input has-icon-right"
                      value={pwdForm.confirm_password}
                      onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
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
                <button type="button" className="prof-btn-ghost" onClick={onClose}>
                  Batal
                </button>
                <button type="submit" className="prof-btn-primary" disabled={saving}>
                  {saving ? "Memperbarui..." : "Perbarui Kata Sandi"}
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
                handleClose();
                onLogout();
              }}
            >
              <LogOut size={15} strokeWidth={1.7} />
              <span>Keluar Akun</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
