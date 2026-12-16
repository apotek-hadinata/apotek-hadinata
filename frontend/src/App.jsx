import React from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { RouterProvider, useRouter } from "./context/RouterContext";
import { DialogProvider } from "./context/DialogContext";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { AdminPortal } from "./pages/AdminPortal";
import { CourierPortal } from "./pages/CourierPortal";
import { CustomerStorefront } from "./pages/CustomerStorefront";

function AppContent() {
  const { loading } = useAuth();
  const { currentPath } = useRouter();

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <img
            src="/logo-apotek.png"
            alt="Logo Apotek Hadinata"
            style={{ width: "56px", height: "56px", objectFit: "contain", margin: "0 auto 12px", display: "block" }}
          />
          <p style={{ color: "var(--color-primary)", fontWeight: 700, fontSize: "0.95rem" }}>
            Memuat Sistem Apotek Hadinata...
          </p>
        </div>
      </div>
    );
  }

  // 1. Halaman Login & Lupa Sandi Khusus Portal Admin
  if (currentPath === "/admin/login") {
    return <LoginPage portal="admin" />;
  }

  if (currentPath === "/admin/forgot-password") {
    return <ForgotPasswordPage portal="admin" />;
  }

  // 2. Halaman / Layout Khusus Portal Admin
  if (currentPath.startsWith("/admin")) {
    return <AdminPortal />;
  }

  // 3. Halaman Login & Lupa Sandi Khusus Portal Logistik Kurir
  if (currentPath === "/kurir/login") {
    return <LoginPage portal="kurir" />;
  }

  if (currentPath === "/kurir/forgot-password") {
    return <ForgotPasswordPage portal="kurir" />;
  }

  // 4. Halaman / Layout Khusus Portal Logistik Kurir
  if (currentPath.startsWith("/kurir")) {
    return <CourierPortal />;
  }

  // 5. Halaman Khusus Login Pelanggan
  if (currentPath === "/login") {
    return <LoginPage portal="pelanggan" />;
  }

  // 4. Halaman Khusus Register
  if (currentPath === "/register") {
    return <RegisterPage />;
  }

  // 5. Halaman Khusus Lupa / Reset Password
  if (currentPath === "/forgot-password") {
    return <ForgotPasswordPage />;
  }

  // 6. Halaman Khusus Toko / Etalase Pelanggan (Katalog, Keranjang, Pesanan Saya, Chat Konsultasi)
  return <CustomerStorefront />;
}

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider>
        <DialogProvider>
          <AppContent />
        </DialogProvider>
      </RouterProvider>
    </AuthProvider>
  );
}
