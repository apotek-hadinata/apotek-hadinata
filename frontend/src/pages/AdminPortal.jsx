import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { DashboardAdmin } from "./DashboardAdmin";
import { AdminMedicines } from "./AdminMedicines";
import { AdminOrders } from "./AdminOrders";
import { AdminChatConsole } from "./ChatView";
import { AdminSettings } from "./AdminSettings";
import {
  LayoutDashboard,
  Layers,
  Package,
  MessageSquare,
  SlidersHorizontal,
  LogOut,
  ExternalLink,
  ShieldCheck,
  User,
  Bell,
} from "lucide-react";

export const AdminPortal = () => {
  const { user, isAuthenticated, role, logout } = useAuth();
  const { navigate } = useRouter();

  // Active admin tab: 'dashboard' | 'medicines' | 'orders' | 'chats' | 'settings'
  const [activeTab, setActiveTab] = useState("dashboard");

  // Route protection
  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/login");
    } else if (role !== "admin") {
      if (role === "kurir") navigate("/kurir");
      else navigate("/");
    }
  }, [isAuthenticated, role]);

  if (!isAuthenticated || role !== "admin") {
    return (
      <div className="auth-dedicated-layout">
        <div className="auth-card-container" style={{ textAlign: "center" }}>
          <h2>Akses Terbatas Administrator</h2>
          <p style={{ color: "var(--color-text-muted)", margin: "12px 0 20px" }}>
            Halaman ini khusus untuk staf apotek dan administrator resmi Apotek Hadinata.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate("/login")}
          >
            Masuk sebagai Admin
          </button>
        </div>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="portal-dedicated-layout admin-portal">
      {/* Top Dedicated Admin Header */}
      <header className="portal-header">
        <div className="portal-header-inner">
          <div className="portal-brand" onClick={() => setActiveTab("dashboard")} style={{ cursor: "pointer" }}>
            <div className="portal-brand-badge admin-badge">
              <span>H+</span>
            </div>
            <div>
              <div className="portal-brand-title">
                APOTEK <span>HADINATA</span>
              </div>
              <div className="portal-brand-sub">Panel Administrator & Apoteker</div>
            </div>
          </div>

          <div className="portal-header-actions">
            <button
              type="button"
              className="btn btn-sm btn-outline portal-store-link"
              onClick={() => navigate("/")}
              title="Lihat tampilan etalase obat pelanggan"
            >
              <ExternalLink size={14} />
              <span>Etalase Toko</span>
            </button>

            <div className="portal-user-badge">
              <ShieldCheck size={16} className="text-primary" />
              <div className="portal-user-info">
                <span className="portal-user-name">{user?.name || "Apoteker Hadinata"}</span>
                <span className="portal-user-role">Admin Pengelola</span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-sm btn-danger-soft portal-logout-btn"
              onClick={handleLogout}
              title="Keluar dari sesi Administrator"
            >
              <LogOut size={15} />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {/* Dedicated Admin Navigation Bar */}
        <nav className="portal-nav-bar">
          <div className="portal-nav-inner">
            <button
              type="button"
              className={`portal-nav-tab ${activeTab === "dashboard" ? "active" : ""}`}
              onClick={() => setActiveTab("dashboard")}
            >
              <LayoutDashboard size={16} />
              <span>Ringkasan Dasbor</span>
            </button>

            <button
              type="button"
              className={`portal-nav-tab ${activeTab === "medicines" ? "active" : ""}`}
              onClick={() => setActiveTab("medicines")}
            >
              <Layers size={16} />
              <span>Master Obat & FEFO</span>
            </button>

            <button
              type="button"
              className={`portal-nav-tab ${activeTab === "orders" ? "active" : ""}`}
              onClick={() => setActiveTab("orders")}
            >
              <Package size={16} />
              <span>Pesanan & Pengiriman</span>
            </button>

            <button
              type="button"
              className={`portal-nav-tab ${activeTab === "chats" ? "active" : ""}`}
              onClick={() => setActiveTab("chats")}
            >
              <MessageSquare size={16} />
              <span>Konsultasi Pasien</span>
            </button>

            <button
              type="button"
              className={`portal-nav-tab ${activeTab === "settings" ? "active" : ""}`}
              onClick={() => setActiveTab("settings")}
            >
              <SlidersHorizontal size={16} />
              <span>Pengaturan & Staf</span>
            </button>
          </div>
        </nav>
      </header>

      {/* Main Admin View Container */}
      <main className="portal-main-content">
        <div className="portal-content-wrapper animate-fade-in">
          {activeTab === "dashboard" && (
            <DashboardAdmin onNavigate={setActiveTab} />
          )}
          {activeTab === "medicines" && (
            <AdminMedicines onBack={() => setActiveTab("dashboard")} />
          )}
          {activeTab === "orders" && (
            <AdminOrders key="admin_orders_view" onBack={() => setActiveTab("dashboard")} />
          )}
          {activeTab === "chats" && (
            <AdminChatConsole onBack={() => setActiveTab("dashboard")} />
          )}
          {activeTab === "settings" && (
            <AdminSettings onBack={() => setActiveTab("dashboard")} />
          )}
        </div>
      </main>
    </div>
  );
};

