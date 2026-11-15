import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  User,
  Phone,
  MapPin,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";

export const RegisterPage = () => {
  const { register, login, isAuthenticated } = useAuth();
  const { navigate } = useRouter();

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    password: "",
    confirmPassword: "",
  });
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

  const handleSubmit = async (e) => {
    e.preventDefault();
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
      await register({
        name: form.name,
        email: form.email,
        phone: form.phone,
        address: form.address,
        password: form.password,
        role: "user",
      });

      setSuccess("Pendaftaran berhasil! Menyiapkan sesi akun Anda...");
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
            <span className="auth-logo-badge">H+</span>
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

        <form onSubmit={handleSubmit} className="auth-form">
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
                No. Telepon / WhatsApp
              </label>
              <div className="input-with-icon">
                <Phone size={18} className="input-icon" />
                <input
                  id="reg-phone"
                  name="phone"
                  type="tel"
                  required
                  className="form-input"
                  placeholder="0812-xxxx-xxxx"
                  value={form.phone}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-address">
              Alamat Lengkap Pengiriman di Sampit
            </label>
            <div className="input-with-icon">
              <MapPin size={18} className="input-icon" style={{ alignSelf: "flex-start", marginTop: "10px" }} />
              <textarea
                id="reg-address"
                name="address"
                required
                rows={2}
                className="form-input"
                placeholder="Jl. Ahmad Yani No. 42, RT 02/RW 01, Baamang / Mentawa Baru, Sampit"
                value={form.address}
                onChange={handleChange}
                style={{ resize: "vertical" }}
              />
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
            {loading ? "Mendaftarkan Akun..." : "Buat Akun Pelanggan"}
            {!loading && <ArrowRight size={18} />}
          </button>
        </form>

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
    </div>
  );
};

