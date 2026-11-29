import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import {
  AlertCircle,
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

export const LoginPage = ({ portal }) => {
  const { login, logout, isAuthenticated, role } = useAuth();
  const { currentPath, navigate } = useRouter();

  // Tentukan mode portal: 'admin' | 'kurir' | 'pelanggan'
  const effectivePortal =
    portal ||
    (currentPath === "/admin/login"
      ? "admin"
      : currentPath === "/kurir/login"
      ? "kurir"
      : "pelanggan");

  const isAdmin = effectivePortal === "admin";
  const isKurir = effectivePortal === "kurir";
  const isPelanggan = !isAdmin && !isKurir;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Jika sudah terautentikasi dan berada di portal yang sesuai, redirect ke dashboard terkait
  useEffect(() => {
    if (isAuthenticated) {
      if (isAdmin) {
        if (role === "admin") navigate("/admin");
      } else if (isKurir) {
        if (role === "kurir") navigate("/kurir");
      } else {
        if (role === "admin") navigate("/admin");
        else if (role === "kurir") navigate("/kurir");
        else navigate("/");
      }
    }
  }, [isAuthenticated, role, isAdmin, isKurir, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const loggedUser = await login(email, password);

      // Verifikasi peran ketat sesuai portal login yang dibuka
      if (isAdmin) {
        if (loggedUser?.role !== "admin") {
          logout();
          throw new Error(
            `Akses ditolak! Akun '${email}' terdaftar sebagai role '${loggedUser?.role}', bukan Administrator. Silakan gunakan portal yang sesuai.`
          );
        }
        navigate("/admin");
      } else if (isKurir) {
        if (loggedUser?.role !== "kurir") {
          logout();
          throw new Error(
            `Akses ditolak! Akun '${email}' terdaftar sebagai role '${loggedUser?.role}', bukan Kurir Internal. Silakan gunakan portal yang sesuai.`
          );
        }
        navigate("/kurir");
      } else {
        // Portal Pelanggan (/login)
        if (loggedUser?.role === "admin") {
          navigate("/admin");
        } else if (loggedUser?.role === "kurir") {
          navigate("/kurir");
        } else {
          navigate("/");
        }
      }
    } catch (err) {
      const msg = err.message || "";
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
        setError(
          "Gagal terhubung ke server backend! Pastikan server backend sudah dinyalakan di port 3000 (jalankan: npm run dev di folder backend)."
        );
      } else {
        setError(
          msg ||
            "Email atau kata sandi tidak sesuai. Pastikan akun terdaftar dan password benar."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (demoEmail, demoPassword, expectedRole) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
    setLoading(true);

    try {
      const loggedUser = await login(demoEmail, demoPassword);
      if (expectedRole && loggedUser?.role !== expectedRole) {
        logout();
        throw new Error(
          `Akun demo '${demoEmail}' memiliki role '${loggedUser?.role}', bukan '${expectedRole}'.`
        );
      }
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
        setError(
          "Gagal terhubung ke server backend! Pastikan server backend sudah dinyalakan di port 3000."
        );
      } else {
        setError(msg || "Gagal masuk dengan akun demo.");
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
        {/* Brand Header Berdasarkan Portal */}
        <div className="auth-header-block">
          {isAdmin && (
            <div className="auth-logo-pill admin">
              <img src="/logo-apotek.png" alt="Logo Apotek Hadinata" className="auth-logo-img" />
              <div className="auth-logo-text">
                APOTEK <span>HADINATA</span> &bull; ADMIN
              </div>
            </div>
          )}

          {isKurir && (
            <div className="auth-logo-pill kurir">
              <img src="/logo-apotek.png" alt="Logo Apotek Hadinata" className="auth-logo-img" />
              <div className="auth-logo-text">
                APOTEK <span>HADINATA</span> &bull; KURIR
              </div>
            </div>
          )}

          {isPelanggan && (
            <div className="auth-logo-pill">
              <img src="/logo-apotek.png" alt="Logo Apotek Hadinata" className="auth-logo-img" />
              <div className="auth-logo-text">
                APOTEK <span>HADINATA</span>
              </div>
            </div>
          )}

          <h1 className="auth-title">
            {isAdmin && "Login Portal Admin Apotek"}
            {isKurir && "Login Portal Kurir Internal"}
            {isPelanggan && "Masuk ke Akun Pelanggan"}
          </h1>
          <p className="auth-subtitle">
            {isAdmin &&
              "Khusus untuk Admin Pengelola Apotek Hadinata."}
            {isKurir &&
              "Khusus untuk Petugas Kurir Internal Apotek Hadinata."}
            {isPelanggan &&
              "Gunakan akun Anda untuk memesan obat non-resep, konsultasi dengan Admin Apotek, dan melacak pesanan."}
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
              {isAdmin && "Alamat Email Admin"}
              {isKurir && "Alamat Email Kurir"}
              {isPelanggan && "Email atau Nomor WhatsApp"}
            </label>
            <div className="input-with-icon">
              <Mail size={18} className="input-icon" />
              <input
                id="login-email"
                type={isPelanggan ? "text" : "email"}
                required
                className="form-input"
                placeholder={
                  isAdmin
                    ? "admin@apotekhadinata.com"
                    : isKurir
                    ? "kurir@apotekhadinata.com"
                    : "nama@email.com atau 0812xxxxxxxx"
                }
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
              />
            </div>
          </div>

          <div className="form-group">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "6px",
              }}
            >
              <label
                className="form-label"
                htmlFor="login-password"
                style={{ marginBottom: 0 }}
              >
                Kata Sandi
              </label>
              {isPelanggan && (
                <button
                  type="button"
                  className="link-subtle"
                  onClick={() => navigate("/forgot-password")}
                >
                  Lupa sandi?
                </button>
              )}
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
            className={`btn btn-block btn-lg ${
              isAdmin
                ? "btn-primary"
                : isKurir
                ? "btn-primary"
                : "btn-primary"
            }`}
            style={{ marginTop: "8px" }}
          >
            {loading
              ? "Memverifikasi Kredensial..."
              : isAdmin
              ? "Masuk ke Panel Administrator"
              : isKurir
              ? "Masuk ke Portal Kurir"
              : "Masuk Sekarang"}
            {!loading && <ArrowRight size={18} />}
          </button>
        </form>

        {/* Footer Prompt & Switcher Links */}
        <div className="auth-footer-prompt" style={{ flexDirection: "column", gap: "8px" }}>
          {isPelanggan && (
            <div>
              <span>Belum memiliki akun pelanggan?</span>{" "}
              <button
                type="button"
                className="auth-link-bold"
                onClick={() => navigate("/register")}
              >
                Daftar Akun Baru
              </button>
            </div>
          )}

          {isAdmin && (
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
              Akses Admin Apotek tunggal yang mengelola operasional, katalog obat, dan kurir internal.
            </p>
          )}

          {isKurir && (
            <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
              Akses tugas logistik internal. Akun kurir baru didaftarkan oleh Administrator Apotek.
            </p>
          )}

          {/* Quick Portal Nav Switchers */}
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: "12px",
              flexWrap: "wrap",
              marginTop: "4px",
              paddingTop: "10px",
              borderTop: "1px dashed var(--color-border)",
              fontSize: "0.82rem",
            }}
          >
            {!isPelanggan && (
              <button
                type="button"
                className="link-subtle"
                onClick={() => navigate("/login")}
              >
                &larr; Login Pelanggan Toko
              </button>
            )}
            {!isAdmin && (
              <button
                type="button"
                className="link-subtle"
                onClick={() => navigate("/admin/login")}
              >
                Portal Login Admin &rarr;
              </button>
            )}
            {!isKurir && (
              <button
                type="button"
                className="link-subtle"
                onClick={() => navigate("/kurir/login")}
              >
                Portal Login Kurir &rarr;
              </button>
            )}
          </div>
        </div>

        {/* Quick Demo Login Cards (For Examiner / Capstone Demo) */}
        <div className="demo-credentials-box">
          <div className="demo-credentials-title">
            <span>
              {isAdmin && "Akses Cepat Pengujian Administrator:"}
              {isKurir && "Akses Cepat Pengujian Kurir Internal:"}
              {isPelanggan && "Akses Cepat Demo Pengujian (3 Role):"}
            </span>
          </div>

          <div className="demo-buttons-grid">
            {(isPelanggan || isAdmin) && (
              <button
                type="button"
                className="demo-btn admin"
                onClick={() =>
                  handleQuickLogin(
                    "admin@apotekhadinata.com",
                    "password123",
                    "admin"
                  )
                }
              >
                <ShieldCheck size={14} />
                <div>
                  <strong>Admin Apotek</strong>
                  <span>Admin Apotek Hadinata</span>
                </div>
              </button>
            )}

            {isPelanggan && (
              <button
                type="button"
                className="demo-btn user"
                onClick={() =>
                  handleQuickLogin(
                    "budi@gmail.com",
                    "password123",
                    "user"
                  )
                }
              >
                <User size={14} />
                <div>
                  <strong>Pelanggan (Budi)</strong>
                  <span>Halaman Toko</span>
                </div>
              </button>
            )}

            {(isPelanggan || isKurir) && (
              <button
                type="button"
                className="demo-btn kurir"
                onClick={() =>
                  handleQuickLogin(
                    "kurir@apotekhadinata.com",
                    "password123",
                    "kurir"
                  )
                }
              >
                <Truck size={14} />
                <div>
                  <strong>Kurir Internal</strong>
                  <span>Rizky Pratama (Kurir Sampit)</span>
                </div>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
