import React, { useState } from "react";
import { api } from "../services/api";
import { useRouter } from "../context/RouterContext";
import { PortalFooter } from "../components/PortalFooter";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  KeyRound,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";

export const ForgotPasswordPage = ({ portal }) => {
  const { currentPath, navigate } = useRouter();
  const isAdmin = portal === "admin" || currentPath === "/admin/forgot-password";
  const loginPath = isAdmin ? "/admin/login" : "/login";

  const [step, setStep] = useState(1); // 1 = request token, 2 = reset password
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [devToken, setDevToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleRequestToken = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const res = await api.forgotPassword({ email });
      if (res?.reset_token) {
        setDevToken(res.reset_token);
        setResetToken(res.reset_token);
      }
      setSuccess(
        res?.message ||
          "Permintaan reset kata sandi diterima. Masukkan token reset dan kata sandi baru Anda."
      );
      setStep(2);
    } catch (err) {
      setError(err.message || "Gagal memproses permintaan reset kata sandi.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (newPassword.length < 6) {
      setError("Kata sandi baru minimal 6 karakter.");
      return;
    }

    setLoading(true);

    try {
      const res = await api.resetPassword({
        token: resetToken,
        new_password: newPassword,
      });
      setSuccess(res?.message || "Kata sandi berhasil direset! Mengalihkan ke halaman login...");
      setTimeout(() => {
        navigate(loginPath);
      }, 1500);
    } catch (err) {
      setError(err.message || "Token reset tidak valid atau sudah kedaluwarsa.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-dedicated-layout">
      <div className="auth-top-nav">
        <button
          type="button"
          className="btn-back-link"
          onClick={() => navigate(loginPath)}
        >
          <ArrowLeft size={16} />
          <span>{isAdmin ? "Kembali ke Login Admin" : "Kembali ke Halaman Masuk"}</span>
        </button>
      </div>

      <div className="auth-card-container animate-fade-in">
        <div className="auth-header-block">
          <div className="auth-logo-pill">
            <img src="/logo-apotek.png" alt="Logo Apotek Hadinata" className="auth-logo-img" />
            <div className="auth-logo-text">
              APOTEK <span>HADINATA</span>
            </div>
          </div>
          <h1 className="auth-title">
            {step === 1
              ? isAdmin
                ? "Lupa Kata Sandi Admin"
                : "Lupa Kata Sandi"
              : "Atur Kata Sandi Baru"}
          </h1>
          <p className="auth-subtitle">
            {step === 1
              ? isAdmin
                ? "Akun Admin Apotek — Masukkan email atau nomor WhatsApp Admin terdaftar untuk mendapatkan kode OTP reset kata sandi (berlaku 15 menit)."
                : "Akun Pelanggan — Masukkan email atau nomor WhatsApp terdaftar untuk mendapatkan kode OTP reset kata sandi (berlaku 15 menit)."
              : isAdmin
              ? "Masukkan kode OTP pemulihan dan buat kata sandi baru untuk mengamankan akun Admin Apotek Anda."
              : "Masukkan kode OTP pemulihan dan buat kata sandi baru untuk mengamankan akun Pelanggan Anda."}
          </p>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: "16px" }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="alert alert-success" style={{ marginBottom: "16px" }}>
            <CheckCircle2 size={18} />
            <span>{success}</span>
          </div>
        )}

        {devToken && step === 2 && (
          <div
            className="alert"
            style={{
              background: "#f0fdf4",
              border: "1px dashed #22c55e",
              fontSize: "0.82rem",
              marginBottom: "16px",
              padding: "10px 14px",
              borderRadius: "8px",
            }}
          >
            <div style={{ fontWeight: 700, color: "#166534", marginBottom: "4px" }}>
              Token Reset Otomatis (Demo/Sidang Capstone):
            </div>
            <code style={{ wordBreak: "break-all", fontSize: "0.8rem", color: "#15803d" }}>{devToken}</code>
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleRequestToken} className="auth-form">
            <div className="form-group">
              <label className="form-label" htmlFor="fp-email">
                {isAdmin
                  ? "Email atau Nomor WhatsApp Akun Admin"
                  : "Email atau Nomor WhatsApp Akun Pelanggan"}
              </label>
              <div className="input-with-icon">
                <Mail size={18} className="input-icon" />
                <input
                  id="fp-email"
                  type="text"
                  required
                  className="form-input"
                  placeholder={
                    isAdmin
                      ? "admin@apotekhadinata.com atau 0812xxxxxxxx"
                      : "budi@gmail.com atau 0813xxxxxxxx"
                  }
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block btn-lg"
              style={{ marginTop: "8px" }}
            >
              {loading ? "Memproses..." : "Kirim Token Pemulihan"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="auth-form">
            <div className="form-group">
              <label className="form-label" htmlFor="fp-token">
                Token Reset Kata Sandi
              </label>
              <div className="input-with-icon">
                <KeyRound size={18} className="input-icon" />
                <input
                  id="fp-token"
                  type="text"
                  required
                  className="form-input"
                  placeholder="Tempel token reset di sini"
                  value={resetToken}
                  onChange={(e) => {
                    setResetToken(e.target.value);
                    setError("");
                  }}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="fp-newpass">
                Kata Sandi Baru
              </label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input
                  id="fp-newpass"
                  type="password"
                  required
                  className="form-input"
                  placeholder="Minimal 6 karakter"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setError("");
                  }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block btn-lg"
              style={{ marginTop: "8px" }}
            >
              {loading ? "Menyimpan Sandi..." : "Simpan Kata Sandi Baru"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>
        )}

        <div className="auth-footer-prompt">
          <button
            type="button"
            className="link-subtle"
            onClick={() => navigate(loginPath)}
          >
            ← {isAdmin ? "Kembali ke Login Admin" : "Kembali ke Halaman Masuk"}
          </button>
        </div>
      </div>

      <PortalFooter variant="auth" />
    </div>
  );
};

