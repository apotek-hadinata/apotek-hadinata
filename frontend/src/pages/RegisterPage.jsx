import React, { useState } from "react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { PortalFooter } from "../components/PortalFooter";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  User,
  Phone,
  KeyRound,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";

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
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // If already authenticated, redirect
  React.useEffect(() => {
    if (isAuthenticated) {
      navigate("/");
    }
  }, [isAuthenticated]);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError("");
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setSuccess("");

    if (form.password.length < 6) {
      setError("Kata sandi minimal 6 karakter.");
      return;
    }

    if (form.password !== form.confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await api.requestRegisterOtp({
        email: form.email,
        phone: form.phone,
      });
      if (res?.demo_otp) {
        setDemoOtp(res.demo_otp);
        setOtpCode(res.demo_otp);
      }
      setSuccess(
        res?.message || "Kode OTP 6 digit dikirim ke WhatsApp Anda (berlaku 5 menit, maks. 3x/jam)."
      );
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

    if (!otpCode || otpCode.trim().length < 6) {
      setError("Masukkan 6 digit kode OTP WhatsApp yang diterima.");
      return;
    }

    setLoading(true);

    try {
      await register({
        name: form.name,
        email: form.email,
        phone: form.phone,
        password: form.password,
        otp_code: otpCode.trim(),
        role: "user",
      });

      setSuccess("Verifikasi OTP & pendaftaran berhasil! Menyiapkan sesi akun Anda...");
      setTimeout(async () => {
        try {
          await login(form.email, form.password);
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
      {/* Top back button */}
      <div className="auth-top-nav">
        <button
          type="button"
          className="btn-back-link"
          onClick={() => navigate("/")}
        >
          <ArrowLeft size={16} />
          <span>Kembali ke Katalog Toko Obat</span>
        </button>
      </div>

      <div className="auth-card-container register-card animate-fade-in">
        {/* Brand Header */}
        <div className="auth-header-block">
          <div className="auth-logo-pill">
            <img src="/logo-apotek.png" alt="Logo Apotek Hadinata" className="auth-logo-img" />
            <div className="auth-logo-text">
              APOTEK <span>HADINATA</span>
            </div>
          </div>
          <h1 className="auth-title">Daftar Akun Pelanggan</h1>
          <p className="auth-subtitle">
            Buat akun untuk memesan obat resmi berizin BPOM RI dengan layanan antar kurir internal di Sampit.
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

        {step === 1 ? (
          <form onSubmit={handleRequestOtp} className="auth-form">
            <div className="form-group">
              <label className="form-label" htmlFor="reg-name">
                Nama Lengkap
              </label>
              <div className="input-with-icon">
                <User size={18} className="input-icon" />
                <input
                  id="reg-name"
                  name="name"
                  type="text"
                  required
                  className="form-input"
                  placeholder="Contoh: Budi Santoso"
                  value={form.name}
                  onChange={handleChange}
                />
              </div>
            </div>

            <div className="form-row-2col">
              <div className="form-group">
                <label className="form-label" htmlFor="reg-email">
                  Alamat Email
                </label>
                <div className="input-with-icon">
                  <Mail size={18} className="input-icon" />
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    required
                    className="form-input"
                    placeholder="budi@email.com"
                    value={form.email}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reg-phone">
                  No. WhatsApp Aktif
                </label>
                <div className="input-with-icon">
                  <Phone size={18} className="input-icon" />
                  <input
                    id="reg-phone"
                    name="phone"
                    type="tel"
                    required
                    className="form-input"
                    placeholder="0812xxxxxxxx"
                    value={form.phone}
                    onChange={handleChange}
                  />
                </div>
              </div>
            </div>

            <div className="form-row-2col">
              <div className="form-group">
                <label className="form-label" htmlFor="reg-pass">
                  Kata Sandi
                </label>
                <div className="input-with-icon">
                  <Lock size={18} className="input-icon" />
                  <input
                    id="reg-pass"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    className="form-input"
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
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reg-confirm">
                  Konfirmasi Sandi
                </label>
                <div className="input-with-icon">
                  <Lock size={18} className="input-icon" />
                  <input
                    id="reg-confirm"
                    name="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    required
                    className="form-input"
                    placeholder="Ulangi kata sandi"
                    value={form.confirmPassword}
                    onChange={handleChange}
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block btn-lg"
              style={{ marginTop: "10px" }}
            >
              {loading ? "Mengirim Kode OTP WA..." : "Lanjut Verifikasi OTP WhatsApp"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            {demoOtp && (
              <div
                className="alert"
                style={{
                  background: "#f0fdf4",
                  border: "1px dashed #22c55e",
                  fontSize: "0.82rem",
                  marginBottom: "12px",
                  padding: "10px 14px",
                  borderRadius: "8px",
                }}
              >
                <div style={{ fontWeight: 700, color: "#166534", marginBottom: "2px" }}>
                  Simulasi OTP WhatsApp Lokal (6 Digit):
                </div>
                <code style={{ fontSize: "0.95rem", fontWeight: 800, color: "#15803d" }}>{demoOtp}</code>
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="reg-otp">
                Kode OTP WhatsApp (6 Digit) untuk {form.phone}
              </label>
              <div className="input-with-icon">
                <KeyRound size={18} className="input-icon" />
                <input
                  id="reg-otp"
                  type="text"
                  maxLength={6}
                  required
                  className="form-input"
                  placeholder="Masukkan 6 digit kode OTP"
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value);
                    setError("");
                  }}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                disabled={loading}
                onClick={() => setStep(1)}
              >
                Ubah Data Diri
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1 }}
                disabled={loading}
                onClick={() => handleRequestOtp()}
              >
                Kirim Ulang OTP
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-block btn-lg"
            >
              {loading ? "Memverifikasi OTP..." : "Verifikasi & Buat Akun Pelanggan"}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>
        )}

        <div className="auth-footer-prompt">
          <span>Sudah memiliki akun terdaftar?</span>{" "}
          <button
            type="button"
            className="auth-link-bold"
            onClick={() => navigate("/login")}
          >
            Masuk ke Akun
          </button>
        </div>
      </div>

      <PortalFooter variant="auth" />
    </div>
  );
};

