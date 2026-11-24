import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  ArrowRight,
  ShieldCheck,
  User,
  Truck,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";

export const LoginPage = () => {
  const { login, isAuthenticated, role } = useAuth();
  const { navigate } = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // If already authenticated, redirect to appropriate portal
  React.useEffect(() => {
    if (isAuthenticated) {
      if (role === "admin") navigate("/admin");
      else if (role === "kurir") navigate("/kurir");
      else navigate("/");
    }
  }, [isAuthenticated, role]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const loggedUser = await login(email, password);
      if (loggedUser?.role === "admin") {
        navigate("/admin");
      } else if (loggedUser?.role === "kurir") {
        navigate("/kurir");
      } else {
        navigate("/");
      }
    } catch (err) {
      const msg = err.message || "";
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
        setError("Gagal terhubung ke server backend! Pastikan server backend sudah dinyalakan di port 3000 (jalankan: npm run dev di folder backend).");
      } else {
        setError(msg || "Email atau kata sandi tidak sesuai. Pastikan database sudah diisi (jalankan: npm run db:seed di folder backend).");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (demoEmail, demoPassword) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
    setLoading(true);
    try {
      const loggedUser = await login(demoEmail, demoPassword);
      if (loggedUser?.role === "admin") {
        navigate("/admin");
      } else if (loggedUser?.role === "kurir") {
        navigate("/kurir");
      } else {
        navigate("/");
      }
    } catch (err) {
      const msg = err.message || "";
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
        setError("Gagal terhubung ke server backend! Pastikan server backend sudah dinyalakan di port 3000 (jalankan: npm run dev di folder backend).");
      } else {
        setError(msg || "Gagal masuk dengan akun demo. Pastikan database sudah di-seed (jalankan: npm run db:seed di folder backend).");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-dedicated-layout">
      {/* Back to Storefront Link */}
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

      <div className="auth-card-container animate-fade-in">
        {/* Brand Header */}
        <div className="auth-header-block">
          <div className="auth-logo-pill">
            <span className="auth-logo-badge">H+</span>
            <div className="auth-logo-text">
              APOTEK <span>HADINATA</span>
            </div>
          </div>
          <h1 className="auth-title">Masuk ke Akun</h1>
          <p className="auth-subtitle">
            Gunakan akun Anda untuk memesan obat, mengelola apotek, atau mengakses tugas pengantaran kurir.
          </p>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: "16px" }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              Alamat Email
            </label>
            <div className="input-with-icon">
              <Mail size={18} className="input-icon" />
              <input
                id="login-email"
                type="email"
                required
                className="form-input"
                placeholder="nama@email.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
              />
            </div>
          </div>

          <div className="form-group">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
              <label className="form-label" htmlFor="login-password" style={{ marginBottom: 0 }}>
                Kata Sandi
              </label>
              <button
                type="button"
                className="link-subtle"
                onClick={() => navigate("/forgot-password")}
              >
                Lupa sandi?
              </button>
            </div>
            <div className="input-with-icon">
              <Lock size={18} className="input-icon" />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                className="form-input"
                placeholder="Masukkan kata sandi"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                }}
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

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary btn-block btn-lg"
            style={{ marginTop: "8px" }}
          >
            {loading ? "Memverifikasi Akun..." : "Masuk Sekarang"}
            {!loading && <ArrowRight size={18} />}
          </button>
        </form>

        {/* Register Prompt */}
        <div className="auth-footer-prompt">
          <span>Belum memiliki akun pelanggan?</span>{" "}
          <button
            type="button"
            className="auth-link-bold"
            onClick={() => navigate("/register")}
          >
            Daftar Akun Baru
          </button>
        </div>

        {/* Quick Demo Login Cards (For Examiner / Capstone Demo) */}
        <div className="demo-credentials-box">
          <div className="demo-credentials-title">
            <span>Akses Cepat Demo Pengujian (3 Role):</span>
          </div>
          <div className="demo-buttons-grid">
            <button
              type="button"
              className="demo-btn admin"
              onClick={() => handleQuickLogin("admin@apotekhadinata.com", "password123")}
            >
              <ShieldCheck size={14} />
              <div>
                <strong>Admin Apotek</strong>
                <span>Halaman /admin</span>
              </div>
            </button>

            <button
              type="button"
              className="demo-btn user"
              onClick={() => handleQuickLogin("budi@gmail.com", "password123")}
            >
              <User size={14} />
              <div>
                <strong>Pelanggan (Budi)</strong>
                <span>Halaman Toko</span>
              </div>
            </button>

            <button
              type="button"
              className="demo-btn kurir"
              onClick={() => handleQuickLogin("kurir@apotekhadinata.com", "password123")}
            >
              <Truck size={14} />
              <div>
                <strong>Kurir Internal</strong>
                <span>Halaman /kurir</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

