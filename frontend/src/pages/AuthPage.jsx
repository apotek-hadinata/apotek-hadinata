import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import {
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  KeyRound,
} from "lucide-react";

export const AuthPage = ({ onSuccess }) => {
  const { login, register } = useAuth();
  const [authMode, setAuthMode] = useState("login"); // 'login' | 'register' | 'forgot' | 'reset'

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    address: "",
    role: "user",
    resetToken: "",
    newPassword: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [devResetToken, setDevResetToken] = useState("");

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      if (authMode === "login") {
        await login(formData.email, formData.password);
        if (onSuccess) onSuccess();
      } else if (authMode === "register") {
        await register(formData);
        setSuccess("Pendaftaran berhasil. Mengalihkan sesi akun...");
        setTimeout(async () => {
          await login(formData.email, formData.password);
          if (onSuccess) onSuccess();
        }, 1000);
      } else if (authMode === "forgot") {
        const res = await api.forgotPassword({ email: formData.email });
        if (res?.reset_token) {
          setDevResetToken(res.reset_token);
          setFormData((prev) => ({ ...prev, resetToken: res.reset_token }));
        }
        setSuccess(
          res?.message ||
            "Permintaan reset kata sandi diproses. Masukkan token reset dan kata sandi baru Anda."
        );
        setAuthMode("reset");
      } else if (authMode === "reset") {
        const res = await api.resetPassword({
          token: formData.resetToken,
          new_password: formData.newPassword,
        });
        setSuccess(res?.message || "Kata sandi berhasil direset. Silakan masuk dengan sandi baru.");
        setDevResetToken("");
        setFormData((prev) => ({ ...prev, password: "", resetToken: "", newPassword: "" }));
        setAuthMode("login");
      }
    } catch (err) {
      setError(err.message || "Terjadi kesalahan pada server");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (email, password) => {
    setError("");
    setLoading(true);
    try {
      await login(email, password);
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.message || "Gagal masuk dengan akun pengujian");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card animate-fade-in">
        <div style={{ marginBottom: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
            <div className="brand-icon-wrapper" style={{ width: "32px", height: "32px", fontSize: "0.85rem" }}>
              H+
            </div>
            <span style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: "0.95rem", color: "var(--ink-forest)" }}>
              APOTEK <span style={{ color: "var(--color-primary)" }}>HADINATA</span>
            </span>
          </div>
          <h2 style={{ fontSize: "1.45rem" }}>
            {authMode === "login"
              ? "Masuk Akun Pelanggan & Petugas"
              : authMode === "register"
              ? "Daftar Akun Baru"
              : authMode === "forgot"
              ? "Lupa Kata Sandi"
              : "Atur Ulang Kata Sandi"}
          </h2>
          <p style={{ color: "var(--color-text-muted)", fontSize: "0.84rem", marginTop: "4px" }}>
            {authMode === "login"
              ? "Masuk untuk memesan obat non-resep, melacak kurir, atau konsultasi apoteker."
              : authMode === "register"
              ? "Lengkapi identitas dan alamat Sampit Anda untuk kemudahan pengiriman obat."
              : authMode === "forgot"
              ? "Masukkan email terdaftar untuk membuat token pemulihan kata sandi."
              : "Masukkan token pemulihan dan kata sandi baru akun Anda."}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="auth-tabs">
          <button
            type="button"
            className={`auth-tab-btn ${authMode === "login" ? "active" : ""}`}
            onClick={() => {
              setAuthMode("login");
              setError("");
              setSuccess("");
            }}
          >
            Masuk
          </button>
          <button
            type="button"
            className={`auth-tab-btn ${authMode === "register" ? "active" : ""}`}
            onClick={() => {
              setAuthMode("register");
              setError("");
              setSuccess("");
            }}
          >
            Daftar Akun
          </button>
          <button
            type="button"
            className={`auth-tab-btn ${authMode === "forgot" || authMode === "reset" ? "active" : ""}`}
            onClick={() => {
              setAuthMode("forgot");
              setError("");
              setSuccess("");
            }}
          >
            Lupa Sandi
          </button>
        </div>

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="alert alert-success">
            <CheckCircle2 size={16} />
            <span>{success}</span>
          </div>
        )}

        {devResetToken && authMode === "reset" && (
          <div
            className="alert"
            style={{
              background: "#f8fafc",
              border: "1px dashed var(--color-primary)",
              fontSize: "0.78rem",
              marginBottom: "12px",
              display: "block",
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: "4px" }}>Token Reset (Mode Demo/Dev):</div>
            <code style={{ wordBreak: "break-all", fontSize: "0.75rem" }}>{devResetToken}</code>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {authMode === "register" && (
            <>
              <div className="form-group">
                <label className="form-label">Nama Lengkap</label>
                <input
                  type="text"
                  name="name"
                  required
                  className="form-input"
                  placeholder="Nama lengkap sesuai identitas"
                  value={formData.name}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Nomor Telepon / WhatsApp</label>
                <input
                  type="tel"
                  name="phone"
                  required
                  className="form-input"
                  placeholder="0812xxxxxxxx"
                  value={formData.phone}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Peran Akun</label>
                <select
                  name="role"
                  className="form-select"
                  value={formData.role}
                  onChange={handleChange}
                >
                  <option value="user">Pelanggan</option>
                  <option value="kurir">Kurir Internal</option>
                  <option value="admin">Admin / Apoteker</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Alamat Pengiriman</label>
                <textarea
                  name="address"
                  rows={2}
                  className="form-textarea"
                  placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan (area Sampit)"
                  value={formData.address}
                  onChange={handleChange}
                />
              </div>
            </>
          )}

          {(authMode === "login" || authMode === "register" || authMode === "forgot") && (
            <div className="form-group">
              <label className="form-label">Alamat Email</label>
              <input
                type="email"
                name="email"
                required
                className="form-input"
                placeholder="nama@domain.com"
                value={formData.email}
                onChange={handleChange}
              />
            </div>
          )}

          {(authMode === "login" || authMode === "register") && (
            <div className="form-group">
              <label className="form-label">Kata Sandi</label>
              <input
                type="password"
                name="password"
                required
                minLength={6}
                className="form-input"
                placeholder="Minimal 6 karakter"
                value={formData.password}
                onChange={handleChange}
              />
            </div>
          )}

          {authMode === "reset" && (
            <>
              <div className="form-group">
                <label className="form-label">Token Reset Kata Sandi</label>
                <input
                  type="text"
                  name="resetToken"
                  required
                  className="form-input"
                  placeholder="Tempel token reset di sini"
                  value={formData.resetToken}
                  onChange={handleChange}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Kata Sandi Baru</label>
                <input
                  type="password"
                  name="newPassword"
                  required
                  minLength={6}
                  className="form-input"
                  placeholder="Minimal 6 karakter"
                  value={formData.newPassword}
                  onChange={handleChange}
                />
              </div>
            </>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={loading}
            style={{ marginTop: "8px" }}
          >
            <span>
              {loading
                ? "Memproses..."
                : authMode === "login"
                ? "Masuk Sekarang"
                : authMode === "register"
                ? "Daftar Sekarang"
                : authMode === "forgot"
                ? "Buat Token Reset"
                : "Simpan Kata Sandi Baru"}
            </span>
            {!loading && (authMode === "forgot" || authMode === "reset" ? <KeyRound size={15} /> : <ArrowRight size={15} />)}
          </button>

          {authMode === "login" && (
            <div style={{ textAlign: "right", marginTop: "8px" }}>
              <button
                type="button"
                className="footer-link-btn"
                style={{ fontSize: "0.78rem" }}
                onClick={() => {
                  setAuthMode("forgot");
                  setError("");
                  setSuccess("");
                }}
              >
                Lupa kata sandi?
              </button>
            </div>
          )}
          {authMode === "forgot" && (
            <div style={{ textAlign: "right", marginTop: "8px" }}>
              <button
                type="button"
                className="footer-link-btn"
                style={{ fontSize: "0.78rem" }}
                onClick={() => {
                  setAuthMode("reset");
                  setError("");
                  setSuccess("");
                }}
              >
                Sudah punya token reset? Masukkan di sini
              </button>
            </div>
          )}
        </form>

        {/* Quick Test Accounts */}
        <div className="demo-login-box">
          <div className="demo-title">Akses Cepat Akun Demo</div>
          <div className="demo-grid">
            <button
              type="button"
              className="demo-card-btn"
              onClick={() => handleQuickLogin("admin@apotekhadinata.com", "password123")}
            >
              <span className="demo-card-role">Admin</span>
              <span className="demo-card-hint">FEFO & Pesanan</span>
            </button>

            <button
              type="button"
              className="demo-card-btn"
              onClick={() => handleQuickLogin("budi@gmail.com", "password123")}
            >
              <span className="demo-card-role">Pelanggan</span>
              <span className="demo-card-hint">Belanja Obat</span>
            </button>

            <button
              type="button"
              className="demo-card-btn"
              onClick={() => handleQuickLogin("kurir@apotekhadinata.com", "password123")}
            >
              <span className="demo-card-role">Kurir</span>
              <span className="demo-card-hint">Antar Pesanan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
