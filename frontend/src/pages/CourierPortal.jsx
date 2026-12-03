import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { DashboardCourier } from "./DashboardCourier";
import { NotificationsPage } from "./NotificationsPage";
import { NotificationBell } from "../components/NotificationBell";
import { PortalFooter } from "../components/PortalFooter";
import { StaffProfileModal } from "../components/StaffProfileModal";
import { LogOut, User } from "lucide-react";

export const CourierPortal = () => {
  const { user, isAuthenticated, role, logout } = useAuth();
  const { navigate } = useRouter();
  const [showNotifications, setShowNotifications] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  // Route protection
  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/kurir/login");
    } else if (role !== "kurir") {
      if (role === "admin") navigate("/admin");
      else navigate("/");
    }
  }, [isAuthenticated, role]);

  if (!isAuthenticated || role !== "kurir") {
    return (
      <div className="auth-dedicated-layout">
        <div className="auth-card-container" style={{ textAlign: "center" }}>
          <h2>Akses Terbatas Kurir Internal</h2>
          <p style={{ color: "var(--color-text-muted)", margin: "12px 0 20px" }}>
            Halaman ini khusus untuk Kurir Internal Apotek Hadinata.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate("/kurir/login")}
          >
            Masuk sebagai Kurir Internal
          </button>
        </div>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    navigate("/kurir/login");
  };

  return (
    <div className="portal-dedicated-layout courier-portal">
      {/* Top Dedicated Courier Header */}
      <header className="portal-header courier-header">
        <div className="portal-header-inner">
          <div className="portal-brand">
            <img
              src="/logo-apotek.png"
              alt="Logo Apotek Hadinata"
              className="portal-brand-logo"
            />
            <div>
              <div className="portal-brand-title">
                Apotek <span>Hadinata</span>
              </div>
              <div className="portal-brand-sub">Portal Kurir Internal</div>
            </div>
          </div>

          <div className="portal-header-actions">
            <NotificationBell
              onOpenPage={() => setShowNotifications((prev) => !prev)}
              isActive={showNotifications}
            />

            <button
              type="button"
              className="ml-header-action"
              onClick={() => setIsProfileOpen(true)}
              title="Profil & Keamanan Kurir"
            >
              <User size={17} strokeWidth={1.6} />
              <span>{user?.name?.split(" ")[0] || "Kurir"}</span>
            </button>

            <button
              type="button"
              className="ml-header-action"
              onClick={handleLogout}
              aria-label="Keluar"
              title="Keluar"
            >
              <LogOut size={17} strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Courier Content View */}
      <main className="portal-main-content">
        <div className="portal-content-wrapper animate-fade-in" style={{ maxWidth: "1100px", margin: "0 auto", padding: "16px" }}>
          {showNotifications ? (
            <NotificationsPage
              role="kurir"
              onBack={() => setShowNotifications(false)}
              onNavigateTarget={() => setShowNotifications(false)}
            />
          ) : (
            <DashboardCourier />
          )}
        </div>
      </main>

      <PortalFooter variant="portal" />

      <StaffProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        user={user}
        roleLabel="Kurir Internal"
        onLogout={handleLogout}
      />
    </div>
  );
};

