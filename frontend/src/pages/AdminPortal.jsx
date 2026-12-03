import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { api } from "../services/api";
import { DashboardAdmin } from "./DashboardAdmin";
import { AdminMedicines } from "./AdminMedicines";
import { AdminOrders } from "./AdminOrders";
import { AdminChatConsole } from "./ChatView";
import { AdminSettings } from "./AdminSettings";
import { NotificationsPage } from "./NotificationsPage";
import { NotificationBell } from "../components/NotificationBell";
import { PortalFooter } from "../components/PortalFooter";
import {
  LayoutDashboard,
  Layers,
  Package,
  MessageSquare,
  SlidersHorizontal,
  Bell,
  LogOut,
  ExternalLink,
  ShieldCheck,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";

const ADMIN_NAV_GROUPS = [
  {
    section: "Operasional",
    items: [
      {
        id: "dashboard",
        label: "Ringkasan",
        subtitle: "Omzet harian, pesanan aktif, dan pantauan stok FEFO",
        icon: LayoutDashboard,
      },
      {
        id: "orders",
        label: "Pesanan & Kirim",
        subtitle: "ACC pesanan, siapkan obat, dan pantau pengantaran kurir",
        icon: Package,
      },
      {
        id: "medicines",
        label: "Obat & FEFO",
        subtitle: "Kelola katalog obat, batch kedaluwarsa, dan mutasi stok",
        icon: Layers,
      },
      {
        id: "chats",
        label: "Konsultasi",
        subtitle: "Balas pertanyaan obat dan pesanan dari pelanggan",
        icon: MessageSquare,
      },
    ],
  },
  {
    section: "Sistem",
    items: [
      {
        id: "notifications",
        label: "Notifikasi",
        subtitle: "Pemberitahuan pesanan masuk, kurir, dan peringatan FEFO",
        icon: Bell,
      },
      {
        id: "settings",
        label: "Pengaturan",
        subtitle: "Konfigurasi gerai, ongkir, akun kurir, dan riwayat aktivitas",
        icon: SlidersHorizontal,
      },
    ],
  },
];

export const AdminPortal = () => {
  const { user, isAuthenticated, role, logout } = useAuth();
  const { navigate } = useRouter();

  // Active admin tab: 'dashboard' | 'medicines' | 'orders' | 'chats' | 'notifications' | 'settings'
  const [activeTab, setActiveTab] = useState("dashboard");
  const [settingsSubTab, setSettingsSubTab] = useState("settings");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [navCounts, setNavCounts] = useState({ orders: 0, chats: 0 });

  useEffect(() => {
    if (!isAuthenticated || role !== "admin") return undefined;
    const loadCounts = async () => {
      try {
        const [ordRes, chatRes] = await Promise.allSettled([
          api.getAllOrders(),
          api.getAdminChatRooms(),
        ]);
        const ordersPendingAction =
          ordRes.status === "fulfilled" && Array.isArray(ordRes.value?.data)
            ? ordRes.value.data.filter((o) =>
                ["pending", "paid", "processing"].includes(o.order_status)
              ).length
            : 0;
        const unreadChats =
          chatRes.status === "fulfilled" && Array.isArray(chatRes.value?.data)
            ? chatRes.value.data.reduce((sum, r) => sum + (r.unread_count || 0), 0)
            : 0;
        setNavCounts({ orders: ordersPendingAction, chats: unreadChats });
      } catch {
        // silent background count refresh
      }
    };
    loadCounts();
    const interval = setInterval(loadCounts, 30000);
    return () => clearInterval(interval);
  }, [isAuthenticated, role, activeTab]);

  // Normalisasi nama tab untuk kompatibilitas nama legacy ('admin_orders', 'admin_medicines', dll.)
  const normalizeTab = (tab) => {
    if (!tab) return "dashboard";
    if (tab === "admin_orders" || tab === "orders") return "orders";
    if (tab === "admin_medicines" || tab === "medicines") return "medicines";
    if (tab === "admin_chats" || tab === "chats") return "chats";
    if (tab === "admin_notifications" || tab === "notifications") return "notifications";
    if (tab === "admin_settings" || tab === "settings") return "settings";
    return tab;
  };

  const currentTab = normalizeTab(activeTab);

  const handleSelectTab = (tabId) => {
    const next = normalizeTab(tabId);
    if (next === "settings") setSettingsSubTab("settings");
    setActiveTab(next);
    setSidebarOpen(false);
  };

  const activeNavItem =
    ADMIN_NAV_GROUPS.flatMap((group) => group.items).find((item) => item.id === currentTab) ||
    ADMIN_NAV_GROUPS[0].items[0];

  // Route protection
  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/admin/login");
    } else if (role !== "admin") {
      if (role === "kurir") navigate("/kurir");
      else navigate("/");
    }
  }, [isAuthenticated, role]);

  if (!isAuthenticated || role !== "admin") {
    return (
      <div className="auth-dedicated-layout">
        <div className="auth-card-container" style={{ textAlign: "center" }}>
          <h2>Akses Terbatas Admin Apotek</h2>
          <p style={{ color: "var(--color-text-muted)", margin: "12px 0 20px" }}>
            Halaman ini khusus untuk Admin Apotek Hadinata.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate("/admin/login")}
          >
            Masuk sebagai Admin
          </button>
        </div>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    navigate("/admin/login");
  };

  return (
    <div className={`admin-shell ${sidebarCollapsed ? "is-collapsed" : ""}`}>
      {sidebarOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Admin Sidebar */}
      <aside className={`admin-sidebar ${sidebarOpen ? "is-open" : ""}`} aria-label="Navigasi Admin">
        <div className="admin-sidebar-header">
          <div
            className="admin-sidebar-brand"
            onClick={() => handleSelectTab("dashboard")}
            title="Ringkasan Dasbor"
          >
            <img
              src="/logo-apotek.png"
              alt="Logo Apotek Hadinata"
              className="admin-brand-logo"
            />
            <div className="admin-brand-text">
              <div className="admin-brand-title">
                Apotek <span>Hadinata</span>
              </div>
              <div className="admin-brand-sub">Panel Admin</div>
            </div>
          </div>

          <button
            type="button"
            className="admin-sidebar-toggle"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            title={sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            aria-label={sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>

          <button
            type="button"
            className="admin-sidebar-close"
            onClick={() => setSidebarOpen(false)}
            title="Tutup menu"
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="admin-sidebar-nav">
          {ADMIN_NAV_GROUPS.map((group) => (
            <div key={group.section} className="admin-nav-group">
              <div className="admin-nav-section-label">{group.section}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                const badgeCount = navCounts[item.id] || 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`admin-sidebar-item ${isActive ? "active" : ""}`}
                    onClick={() => handleSelectTab(item.id)}
                    title={item.label}
                  >
                    <Icon size={17} strokeWidth={1.6} />
                    <span className="admin-sidebar-item-label">{item.label}</span>
                    {badgeCount > 0 && (
                      <span className="admin-sidebar-count">{badgeCount}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <button
            type="button"
            className="admin-sidebar-action"
            onClick={() => navigate("/")}
            title="Lihat tampilan etalase obat pelanggan"
          >
            <ExternalLink size={16} />
            <span className="admin-sidebar-action-label">Etalase Toko</span>
          </button>

          <button
            type="button"
            className="admin-sidebar-action is-danger"
            onClick={handleLogout}
            title="Keluar dari sesi Admin"
          >
            <LogOut size={16} />
            <span className="admin-sidebar-action-label">Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="admin-main-area">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              title="Buka menu navigasi"
              aria-label="Buka menu navigasi"
            >
              <Menu size={18} />
            </button>

            <div className="admin-topbar-heading">
              <h1 className="admin-topbar-title">{activeNavItem.label}</h1>
              <p className="admin-topbar-sub">{activeNavItem.subtitle}</p>
            </div>
          </div>

          <div className="admin-topbar-right">
            <NotificationBell
              onOpenPage={() => handleSelectTab("notifications")}
              isActive={currentTab === "notifications"}
            />

            <button
              type="button"
              className="portal-user-badge"
              onClick={() => {
                setSettingsSubTab("security");
                setActiveTab("settings");
              }}
              title="Klik untuk ubah kata sandi Admin"
              style={{ cursor: "pointer", background: "var(--color-bg)", textAlign: "left" }}
            >
              <ShieldCheck size={16} className="text-primary" />
              <div className="portal-user-info">
                <span className="portal-user-name">{user?.name || "Admin Apotek"}</span>
                <span className="portal-user-role">Admin • Ubah Sandi</span>
              </div>
            </button>
          </div>
        </header>

        <main className="admin-content-body">
          <div className="admin-content-inner animate-fade-in">
            {currentTab === "dashboard" && (
              <DashboardAdmin onNavigate={(tab) => handleSelectTab(tab)} />
            )}
            {currentTab === "medicines" && (
              <AdminMedicines onBack={() => handleSelectTab("dashboard")} />
            )}
            {currentTab === "orders" && (
              <AdminOrders key="admin_orders_view" onBack={() => handleSelectTab("dashboard")} />
            )}
            {currentTab === "chats" && (
              <AdminChatConsole onBack={() => handleSelectTab("dashboard")} />
            )}
            {currentTab === "notifications" && (
              <NotificationsPage
                role="admin"
                onNavigateTarget={(n) => {
                  if (n.type === "chat") handleSelectTab("chats");
                  else if (n.type === "near_expiry" || n.type === "stock") handleSelectTab("medicines");
                  else handleSelectTab("orders");
                }}
              />
            )}
            {currentTab === "settings" && (
              <AdminSettings
                initialTab={settingsSubTab}
                onBack={() => handleSelectTab("dashboard")}
              />
            )}
          </div>
        </main>

        <PortalFooter variant="portal" />
      </div>
    </div>
  );
};

