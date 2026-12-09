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
        className={`portal-notif-btn ${isOpen || isActive ? "is-active" : ""}`}
        onClick={handleToggle}
        aria-label="Notifikasi Sistem"
        title={`Pusat Notifikasi (${unreadCount} belum dibaca)`}
      >
        <Bell size={18} strokeWidth={1.7} />
        {unreadCount > 0 && (
          <span className="portal-notif-badge">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notif-bell-popover">
          <div className="notif-pop-head">
            <div className="notif-pop-title">
              <span>Notifikasi</span>
              {unreadCount > 0 && <span className="notif-pop-count">{unreadCount}</span>}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                className="notif-pop-mark"
                onClick={handleMarkAllRead}
              >
                <CheckCheck size={13} /> Tandai dibaca
              </button>
            )}
          </div>

          <div className="notif-pop-list">
            {notifications.length === 0 ? (
              <div className="notif-pop-empty">Tidak ada notifikasi baru</div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => handleClickItem(n)}
                  className={`notif-pop-row ${n.is_read ? "" : "is-unread"}`}
                >
                  <div className="notif-pop-content">
                    <div className="notif-pop-row-title">
                      {!n.is_read && <span className="notif-pop-dot" aria-hidden="true" />}
                      <span>{n.title}</span>
                    </div>
                    <div className="notif-pop-msg">{n.message}</div>
                    <div className="notif-pop-time">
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
                    className="notif-pop-del"
                    onClick={(e) => handleDelete(e, n.id)}
                    title="Hapus notifikasi"
                    aria-label="Hapus notifikasi"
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
