import React, { useState, useEffect, useRef } from "react";
import { api } from "../services/api";
import { Bell, CheckCheck, Trash2 } from "lucide-react";

export const NotificationBell = ({ onNotificationClick, onOpenPage, isActive = false }) => {
  const [notifications, setNotifications] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const bellRef = useRef(null);

  const loadNotifications = async () => {
    try {
      const res = await api.getNotifications();
      if (res?.data && Array.isArray(res.data)) {
        setNotifications(res.data);
      }
    } catch {
      // silent background fetch
    }
  };

  useEffect(() => {
    loadNotifications();
    const interval = setInterval(loadNotifications, 15000);
    const onExternalUpdate = () => loadNotifications();
    window.addEventListener("apotek:notifications-updated", onExternalUpdate);
    return () => {
      clearInterval(interval);
      window.removeEventListener("apotek:notifications-updated", onExternalUpdate);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleToggle = () => {
    if (onOpenPage) {
      onOpenPage();
      return;
    }
    const next = !isOpen;
    setIsOpen(next);
    if (next) loadNotifications();
  };

  const handleClickItem = async (notif) => {
    if (!notif.is_read) {
      try {
        await api.markNotificationRead(notif.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
        );
      } catch {
        // ignore
      }
    }
    if (onNotificationClick) {
      onNotificationClick(notif);
    }
    setIsOpen(false);
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {
      // ignore
    }
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    try {
      await api.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <div style={{ position: "relative" }} ref={bellRef}>
      <button
        type="button"
        className={`btn btn-sm ${isOpen || isActive ? "btn-primary" : "btn-secondary"}`}
        onClick={handleToggle}
        aria-label="Notifikasi Sistem"
        title={`Pusat Notifikasi (${unreadCount} belum dibaca)`}
        style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "6px" }}
      >
        <Bell size={15} />
        {unreadCount > 0 && (
          <span
            style={{
              background: "var(--color-danger, #dc2626)",
              color: "#ffffff",
              fontSize: "0.68rem",
              fontWeight: 800,
              padding: "1px 6px",
              borderRadius: "999px",
              lineHeight: 1.3,
            }}
          >
            {unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: "340px",
            maxWidth: "90vw",
            background: "#ffffff",
            border: "1px solid var(--color-border-strong, #cbd5e1)",
            borderRadius: "var(--radius-lg, 12px)",
            boxShadow: "var(--shadow-lg, 0 10px 25px rgba(0,0,0,0.12))",
            zIndex: 1200,
            overflow: "hidden",
            color: "var(--color-text-main, #0f172a)",
          }}
        >
          <div
            style={{
              padding: "10px 14px",
              borderBottom: "1px solid var(--color-border, #e2e8f0)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "#f4f6f3",
            }}
          >
            <strong style={{ fontSize: "0.82rem" }}>
              Notifikasi {unreadCount > 0 ? `(${unreadCount})` : ""}
            </strong>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-primary, #0f766e)",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <CheckCheck size={13} /> Tandai dibaca
              </button>
            )}
          </div>

          <div style={{ maxHeight: "330px", overflowY: "auto" }}>
            {notifications.length === 0 ? (
              <div
                style={{
                  padding: "28px 16px",
                  textAlign: "center",
                  color: "var(--color-text-muted, #64748b)",
                  fontSize: "0.8rem",
                }}
              >
                Tidak ada notifikasi baru.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => handleClickItem(n)}
                  style={{
                    padding: "11px 14px",
                    borderBottom: "1px solid var(--color-border, #e2e8f0)",
                    background: n.is_read ? "#ffffff" : "var(--color-primary-light, #f0fdfa)",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "8px",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: "0.81rem",
                        fontWeight: n.is_read ? 600 : 700,
                        marginBottom: "2px",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      {!n.is_read && (
                        <span
                          style={{
                            width: "7px",
                            height: "7px",
                            borderRadius: "50%",
                            background: "var(--color-primary, #0f766e)",
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <span>{n.title}</span>
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted, #64748b)", lineHeight: 1.4 }}>
                      {n.message}
                    </div>
                    <div
                      style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: "0.66rem",
                        color: "var(--color-text-subtle, #94a3b8)",
                        marginTop: "4px",
                      }}
                    >
                      {n.createdAt
                        ? new Date(n.createdAt).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, n.id)}
                    title="Hapus notifikasi"
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--color-text-subtle, #94a3b8)",
                      cursor: "pointer",
                      padding: "2px",
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
