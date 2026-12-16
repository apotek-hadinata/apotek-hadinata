import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useRouter } from "../context/RouterContext";
import { PortalFooter } from "../components/PortalFooter";
import { OtpCodeInput } from "../components/OtpCodeInput";
import { sanitizePhone, isValidPhone } from "../utils/inputSanitizers";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Phone,
  ArrowLeft,
  Eye,
  EyeOff,
  Clock,
} from "lucide-react";

const OTP_TTL_SECONDS = 2 * 60;
const RESEND_COOLDOWN_SECONDS = 2 * 60;

const formatCountdown = (sec) => {
  const s = Math.max(0, sec);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
};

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

  // 1 = masukkan nomor WA, 2 = halaman khusus verifikasi OTP 6 digit, 3 = buat kata sandi baru
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [devToken, setDevToken] = useState("");
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(OTP_TTL_SECONDS);
  const [resendCooldown, setResendCooldown] = useState(0);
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

  useEffect(() => {
    if (step !== 2) return undefined;
    const timer = setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step]);

  const handleRequestToken = async (e) => {
    if (e) e.preventDefault();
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
      } else {
        setDevToken("");
        setResetToken("");
      }
      setOtpSecondsLeft(OTP_TTL_SECONDS);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setFieldErrors({});
      setStep(2);
    } catch (err) {
      setError(err.message || "Gagal mengirim kode OTP pemulihan.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const cleanToken = resetToken.trim();
    if (!/^\d{6}$/.test(cleanToken)) {
      setFieldErrors({ token: "Masukkan 6 digit kode OTP dari WhatsApp Anda." });
      return;
    }
    if (otpSecondsLeft <= 0) {
      setFieldErrors({ token: "Kode OTP sudah kedaluwarsa. Klik Kirim Ulang Kode." });
      return;
    }

    setLoading(true);
    try {
      await api.verifyResetOtp({ phone: phone.trim(), token: cleanToken });
      setFieldErrors({});
      setError("");
      setStep(3);
    } catch (err) {
      setError(err.message || "Kode OTP tidak valid atau sudah kedaluwarsa.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const errs = {};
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
        phone: phone.trim(),
        token: resetToken.trim(),
        new_password: newPassword,
      });
      setSuccess(
        res?.message || "Kata sandi berhasil diperbarui! Mengalihkan ke halaman masuk..."
      );
      setTimeout(() => {
        navigate(loginPath);
      }, 1500);
    } catch (err) {
      const msg = err.message || "Gagal menyimpan kata sandi baru.";
      setError(msg);
      if (/kedaluwarsa|tidak valid/i.test(msg)) {
        setStep(2);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleTopBack = () => {
    setError("");
    setSuccess("");
    setFieldErrors({});
    if (step === 3) setStep(2);
    else if (step === 2) setStep(1);
    else navigate(loginPath);
  };

  const stepTitle =
    step === 1
      ? "Lupa Kata Sandi"
      : step === 2
      ? "Verifikasi Kode OTP"
      : "Buat Kata Sandi Baru";

  const stepSubtitle =
    step === 1
      ? "Masukkan nomor WhatsApp yang terdaftar untuk menerima kode verifikasi 6 digit."
      : step === 2
      ? `Masukkan 6 digit kode OTP yang telah dikirim ke WhatsApp ${phone.trim()}.`
      : "Kode OTP terverifikasi. Buat kata sandi baru untuk akun Anda.";

  return (
    <div className="auth-dedicated-layout">
      <div className="auth-card-container animate-fade-in">
        <div className="auth-card-topbar">
          <button
            type="button"
            className="auth-back-icon-btn"
            onClick={handleTopBack}
            aria-label={step === 1 ? backLabel : "Kembali ke langkah sebelumnya"}
            title={step === 1 ? backLabel : "Kembali"}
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
          <h1 className="auth-title">{stepTitle}</h1>
          <p className="otp-step-subtitle">{stepSubtitle}</p>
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

        {step === 1 && (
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
              {loading ? "Mengirim Kode OTP..." : "Kirim Kode OTP"}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleVerifyOtp} className="auth-form" noValidate>
            {devToken && (
              <div
                className="alert"
                style={{
                  background: "#f0fdf4",
                  border: "1px dashed #22c55e",
                  fontSize: "0.82rem",
                  marginBottom: "4px",
                  padding: "10px 14px",
                  borderRadius: "10px",
                }}
              >
                <div style={{ fontWeight: 700, color: "#166534", marginBottom: "2px" }}>
                  Kode OTP Lokal (6 Digit):
                </div>
                <code style={{ fontSize: "0.95rem", fontWeight: 800, color: "#15803d" }}>
                  {devToken}
                </code>
              </div>
            )}

            <div className="form-group">
              <OtpCodeInput
                idPrefix="fp-otp"
                value={resetToken}
                hasError={Boolean(fieldErrors.token)}
                disabled={loading}
                onChange={(val) => {
                  setResetToken(val);
                  clearFieldError("token");
                  setError("");
                }}
              />
              {fieldErrors.token && (
                <span className="auth-field-error" style={{ textAlign: "center", display: "block" }}>
                  {fieldErrors.token}
                </span>
              )}
            </div>

            <div className="otp-meta-bar">
              <span className={`otp-timer-badge ${otpSecondsLeft <= 0 ? "is-expired" : ""}`}>
                <Clock size={14} />
                {otpSecondsLeft > 0
                  ? `Berlaku ${formatCountdown(otpSecondsLeft)}`
                  : "Kode kedaluwarsa"}
              </span>

              <button
                type="button"
                className="otp-resend-link"
                disabled={loading || resendCooldown > 0}
                onClick={() => handleRequestToken()}
              >
                {resendCooldown > 0
                  ? `Kirim ulang (${formatCountdown(resendCooldown)})`
                  : "Kirim ulang kode"}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading || resetToken.length < 6}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Memverifikasi..." : "Verifikasi Kode"}
            </button>

            <button
              type="button"
              className="otp-change-phone-btn"
              disabled={loading}
              onClick={() => {
                setStep(1);
                setResetToken("");
                setError("");
                setFieldErrors({});
              }}
            >
              Ganti nomor WhatsApp
            </button>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleResetPassword} className="auth-form" noValidate>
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
