import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { PortalFooter } from "../components/PortalFooter";
import { OtpCodeInput } from "../components/OtpCodeInput";
import {
  sanitizePersonName,
  sanitizePhone,
  sanitizeEmail,
  isValidPersonName,
  isValidPhone,
  isValidEmail,
} from "../utils/inputSanitizers";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  User,
  Phone,
  Clock,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";

const REG_OTP_TTL_SECONDS = 2 * 60;
const REG_RESEND_COOLDOWN_SECONDS = 2 * 60;

const formatRegCountdown = (sec) => {
  const s = Math.max(0, sec);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
};

export const RegisterPage = () => {
  const { register, login, isAuthenticated } = useAuth();
  const { navigate } = useRouter();

  const [step, setStep] = useState(1); // 1 = form data + kirim OTP WA, 2 = verifikasi 6 digit OTP
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [otpCode, setOtpCode] = useState("");
  const [demoOtp, setDemoOtp] = useState("");
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(REG_OTP_TTL_SECONDS);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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
    if (isAuthenticated) {
      navigate("/");
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    if (step !== 2) return undefined;
    const timer = setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step]);

  const handleChange = (e) => {
    const { name } = e.target;
    let val = e.target.value;
    if (name === "name") val = sanitizePersonName(val);
    if (name === "email") val = sanitizeEmail(val);
    if (name === "phone") val = sanitizePhone(val);
    if (name === "password" || name === "confirmPassword") val = val.slice(0, 64);
    setForm((prev) => ({ ...prev, [name]: val }));
    clearFieldError(name);
    setError("");
  };

  const validateStep1 = () => {
    const errs = {};

    if (!isValidPersonName(form.name)) {
      errs.name = "Nama lengkap hanya boleh huruf (tanpa angka), 2–80 karakter.";
    }

    if (!isValidEmail(form.email)) {
      errs.email = "Masukkan alamat email yang valid (maks. 100 karakter).";
    }

    if (!isValidPhone(form.phone)) {
      errs.phone = "Nomor WhatsApp Indonesia harus 10–13 digit (contoh: 0812xxxxxxxx).";
    }

    if (form.password.length < 6 || form.password.length > 64) {
      errs.password = "Kata sandi harus terdiri dari 6–64 karakter.";
    }

    if (!form.confirmPassword) {
      errs.confirmPassword = "Konfirmasi kata sandi wajib diisi.";
    } else if (form.password !== form.confirmPassword) {
      errs.confirmPassword = "Konfirmasi kata sandi tidak cocok.";
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setSuccess("");

    if (!validateStep1()) return;

    setLoading(true);
    try {
      const res = await api.requestRegisterOtp({
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
      });
      if (res?.demo_otp) {
        setDemoOtp(res.demo_otp);
        setOtpCode(res.demo_otp);
      } else {
        setDemoOtp("");
        setOtpCode("");
      }
      setOtpSecondsLeft(REG_OTP_TTL_SECONDS);
      setResendCooldown(REG_RESEND_COOLDOWN_SECONDS);
      setStep(2);
    } catch (err) {
      setError(err.message || "Gagal mengirim kode OTP WhatsApp.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const cleanOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setFieldErrors({ otp: "Masukkan tepat 6 digit angka kode OTP WhatsApp." });
      return;
    }

    setLoading(true);

    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        password: form.password,
        otp_code: cleanOtp,
        role: "user",
      });

      setSuccess("Verifikasi OTP & pendaftaran berhasil! Menyiapkan sesi akun Anda...");
      setTimeout(async () => {
        try {
          await login(form.email.trim().toLowerCase(), form.password);
          navigate("/");
        } catch {
          navigate("/login");
        }
      }, 1200);
    } catch (err) {
      setError(err.message || "Gagal melakukan pendaftaran akun.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-dedicated-layout">
      <div className="auth-card-container register-card animate-fade-in">
        <div className="auth-card-topbar">
          <button
            type="button"
            className="auth-back-icon-btn"
            onClick={() => navigate("/")}
            aria-label="Kembali ke Beranda"
            title="Kembali ke Beranda"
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
            {step === 1 ? "Daftar Akun Baru" : "Verifikasi Kode OTP"}
          </h1>
          {step === 2 && (
            <p className="otp-step-subtitle">
              Masukkan 6 digit kode OTP yang telah dikirim ke WhatsApp {form.phone.trim()}.
            </p>
          )}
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

        {step === 1 ? (
          <form onSubmit={handleRequestOtp} className="auth-form" noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="reg-name">
                Nama Lengkap
              </label>
              <div className="input-with-icon">
                <User size={16} className="input-icon" />
                <input
                  id="reg-name"
                  name="name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete="name"
                  className={`form-input ${fieldErrors.name ? "is-invalid" : ""}`}
                  placeholder="Nama lengkap"
                  value={form.name}
                  onChange={handleChange}
                />
              </div>
              {fieldErrors.name && <span className="auth-field-error">{fieldErrors.name}</span>}
            </div>

            <div className="form-row-2col">
              <div className="form-group">
                <label className="form-label" htmlFor="reg-email">
                  Email
                </label>
                <div className="input-with-icon">
                  <Mail size={16} className="input-icon" />
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    required
                    maxLength={100}
                    autoComplete="email"
                    className={`form-input ${fieldErrors.email ? "is-invalid" : ""}`}
                    placeholder="nama@email.com"
                    value={form.email}
                    onChange={handleChange}
                  />
                </div>
                {fieldErrors.email && <span className="auth-field-error">{fieldErrors.email}</span>}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reg-phone">
                  Nomor WhatsApp
                </label>
                <div className="input-with-icon">
                  <Phone size={16} className="input-icon" />
                  <input
                    id="reg-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    required
                    minLength={10}
                    maxLength={17}
                    autoComplete="tel"
                    className={`form-input ${fieldErrors.phone ? "is-invalid" : ""}`}
                    placeholder="08xxxxxxxxxx"
                    value={form.phone}
                    onChange={handleChange}
                  />
                </div>
                {fieldErrors.phone && (
                  <span className="auth-field-error">{fieldErrors.phone}</span>
                )}
              </div>
            </div>

            <div className="form-row-2col">
              <div className="form-group">
                <label className="form-label" htmlFor="reg-pass">
                  Kata Sandi
                </label>
                <div className="input-with-icon">
                  <Lock size={16} className="input-icon" />
                  <input
                    id="reg-pass"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    maxLength={64}
                    autoComplete="new-password"
                    className={`form-input ${fieldErrors.password ? "is-invalid" : ""}`}
                    style={{ paddingRight: "42px" }}
                    placeholder="Min. 6 karakter"
                    value={form.password}
                    onChange={handleChange}
                  />
                  <button
                    type="button"
                    className="input-eye-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Lihat kata sandi"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <span className="auth-field-error">{fieldErrors.password}</span>
                )}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reg-confirm">
                  Konfirmasi Sandi
                </label>
                <div className="input-with-icon">
                  <Lock size={16} className="input-icon" />
                  <input
                    id="reg-confirm"
                    name="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    minLength={6}
                    maxLength={64}
                    autoComplete="new-password"
                    className={`form-input ${fieldErrors.confirmPassword ? "is-invalid" : ""}`}
                    style={{ paddingRight: "42px" }}
                    placeholder="Ulangi kata sandi"
                    value={form.confirmPassword}
                    onChange={handleChange}
                  />
                  <button
                    type="button"
                    className="input-eye-btn"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label="Lihat konfirmasi kata sandi"
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {fieldErrors.confirmPassword && (
                  <span className="auth-field-error">{fieldErrors.confirmPassword}</span>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Mengirim kode verifikasi..." : "Lanjutkan"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            {demoOtp && (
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
                  Kode OTP:
                </div>
                <code style={{ fontSize: "0.95rem", fontWeight: 800, color: "#15803d" }}>
                  {demoOtp}
                </code>
              </div>
            )}

            <div className="form-group">
              <OtpCodeInput
                idPrefix="reg-otp"
                value={otpCode}
                hasError={Boolean(fieldErrors.otp)}
                disabled={loading}
                onChange={(val) => {
                  setOtpCode(val);
                  clearFieldError("otp");
                  setError("");
                }}
              />
              {fieldErrors.otp && (
                <span className="auth-field-error" style={{ textAlign: "center", display: "block" }}>
                  {fieldErrors.otp}
                </span>
              )}
            </div>

            <div className="otp-meta-bar">
              <span className={`otp-timer-badge ${otpSecondsLeft <= 0 ? "is-expired" : ""}`}>
                <Clock size={14} />
                {otpSecondsLeft > 0
                  ? `Berlaku ${formatRegCountdown(otpSecondsLeft)}`
                  : "Kode kedaluwarsa"}
              </span>

              <button
                type="button"
                className="otp-resend-link"
                disabled={loading || resendCooldown > 0}
                onClick={() => handleRequestOtp()}
              >
                {resendCooldown > 0
                  ? `Kirim ulang (${formatRegCountdown(resendCooldown)})`
                  : "Kirim ulang kode"}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length < 6}
              className="btn btn-primary btn-block auth-submit-btn"
            >
              {loading ? "Memverifikasi..." : "Verifikasi & Daftar"}
            </button>

            <button
              type="button"
              className="otp-change-phone-btn"
              disabled={loading}
              onClick={() => {
                setStep(1);
                setOtpCode("");
                setError("");
                setSuccess("");
              }}
            >
              Ubah data pendaftaran
            </button>
          </form>
        )}

        <div className="auth-footer-prompt">
          <span>Sudah punya akun?</span>{" "}
          <button
            type="button"
            className="auth-link-bold"
            onClick={() => navigate("/login")}
          >
            Masuk
          </button>
        </div>
      </div>

      <PortalFooter variant="auth" />
    </div>
  );
};
