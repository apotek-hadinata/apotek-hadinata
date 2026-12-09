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
import { StaffProfileModal } from "../components/StaffProfileModal";
import { AccountMenu } from "../components/AccountMenu";
import {
  LayoutDashboard,
  Layers,
  ShieldAlert,
  Tag,
  History,
  Package,
  MessageSquare,
  SlidersHorizontal,
  Users,
  Truck,
  ScrollText,
  ExternalLink,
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
        subtitle: "Omzet dan aktivitas harian",
        icon: LayoutDashboard,
      },
      {
        id: "orders",
        label: "Pesanan & Kirim",
        subtitle: "Proses pesanan dan pengantaran",
        icon: Package,
      },
      {
        id: "chats",
        label: "Konsultasi",
        subtitle: "Pesan konsultasi pelanggan",
        icon: MessageSquare,
      },
    ],
  },
  {
    section: "Katalog & Stok",
    items: [
      {
        id: "medicines",
        label: "Produk",
        subtitle: "Daftar produk dan harga",
        icon: Layers,
      },
      {
        id: "batches",
        label: "Informasi Stok",
        subtitle: "Stok tersedia & masa kedaluwarsa",
        icon: ShieldAlert,
      },
      {
        id: "categories",
        label: "Kategori",
        subtitle: "Kategori produk etalase",
        icon: Tag,
      },
      {
        id: "stock_logs",
        label: "Riwayat Stok",
        subtitle: "Catatan stok masuk & keluar",
        icon: History,
      },
    ],
  },
  {
    section: "Sistem",
    items: [
      {
        id: "settings",
        label: "Operasional & Ongkir",
        subtitle: "Info gerai, ongkir, dan shift",
        icon: SlidersHorizontal,
      },
      {
        id: "settings_users",
        label: "Kurir & Akun",
        subtitle: "Akun kurir dan pelanggan",
        icon: Users,
      },
      {
        id: "settings_batches",
        label: "Jadwal Shift",
        subtitle: "Antrean pengantaran harian",
        icon: Truck,
      },
      {
        id: "settings_activity",
        label: "Riwayat Aktivitas",
        subtitle: "Log aktivitas Admin",
        icon: ScrollText,
      },
    ],
  },
];

export const AdminPortal = () => {
  const { user, isAuthenticated, role, logout } = useAuth();
  const { navigate } = useRouter();

  // Active admin tab: 'dashboard' | 'medicines' | 'orders' | 'chats' | 'notifications' | 'settings'
  const [activeTab, setActiveTab] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [navCounts, setNavCounts] = useState({ orders: 0, chats: 0, batches: 0 });

  useEffect(() => {
    if (!isAuthenticated || role !== "admin") return undefined;
    const loadCounts = async () => {
      try {
        const [ordRes, chatRes, expRes] = await Promise.allSettled([
          api.getAllOrders(),
          api.getAdminChatRooms(),
          api.getExpiredBatches(30),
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
        const expiryWarnings =
          expRes.status === "fulfilled" && Array.isArray(expRes.value?.data)
            ? expRes.value.data.length
            : 0;
        setNavCounts({ orders: ordersPendingAction, chats: unreadChats, batches: expiryWarnings });
      } catch {
        // silent background count refresh
      }
    };
    loadCounts();
    const interval = setInterval(loadCounts, 30000);
    const onRefreshCounts = () => loadCounts();
    window.addEventListener("apotek:admin-counts-refresh", onRefreshCounts);
    return () => {
      clearInterval(interval);
      window.removeEventListener("apotek:admin-counts-refresh", onRefreshCounts);
    };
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

  const SETTINGS_TAB_MAP = {
    settings: "settings",
    settings_users: "users",
    settings_batches: "batches",
    settings_activity: "activity",
  };

  const handleSelectTab = (tabId) => {
    const next = normalizeTab(tabId);
    setActiveTab(next);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const activeNavItem =
    currentTab === "notifications"
      ? {
          label: "Notifikasi",
          subtitle: "Pemberitahuan operasional",
        }
      : ADMIN_NAV_GROUPS.flatMap((group) => group.items).find((item) => item.id === currentTab) ||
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
                    title={badgeCount > 0 ? `${item.label} (${badgeCount})` : item.label}
                  >
                    <Icon size={17} strokeWidth={1.6} />
                    <span className="admin-sidebar-item-label">{item.label}</span>
                    {badgeCount > 0 && (
                      <>
                        <span
                          className={`admin-sidebar-count ${item.id === "batches" ? "is-danger" : ""}`}
                        >
                          {badgeCount > 99 ? "99+" : badgeCount}
                        </span>
                        <span
                          className={`admin-sidebar-collapsed-dot ${item.id === "batches" ? "is-danger" : ""}`}
                          aria-hidden="true"
                        />
                      </>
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

            <span className="admin-topbar-divider" aria-hidden="true" />

            <AccountMenu
              name={user?.name || "Admin Apotek"}
              email={user?.email}
              subtitle={user?.email || "Panel Admin"}
              onOpenProfile={() => setIsProfileOpen(true)}
              onLogout={handleLogout}
            />
          </div>
        </header>

        <main className={`admin-content-body ${currentTab === "chats" ? "is-chat-tab" : ""}`}>
          <div className="admin-content-inner animate-fade-in">
            {currentTab === "dashboard" && (
              <DashboardAdmin onNavigate={(tab) => handleSelectTab(tab)} />
            )}
            {["medicines", "batches", "categories", "stock_logs"].includes(currentTab) && (
              <AdminMedicines section={currentTab} onBack={() => handleSelectTab("dashboard")} />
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
                  else if (n.type === "near_expiry") handleSelectTab("batches");
                  else if (n.type === "stock") handleSelectTab("medicines");
                  else handleSelectTab("orders");
                }}
              />
            )}
            {SETTINGS_TAB_MAP[currentTab] && (
              <AdminSettings
                initialTab={SETTINGS_TAB_MAP[currentTab]}
                onBack={() => handleSelectTab("dashboard")}
              />
            )}
          </div>
        </main>
      </div>

      <StaffProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        user={user}
        roleLabel="Admin Apotek"
        onLogout={handleLogout}
      />
    </div>
  );
};

