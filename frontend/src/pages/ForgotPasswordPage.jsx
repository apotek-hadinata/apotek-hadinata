import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useRouter } from "../context/RouterContext";
import { useDialog } from "../context/DialogContext";
import { PortalFooter } from "../components/PortalFooter";
import { OtpCodeInput } from "../components/OtpCodeInput";
import { PasswordRulesAlert } from "../components/PasswordRulesAlert";
import {
  sanitizePhone,
  isValidPhone,
  isStrongPassword,
  STRONG_PASSWORD_MESSAGE,
} from "../utils/inputSanitizers";
import {
  Lock,
  Phone,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";

const OTP_TTL_SECONDS = 2 * 60;

const formatCountdown = (sec) => {
  const s = Math.max(0, sec);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
};

export const ForgotPasswordPage = ({ portal }) => {
  const { currentPath, navigate } = useRouter();
  const { showToast } = useDialog();
  const isAdmin = portal === "admin" || currentPath === "/admin/forgot-password";
  const isKurir = portal === "kurir" || currentPath === "/kurir/forgot-password";
  const portalScope = isAdmin ? "admin" : isKurir ? "kurir" : "pelanggan";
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
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPwdRules, setShowPwdRules] = useState(false);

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
    }, 1000);
    return () => clearInterval(timer);
  }, [step]);

  const handleRequestToken = async (e) => {
    if (e) e.preventDefault();

    const cleanPhone = phone.trim();
    if (!isValidPhone(cleanPhone)) {
      const msg = "Nomor WhatsApp tidak valid (10–13 digit, contoh: 0812xxxxxxxx).";
      setFieldErrors({ phone: msg });
      showToast(msg, "error");
      return;
    }

    setLoading(true);
    try {
      const res = await api.forgotPassword({ phone: cleanPhone, portal: portalScope });
      if (res?.reset_token) {
        setDevToken(res.reset_token);
        setResetToken(res.reset_token);
      } else {
        setDevToken("");
        setResetToken("");
      }
      setOtpSecondsLeft(OTP_TTL_SECONDS);
      setFieldErrors({});
      setStep(2);
    } catch (err) {
      showToast(err.message || "Gagal mengirim kode OTP.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();

    const cleanToken = resetToken.trim();
    if (!/^\d{6}$/.test(cleanToken)) {
      const msg = "Masukkan 6 digit kode OTP dari WhatsApp.";
      setFieldErrors({ token: msg });
      showToast(msg, "error");
      return;
    }
    if (otpSecondsLeft <= 0) {
      const msg = "Kode OTP kedaluwarsa. Klik kirim ulang kode.";
      setFieldErrors({ token: msg });
      showToast(msg, "error");
      return;
    }

    setLoading(true);
    try {
      await api.verifyResetOtp({ phone: phone.trim(), token: cleanToken, portal: portalScope });
      setFieldErrors({});
      setStep(3);
    } catch (err) {
      const msg = err.message || "Kode OTP salah atau sudah kedaluwarsa.";
      setFieldErrors({ token: msg });
      showToast(msg, "error");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();

    const errs = {};
    if (!isStrongPassword(newPassword)) {
      errs.newPassword = STRONG_PASSWORD_MESSAGE;
      setShowPwdRules(true);
    } else {
      setShowPwdRules(false);
    }
    if (!confirmPassword) {
      errs.confirmPassword = "Konfirmasi kata sandi wajib diisi.";
    } else if (newPassword !== confirmPassword) {
      errs.confirmPassword = "Konfirmasi kata sandi tidak cocok.";
    }

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      if (!(Object.keys(errs).length === 1 && errs.newPassword)) {
        showToast(Object.values(errs)[0], "error");
      }
      return;
    }

    setLoading(true);
    try {
      const res = await api.resetPassword({
        phone: phone.trim(),
        token: resetToken.trim(),
        new_password: newPassword,
        portal: portalScope,
      });
      showToast(res?.message || "Kata sandi berhasil diperbarui.", "success");
      setTimeout(() => {
        navigate(loginPath);
      }, 1200);
    } catch (err) {
      const msg = err.message || "Gagal menyimpan kata sandi baru.";
      showToast(msg, "error");
      if (/kedaluwarsa|tidak valid/i.test(msg)) {
        setStep(2);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleTopBack = () => {
    setFieldErrors({});
    if (step === 3) setStep(2);
    else if (step === 2) setStep(1);
    else navigate(loginPath);
  };

  const stepTitle =
    step === 1
      ? "Lupa Kata Sandi"
      : step === 2
      ? "Verifikasi OTP"
      : "Kata Sandi Baru";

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
          {step === 2 && (
            <p className="otp-step-subtitle">Kode dikirim ke {phone.trim()}</p>
          )}
        </div>

        {step === 1 && (
          <form onSubmit={handleRequestToken} className="auth-form" noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="fp-phone">
                Nomor WhatsApp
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
                  value={phone}
                  onChange={(e) => {
                    setPhone(sanitizePhone(e.target.value));
                    clearFieldError("phone");
                  }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Mengirim..." : "Kirim Kode OTP"}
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
                  Kode OTP Lokal:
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
                }}
              />
            </div>

            <div className="otp-meta-bar otp-meta-single">
              <button
                type="button"
                className="otp-resend-link"
                disabled={loading || otpSecondsLeft > 0}
                onClick={() => handleRequestToken()}
              >
                {otpSecondsLeft > 0
                  ? `Kirim ulang (${formatCountdown(otpSecondsLeft)})`
                  : "Kirim ulang kode"}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading || resetToken.length < 6}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Memverifikasi..." : "Verifikasi"}
            </button>

            <button
              type="button"
              className="otp-change-phone-btn"
              disabled={loading}
              onClick={() => {
                setStep(1);
                setResetToken("");
                setFieldErrors({});
              }}
            >
              Ganti nomor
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
                  value={newPassword}
                  onChange={(e) => {
                    const nextVal = e.target.value.slice(0, 64);
                    setNewPassword(nextVal);
                    if (showPwdRules && isStrongPassword(nextVal)) setShowPwdRules(false);
                    clearFieldError("newPassword");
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
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="fp-confirmpass">
                Konfirmasi Sandi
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
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value.slice(0, 64));
                    clearFieldError("confirmPassword");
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
            </div>

            <PasswordRulesAlert password={newPassword} visible={showPwdRules} />

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Menyimpan..." : "Simpan Kata Sandi"}
            </button>
          </form>
        )}
      </div>

      <PortalFooter variant="auth" />
    </div>
  );
};
