import React, { useState } from "react";
import { api } from "../services/api";
import { useRouter } from "../context/RouterContext";
import { PortalFooter } from "../components/PortalFooter";
import {
  sanitizePhone,
  sanitizeDigits,
  isValidPhone,
} from "../utils/inputSanitizers";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Phone,
  KeyRound,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";

export const ForgotPasswordPage = ({ portal }) => {
  const { currentPath, navigate } = useRouter();
  const isAdmin = portal === "admin" || currentPath === "/admin/forgot-password";
  const isKurir = portal === "kurir" || currentPath === "/kurir/forgot-password";
  const loginPath = isAdmin ? "/admin/login" : isKurir ? "/kurir/login" : "/login";
  const backLabel = isAdmin
    ? "Kembali ke Login Admin"
    : isKurir
    ? "Kembali ke Login Kurir"
    : "Kembali ke Halaman Masuk";

  const [step, setStep] = useState(1); // 1 = request token, 2 = reset password
  const [phone, setPhone] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [devToken, setDevToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const clearFieldError = (field) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleRequestToken = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const cleanPhone = phone.trim();
    if (!isValidPhone(cleanPhone)) {
      setFieldErrors({
        phone: "Masukkan nomor WhatsApp Indonesia yang valid (10–13 digit, contoh: 0812xxxxxxxx).",
      });
      return;
    }

    setLoading(true);

    try {
      const res = await api.forgotPassword({ phone: cleanPhone });
      if (res?.reset_token) {
        setDevToken(res.reset_token);
        setResetToken(res.reset_token);
      }
      setSuccess(
        res?.message ||
          "Kode pemulihan terkirim. Masukkan kode dan kata sandi baru."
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

    const errs = {};
    if (!/^\d{6}$/.test(resetToken.trim())) {
      errs.token = "Kode pemulihan harus tepat 6 digit angka.";
    }
    if (newPassword.length < 6 || newPassword.length > 64) {
      errs.newPassword = "Kata sandi baru harus terdiri dari 6–64 karakter.";
    }
    if (!confirmPassword) {
      errs.confirmPassword = "Konfirmasi kata sandi wajib diisi.";
    } else if (newPassword !== confirmPassword) {
      errs.confirmPassword = "Konfirmasi kata sandi tidak cocok.";
    }

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);

    try {
      const res = await api.resetPassword({
        token: resetToken.trim(),
        new_password: newPassword,
      });
      setSuccess(res?.message || "Kata sandi berhasil direset! Mengalihkan ke halaman masuk...");
      setTimeout(() => {
        navigate(loginPath);
      }, 1500);
    } catch (err) {
      setError(err.message || "Kode pemulihan tidak valid atau sudah kedaluwarsa.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-dedicated-layout">
      <div className="auth-card-container animate-fade-in">
        <div className="auth-card-topbar">
          <button
            type="button"
            className="auth-back-icon-btn"
            onClick={() => navigate(loginPath)}
            aria-label={backLabel}
            title={backLabel}
          >
            <ArrowLeft size={17} strokeWidth={1.8} />
          </button>

          <div className="auth-brand-row">
            <img src="/logo-apotek.png" alt="Logo Apotek Hadinata" className="auth-logo-img" />
            <span className="auth-brand-name">
              Apotek <span>Hadinata</span>
            </span>
          </div>

          <span className="auth-topbar-spacer" aria-hidden="true" />
        </div>

        <div className="auth-header-block">
          <h1 className="auth-title">
            {step === 1 ? "Lupa Kata Sandi" : "Atur Kata Sandi Baru"}
          </h1>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: "18px" }}>
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="alert alert-success" style={{ marginBottom: "18px" }}>
            <CheckCircle2 size={17} />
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
              borderRadius: "10px",
            }}
          >
            <div style={{ fontWeight: 700, color: "#166534", marginBottom: "2px" }}>
              Kode Pemulihan Lokal (6 Digit):
            </div>
            <code style={{ fontSize: "0.95rem", fontWeight: 800, color: "#15803d" }}>
              {devToken}
            </code>
          </div>
        )}

        {step === 1 ? (
          <form onSubmit={handleRequestToken} className="auth-form" noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="fp-phone">
                Nomor WhatsApp Terdaftar
              </label>
              <div className="input-with-icon">
                <Phone size={15} className="input-icon" />
                <input
                  id="fp-phone"
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={17}
                  autoComplete="tel"
                  className={`form-input ${fieldErrors.phone ? "is-invalid" : ""}`}
                  placeholder="Contoh: 0812xxxxxxxx"
                  value={phone}
                  onChange={(e) => {
                    setPhone(sanitizePhone(e.target.value));
                    clearFieldError("phone");
                    setError("");
                  }}
                />
              </div>
              {fieldErrors.phone && <span className="auth-field-error">{fieldErrors.phone}</span>}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Memproses..." : "Kirim Kode Pemulihan"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword} className="auth-form" noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="fp-token">
                Kode Pemulihan (6 Digit)
              </label>
              <div className="input-with-icon">
                <KeyRound size={16} className="input-icon" />
                <input
                  id="fp-token"
                  type="text"
                  inputMode="numeric"
                  minLength={6}
                  maxLength={6}
                  required
                  className={`form-input ${fieldErrors.token ? "is-invalid" : ""}`}
                  placeholder="6 digit kode"
                  value={resetToken}
                  onChange={(e) => {
                    setResetToken(sanitizeDigits(e.target.value, 6));
                    clearFieldError("token");
                    setError("");
                  }}
                />
              </div>
              {fieldErrors.token && <span className="auth-field-error">{fieldErrors.token}</span>}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="fp-newpass">
                Kata Sandi Baru
              </label>
              <div className="input-with-icon">
                <Lock size={16} className="input-icon" />
                <input
                  id="fp-newpass"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  maxLength={64}
                  autoComplete="new-password"
                  className={`form-input ${fieldErrors.newPassword ? "is-invalid" : ""}`}
                  style={{ paddingRight: "42px" }}
                  placeholder="Minimal 6 karakter"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value.slice(0, 64));
                    clearFieldError("newPassword");
                    setError("");
                  }}
                />
                <button
                  type="button"
                  className="input-eye-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Lihat kata sandi baru"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {fieldErrors.newPassword && (
                <span className="auth-field-error">{fieldErrors.newPassword}</span>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="fp-confirmpass">
                Konfirmasi Kata Sandi Baru
              </label>
              <div className="input-with-icon">
                <Lock size={16} className="input-icon" />
                <input
                  id="fp-confirmpass"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  minLength={6}
                  maxLength={64}
                  autoComplete="new-password"
                  className={`form-input ${fieldErrors.confirmPassword ? "is-invalid" : ""}`}
                  style={{ paddingRight: "42px" }}
                  placeholder="Ulangi kata sandi baru"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value.slice(0, 64));
                    clearFieldError("confirmPassword");
                    setError("");
                  }}
                />
                <button
                  type="button"
                  className="input-eye-btn"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label="Lihat konfirmasi kata sandi baru"
                >
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <span className="auth-field-error">{fieldErrors.confirmPassword}</span>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Menyimpan Sandi..." : "Simpan Kata Sandi Baru"}
            </button>
          </form>
        )}

        <div className="auth-footer-prompt">
          <button
            type="button"
            className="auth-link-bold"
            onClick={() => navigate(loginPath)}
          >
            {backLabel}
          </button>
        </div>
      </div>

      <PortalFooter variant="auth" />
    </div>
  );
};
