import React, { useState } from "react";
import { api } from "../services/api";
import { User, KeyRound, LogOut, X, CheckCircle2, AlertCircle } from "lucide-react";

export const StaffProfileModal = ({ isOpen, onClose, user, roleLabel, onLogout }) => {
  const [tab, setTab] = useState("profile");
  const [pwdForm, setPwdForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  if (!isOpen) return null;

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setFeedback({ type: "", text: "" });
    if (pwdForm.new_password.length < 6) {
      setFeedback({ type: "error", text: "Kata sandi baru minimal 6 karakter." });
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      setFeedback({ type: "error", text: "Konfirmasi kata sandi baru tidak cocok." });
      return;
    }
    try {
      setSaving(true);
      await api.changePassword({
        current_password: pwdForm.current_password,
        new_password: pwdForm.new_password,
      });
      setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
      setFeedback({ type: "success", text: "Kata sandi berhasil diperbarui." });
    } catch (err) {
      setFeedback({ type: "error", text: err.message || "Gagal memperbarui kata sandi." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-container" style={{ maxWidth: "480px" }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ fontSize: "1.02rem", fontWeight: 600 }}>Profil &amp; Keamanan</h3>
            <span style={{ fontSize: "0.76rem", color: "#6b7280" }}>
              {user?.email || "-"} • {roleLabel}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ color: "#b91c1c", padding: "5px 10px", fontSize: "0.76rem" }}
              onClick={() => {
                onClose();
                onLogout();
              }}
            >
              <LogOut size={13} /> Keluar
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{ background: "none", border: "none", cursor: "pointer", color: "#6b7280" }}
              aria-label="Tutup modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="admin-subtabs" style={{ padding: "0 20px", marginBottom: 0 }}>
          <button
            type="button"
            className={`admin-subtab-btn ${tab === "profile" ? "is-active" : ""}`}
            onClick={() => {
              setTab("profile");
              setFeedback({ type: "", text: "" });
            }}
          >
            <User size={14} strokeWidth={1.6} /> Profil Akun
          </button>
          <button
            type="button"
            className={`admin-subtab-btn ${tab === "password" ? "is-active" : ""}`}
            onClick={() => {
              setTab("password");
              setFeedback({ type: "", text: "" });
            }}
          >
            <KeyRound size={14} strokeWidth={1.6} /> Kata Sandi
          </button>
        </div>

        {tab === "profile" ? (
          <div className="modal-body">
            <div className="profile-info-grid">
              <div className="profile-info-item">
                <span className="profile-info-label">Nama Lengkap</span>
                <span className="profile-info-val">{user?.name || "-"}</span>
              </div>
              <div className="profile-info-item">
                <span className="profile-info-label">Peran</span>
                <span className="profile-info-val">{roleLabel}</span>
              </div>
              <div className="profile-info-item">
                <span className="profile-info-label">Email</span>
                <span className="profile-info-val">{user?.email || "-"}</span>
              </div>
              <div className="profile-info-item">
                <span className="profile-info-label">No. Telepon</span>
                <span className="profile-info-val">{user?.phone || "-"}</span>
              </div>
              {user?.license_plate && (
                <div className="profile-info-item">
                  <span className="profile-info-label">Plat Kendaraan</span>
                  <span className="profile-info-val">{user.license_plate}</span>
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ padding: "14px 0 0", marginTop: "12px" }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleChangePassword}>
            <div className="modal-body">
              {feedback.text && (
                <div
                  className={`alert alert-${feedback.type === "error" ? "danger" : "success"}`}
                  style={{ marginBottom: "14px" }}
                >
                  {feedback.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                  <span>{feedback.text}</span>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Kata Sandi Saat Ini</label>
                <input
                  type="password"
                  required
                  className="form-input"
                  value={pwdForm.current_password}
                  onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Kata Sandi Baru (min. 6 karakter)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  className="form-input"
                  value={pwdForm.new_password}
                  onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Konfirmasi Kata Sandi Baru</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  className="form-input"
                  value={pwdForm.confirm_password}
                  onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Kata Sandi"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
