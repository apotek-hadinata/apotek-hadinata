import React, { useState, useEffect, useMemo } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import {
  Bell,
  Package,
  CreditCard,
  MessageSquare,
  Layers,
  Info,
  Search,
  CheckCheck,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Inbox,
} from "lucide-react";

const CATEGORY_META = {
  pesanan: { label: "Pesanan", icon: Package, color: "#24aeb1", bg: "#e9f7f8" },
  pembayaran: { label: "Pembayaran", icon: CreditCard, color: "#0284c7", bg: "#e0f2fe" },
  konsultasi: { label: "Konsultasi", icon: MessageSquare, color: "#059669", bg: "#d1fae5" },
  stok: { label: "Stok & FEFO", icon: Layers, color: "#d97706", bg: "#fef3c7" },
  sistem: { label: "Sistem & Lainnya", icon: Info, color: "#64748b", bg: "#f1f5f9" },
};

const classifyNotification = (notif) => {
  const type = (notif.type || "").toLowerCase();
  const text = `${notif.title || ""} ${notif.message || ""}`.toLowerCase();

  if (type === "chat") return "konsultasi";
  if (type === "near_expiry" || type === "stock") return "stok";
  if (
    type === "payment" ||
    text.includes("pembayaran") ||
    text.includes("lunas") ||
    text.includes("cod") ||
    text.includes("bayar")
  ) {
    return "pembayaran";
  }
  if (type === "new_order" || type === "order_status" || text.includes("pesanan")) {
    return "pesanan";
  }
  return "sistem";
};

export const NotificationsPage = ({
  role = "user",
  onBack,
  onNavigateTarget,
}) => {
  const { showToast, confirm } = useDialog();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'unread' | 'read'
  const [searchQuery, setSearchQuery] = useState("");

  const emitRefresh = () => {
    window.dispatchEvent(new CustomEvent("apotek:notifications-updated"));
  };

  const loadNotifications = async () => {
    try {
      setLoading(true);
      const res = await api.getNotifications();
      if (res?.data && Array.isArray(res.data)) {
        setNotifications(res.data);
      } else {
        setNotifications([]);
      }
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const readCount = notifications.length - unreadCount;

  const categoryCounts = useMemo(() => {
    const counts = { all: notifications.length, pesanan: 0, pembayaran: 0, konsultasi: 0, stok: 0, sistem: 0 };
    notifications.forEach((n) => {
      const cat = classifyNotification(n);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [notifications]);

  const categories = useMemo(() => {
    const list = [
      { id: "all", label: "Semua", icon: Bell },
      { id: "pesanan", label: "Pesanan", icon: Package },
      { id: "pembayaran", label: "Pembayaran", icon: CreditCard },
      { id: "konsultasi", label: "Konsultasi", icon: MessageSquare },
    ];
    if (role === "admin") {
      list.push({ id: "stok", label: "Stok & FEFO", icon: Layers });
    }
    list.push({ id: "sistem", label: "Sistem & Lainnya", icon: Info });
    return list;
  }, [role]);

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      const cat = classifyNotification(n);
      if (activeCategory !== "all" && cat !== activeCategory) return false;
      if (statusFilter === "unread" && n.is_read) return false;
      if (statusFilter === "read" && !n.is_read) return false;
      if (q) {
        const hay = `${n.title || ""} ${n.message || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, activeCategory, statusFilter, searchQuery]);

  const handleMarkReadAndOpen = async (notif) => {
    if (!notif.is_read) {
      try {
        await api.markNotificationRead(notif.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
        );
        emitRefresh();
      } catch {
        // ignore
      }
    }
    if (onNavigateTarget) {
      onNavigateTarget(notif);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      emitRefresh();
      showToast("Semua notifikasi ditandai sudah dibaca.", "success");
    } catch {
      showToast("Gagal memperbarui status notifikasi.", "error");
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      emitRefresh();
      showToast("Notifikasi berhasil dihapus.", "success");
    } catch {
      showToast("Gagal menghapus notifikasi.", "error");
    }
  };

  const handleDeleteAll = async () => {
    if (notifications.length === 0) return;
    const ok = await confirm({
      title: "Hapus Semua Notifikasi?",
      message: `Seluruh ${notifications.length} notifikasi di akun Anda akan dihapus permanen dan tidak dapat dikembalikan.`,
      confirmText: "Ya, Hapus Semua",
      cancelText: "Batal",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteAllNotifications();
      setNotifications([]);
      emitRefresh();
      showToast("Semua notifikasi berhasil dihapus.", "success");
    } catch {
      showToast("Gagal menghapus semua notifikasi.", "error");
    }
  };

  const subtitleText =
    role === "admin"
      ? "Pusat pemberitahuan pesanan masuk, peringatan batch FEFO, setoran COD, dan konsultasi pelanggan."
      : role === "kurir"
      ? "Pemberitahuan tugas gelombang pengantaran aktif, pengingat shift, dan status paket."
      : "Pemberitahuan aktivitas pesanan, status pembayaran, pengantaran, dan balasan konsultasi Anda.";

  return (
    <div className="notif-page-shell animate-fade-in">
      {/* Header Bar */}
      <div className="notif-page-header">
        <div>
          {onBack && (
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={onBack}
              style={{ marginBottom: "10px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <ArrowLeft size={15} />
              <span>Kembali</span>
            </button>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <h1 className="notif-page-title">Pusat Notifikasi</h1>
            {unreadCount > 0 && (
              <span className="notif-unread-pill">{unreadCount} Belum Dibaca</span>
            )}
          </div>
          <p className="notif-page-sub">{subtitleText}</p>
        </div>
      </div>

      {/* 2-Column Notification Layout matching Wireframe */}
      <div className="notif-layout">
        {/* Left Category Sidebar */}
        <aside className="notif-sidebar">
          <div className="notif-sidebar-card">
            <div className="notif-sidebar-heading">KATEGORI</div>
            <div className="notif-cat-list">
              {categories.map((cat) => {
                const Icon = cat.icon;
                const count = categoryCounts[cat.id] || 0;
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`notif-cat-btn ${isActive ? "active" : ""}`}
                    onClick={() => setActiveCategory(cat.id)}
                  >
                    <span className="notif-cat-btn-left">
                      <Icon size={16} />
                      <span>{cat.label}</span>
                    </span>
                    <span className="notif-cat-count">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right Main Feed */}
        <section className="notif-main">
          {/* Toolbar */}
          <div className="notif-toolbar">
            <div className="notif-tabs">
              <button
                type="button"
                className={`notif-tab-btn ${statusFilter === "all" ? "active" : ""}`}
                onClick={() => setStatusFilter("all")}
              >
                Semua ({notifications.length})
              </button>
              <button
                type="button"
                className={`notif-tab-btn ${statusFilter === "unread" ? "active" : ""}`}
                onClick={() => setStatusFilter("unread")}
              >
                Belum Dibaca ({unreadCount})
              </button>
              <button
                type="button"
                className={`notif-tab-btn ${statusFilter === "read" ? "active" : ""}`}
                onClick={() => setStatusFilter("read")}
              >
                Sudah Dibaca ({readCount})
              </button>
            </div>

            <div className="notif-toolbar-actions">
              <div className="notif-search-box">
                <Search size={15} color="#64748b" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari notifikasi..."
                />
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={handleMarkAllRead}
                  style={{ whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <CheckCheck size={15} />
                  <span>Tandai Semua Dibaca</span>
                </button>
              )}

              {notifications.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={handleDeleteAll}
                  style={{
                    whiteSpace: "nowrap",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    color: "#dc2626",
                    borderColor: "#fecaca",
                    background: "#fff5f5",
                  }}
                >
                  <Trash2 size={15} />
                  <span>Hapus Semua</span>
                </button>
              )}
            </div>
          </div>

          {/* Notification Cards List */}
          {loading ? (
            <div className="notif-empty-state">
              <p>Memuat daftar notifikasi...</p>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="notif-empty-state">
              <Inbox size={40} color="#94a3b8" />
              <h3>Belum Ada Notifikasi</h3>
              <p>
                {searchQuery || activeCategory !== "all" || statusFilter !== "all"
                  ? "Tidak ada notifikasi yang cocok dengan filter pencarian Anda."
                  : "Semua pemberitahuan pesanan, pembayaran, maupun konsultasi akan muncul di sini."}
              </p>
            </div>
          ) : (
            <div className="notif-card-list">
              {filteredNotifications.map((n) => {
                const catKey = classifyNotification(n);
                const meta = CATEGORY_META[catKey] || CATEGORY_META.sistem;
                const CatIcon = meta.icon;
                return (
                  <article
                    key={n.id}
                    className={`notif-card ${!n.is_read ? "is-unread" : ""}`}
                  >
                    <div
                      className="notif-card-icon"
                      style={{ background: meta.bg, color: meta.color }}
                    >
                      <CatIcon size={20} />
                    </div>

                    <div className="notif-card-content">
                      <div className="notif-card-meta-row">
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span
                            className="notif-category-tag"
                            style={{ background: meta.bg, color: meta.color }}
                          >
                            {meta.label}
                          </span>
                          {!n.is_read && <span className="notif-new-dot">Baru</span>}
                        </div>
                        <span className="notif-card-time">
                          {n.createdAt
                            ? new Date(n.createdAt).toLocaleString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                      </div>

                      <h3 className="notif-card-title">{n.title}</h3>
                      <p className="notif-card-message">{n.message}</p>

                      <div className="notif-card-actions">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => handleMarkReadAndOpen(n)}
                          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                        >
                          <span>Lihat Detail</span>
                          <ArrowRight size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => handleDelete(n.id)}
                          style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#dc2626", borderColor: "#fecaca" }}
                        >
                          <Trash2 size={14} />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
