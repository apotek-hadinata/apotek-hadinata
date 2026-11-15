import React from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { RouterProvider, useRouter } from "./context/RouterContext";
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
          <div className="brand-icon-wrapper" style={{ margin: "0 auto 12px", width: "42px", height: "42px", fontSize: "1.1rem" }}>
            H+
          </div>
          <p style={{ color: "var(--color-primary)", fontWeight: 700, fontSize: "0.95rem" }}>
            Memuat Sistem Apotek Hadinata...
          </p>
        </div>
      </div>
    );
  }

  // 1. Halaman / Layout Khusus Portal Admin
  if (currentPath.startsWith("/admin")) {
    return <AdminPortal />;
  }

  // 2. Halaman / Layout Khusus Portal Logistik Kurir
  if (currentPath.startsWith("/kurir")) {
    return <CourierPortal />;
  }

  // 3. Halaman Khusus Login
  if (currentPath === "/login") {
    return <LoginPage />;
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
        <AppContent />
      </RouterProvider>
    </AuthProvider>
  );
}
