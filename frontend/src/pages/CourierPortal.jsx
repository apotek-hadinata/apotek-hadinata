import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { DashboardCourier } from "./DashboardCourier";
import { NotificationsPage } from "./NotificationsPage";
import { NotificationBell } from "../components/NotificationBell";
import { StaffProfileModal } from "../components/StaffProfileModal";
import { AccountMenu } from "../components/AccountMenu";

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
          <h2>Akses Khusus Kurir</h2>
          <p style={{ color: "var(--color-text-muted)", margin: "12px 0 20px" }}>
            Halaman ini khusus untuk kurir Apotek Hadinata.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate("/kurir/login")}
          >
            Masuk sebagai Kurir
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
              <div className="portal-brand-sub">Portal Kurir</div>
            </div>
          </div>

          <div className="portal-header-actions">
            <NotificationBell
              onOpenPage={() => {
                setShowNotifications((prev) => !prev);
                window.scrollTo({ top: 0, behavior: "instant" });
              }}
              isActive={showNotifications}
            />

            <span className="admin-topbar-divider" aria-hidden="true" />

            <AccountMenu
              name={user?.name || "Kurir Internal"}
              email={user?.email}
              subtitle={user?.license_plate || user?.email || "Kurir Internal"}
              onOpenProfile={() => setIsProfileOpen(true)}
              onLogout={handleLogout}
            />
          </div>
        </div>
      </header>

      {/* Main Courier Content View */}
      <main className="portal-main-content">
        <div className="portal-content-wrapper courier-content-wrap animate-fade-in">
          {showNotifications ? (
            <NotificationsPage
              role="kurir"
              onBack={() => {
                setShowNotifications(false);
                window.scrollTo({ top: 0, behavior: "instant" });
              }}
              onNavigateTarget={() => {
                setShowNotifications(false);
                window.scrollTo({ top: 0, behavior: "instant" });
              }}
            />
          ) : (
            <DashboardCourier />
          )}
        </div>
      </main>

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

