import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { PortalFooter } from "../components/PortalFooter";
import {
  sanitizeEmail,
  sanitizeAuthIdentifier,
  isValidEmail,
  isValidAuthIdentifier,
} from "../utils/inputSanitizers";
import {
  AlertCircle,
  Lock,
  Mail,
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
  const [fieldErrors, setFieldErrors] = useState({});

  const clearFieldError = (field) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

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
        else navigate(sessionStorage.getItem("apotek_chat_draft_product") ? "/chat" : "/");
      }
    }
  }, [isAuthenticated, role, isAdmin, isKurir, navigate]);

  const validateForm = () => {
    const errs = {};
    const cleanId = email.trim();

    if (!cleanId) {
      errs.email = isPelanggan
        ? "Email atau nomor WhatsApp wajib diisi."
        : "Alamat email wajib diisi.";
    } else if (isPelanggan ? !isValidAuthIdentifier(cleanId) : !isValidEmail(cleanId)) {
      errs.email = isPelanggan
        ? "Masukkan email atau nomor WhatsApp Indonesia yang valid (10–13 digit)."
        : "Format email tidak valid (contoh: nama@apotekhadinata.com).";
    }

    if (!password) {
      errs.password = "Kata sandi wajib diisi.";
    } else if (password.length < 6 || password.length > 64) {
      errs.password = "Kata sandi harus terdiri dari 6–64 karakter.";
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!validateForm()) return;

    const cleanId = email.trim();
    setLoading(true);

    try {
      const loggedUser = await login(cleanId, password);

      // Verifikasi peran ketat sesuai portal login yang dibuka
      if (isAdmin) {
        if (loggedUser?.role !== "admin") {
          logout();
          throw new Error(
            `Akses ditolak! Akun '${cleanId}' tidak memiliki hak akses pengelola gerai.`
          );
        }
        navigate("/admin");
      } else if (isKurir) {
        if (loggedUser?.role !== "kurir") {
          logout();
          throw new Error(
            `Akses ditolak! Akun '${cleanId}' tidak terdaftar sebagai Kurir Internal.`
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
          navigate(sessionStorage.getItem("apotek_chat_draft_product") ? "/chat" : "/");
        }
      }
    } catch (err) {
      const msg = err.message || "";
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
        setError(
          "Gagal terhubung ke server. Coba beberapa saat lagi."
        );
      } else {
        setError(
          msg ||
            "Email atau kata sandi salah."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (demoEmail, demoPassword, expectedRole) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setFieldErrors({});
    setError("");
    setLoading(true);
    try {
      const loggedUser = await login(demoEmail, demoPassword);
      if (expectedRole && loggedUser?.role !== expectedRole) {
        logout();
        throw new Error("Akun demo tidak sesuai dengan portal ini.");
      }
      if (loggedUser?.role === "admin") navigate("/admin");
      else if (loggedUser?.role === "kurir") navigate("/kurir");
      else navigate("/");
    } catch (err) {
      const msg = err.message || "";
      setError(
        msg.includes("Failed to fetch") || msg.includes("NetworkError")
          ? "Gagal terhubung ke server backend! Pastikan server backend sudah dinyalakan di port 3000."
          : msg || "Gagal masuk dengan akun demo."
      );
    } finally {
      setLoading(false);
    }
  };

  const portalTitle = isAdmin
    ? "Masuk Panel Admin"
    : isKurir
    ? "Masuk Portal Kurir"
    : "Masuk ke Akun";

  return (
    <div className="auth-dedicated-layout">
      <div className="auth-card-container animate-fade-in">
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
          <h1 className="auth-title">{portalTitle}</h1>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: "18px" }}>
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              {isPelanggan ? "Email / No. WhatsApp" : "Email"}
            </label>
            <div className="input-with-icon">
              <Mail size={15} className="input-icon" />
              <input
                id="login-email"
                type={isPelanggan ? "text" : "email"}
                required
                maxLength={100}
                autoComplete="username"
                className={`form-input ${fieldErrors.email ? "is-invalid" : ""}`}
                placeholder={
                  isPelanggan
                    ? "Email atau nomor WhatsApp"
                    : "Email akun"
                }
                value={email}
                onChange={(e) => {
                  const next = isPelanggan
                    ? sanitizeAuthIdentifier(e.target.value)
                    : sanitizeEmail(e.target.value);
                  setEmail(next);
                  clearFieldError("email");
                  setError("");
                }}
              />
            </div>
            {fieldErrors.email && <span className="auth-field-error">{fieldErrors.email}</span>}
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
              {(isPelanggan || isAdmin) && (
                <button
                  type="button"
                  className="link-subtle"
                  onClick={() => navigate(isAdmin ? "/admin/forgot-password" : "/forgot-password")}
                >
                  Lupa kata sandi?
                </button>
              )}
            </div>
            <div className="input-with-icon">
              <Lock size={15} className="input-icon" />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                maxLength={64}
                autoComplete="current-password"
                className={`form-input ${fieldErrors.password ? "is-invalid" : ""}`}
                style={{ paddingRight: "40px" }}
                placeholder="Kata sandi"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value.slice(0, 64));
                  clearFieldError("password");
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
            {fieldErrors.password && (
              <span className="auth-field-error">{fieldErrors.password}</span>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary btn-block auth-submit-btn"
          >
            {loading ? "Memproses..." : "Masuk"}
          </button>
        </form>

        {isPelanggan && (
          <div className="auth-footer-prompt">
            <span>Belum punya akun?</span>{" "}
            <button
              type="button"
              className="auth-link-bold"
              onClick={() => navigate("/register")}
            >
              Daftar
            </button>
          </div>
        )}

        {isKurir && (
          <div className="auth-info-note">
            Lupa kata sandi? Hubungi Admin Apotek untuk reset.
          </div>
        )}

        <div className="auth-demo-wrap">
          <button
            type="button"
            className="auth-demo-trigger"
            disabled={loading}
            onClick={() =>
              isAdmin
                ? handleQuickLogin("admin@apotekhadinata.com", "password123", "admin")
                : isKurir
                ? handleQuickLogin("kurir@apotekhadinata.com", "password123", "kurir")
                : handleQuickLogin("budi@gmail.com", "password123", "user")
            }
          >
            {isAdmin
              ? "Masuk cepat dengan akun demo (Admin)"
              : isKurir
              ? "Masuk cepat dengan akun demo (Kurir)"
              : "Masuk cepat dengan akun demo (Budi)"}
          </button>
        </div>
      </div>

      <PortalFooter variant="auth" />
    </div>
  );
};
