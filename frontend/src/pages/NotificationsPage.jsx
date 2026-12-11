import React, { useState, useEffect, useMemo } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { Pagination } from "../components/Pagination";
import { SelectDropdown } from "../components/SelectDropdown";
import { paginateList } from "../utils/paginate";
import {
  Package,
  CreditCard,
  MessageSquare,
  Layers,
  Info,
  CheckCheck,
  Trash2,
  ArrowLeft,
  ChevronRight,
  Inbox,
} from "lucide-react";

const CATEGORY_META = {
  pesanan: { label: "Pesanan", icon: Package },
  pembayaran: { label: "Pembayaran", icon: CreditCard },
  konsultasi: { label: "Konsultasi", icon: MessageSquare },
  stok: { label: "Informasi Stok", icon: Layers },
  sistem: { label: "Lainnya", icon: Info },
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

const formatNotifText = (text, role) => {
  let out = String(text || "")
    .replace(/Pembayaran Lunas\s*#(\d+)\s*Siap ACC/gi, "Pembayaran Lunas · Pesanan $1")
    .replace(/Pesanan Online Baru\s*#(\d+)/gi, "Pesanan Baru · Pesanan $1")
    .replace(/Pesanan\s*#(\d+)\s+telah lunas otomatis via Midtrans dan menunggu ACC Admin untuk masuk antrean pengantaran Shift\.?/gi, "Pembayaran Pesanan $1 telah lunas otomatis dan siap disiapkan.")
    .replace(/\(MIDTRANS\)/gi, "(Non-Tunai)")
    .replace(/pada kloter\s+([A-Z0-9-]+)/gi, "(kode $1)")
    .replace(/\bkloter\s+([A-Z0-9-]+)/gi, "stok $1")
    .replace(/\bStok obat\b/gi, "Stok")
    .replace(/\bobat\b/gi, (m, offset, str) => (/Stok .* pada/i.test(str) ? "produk" : m))
    .replace(/\bED:/gi, "Kedaluwarsa:")
    .replace(/\bUrutan\s*#(\d+)\b/gi, "Urutan $1")
    .replace(/\bPesanan\s*#(\d+)/gi, "Pesanan $1")
    .replace(/\s+#(\d+)\b/g, " Pesanan $1");

  if (role === "user") {
    out = out
      .replace(/,?\s*Urutan\s*Pesanan\s*\d+/gi, "")
      .replace(/,?\s*Urutan\s*\d+/gi, "")
      .replace(/\s*\(urutan rute\s*\d+\)/gi, "")
      .replace(/\s*·?\s*Pesanan\s+\d+\b/gi, "")
      .replace(/tinggal menunggu ACC dari Admin Apotek/gi, "segera dikonfirmasi oleh apotek")
      .replace(/menunggu persetujuan \(ACC\) Admin Apotek/gi, "menunggu konfirmasi dari apotek")
      .replace(/telah disetujui \(ACC\) Admin/gi, "telah dikonfirmasi apotek");
  }

  return out.replace(/\s+([.,!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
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
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'unread'
  const [notifPage, setNotifPage] = useState(1);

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

  const categories = useMemo(() => {
    if (role === "kurir") {
      return [
        { id: "all", label: "Semua Kategori" },
        { id: "pesanan", label: "Pesanan" },
        { id: "sistem", label: "Lainnya" },
      ];
    }
    const list = [
      { id: "all", label: "Semua Kategori" },
      { id: "pesanan", label: "Pesanan" },
      { id: "pembayaran", label: "Pembayaran" },
      { id: "konsultasi", label: "Konsultasi" },
    ];
    if (role === "admin") {
      list.push({ id: "stok", label: "Informasi Stok" });
    }
    list.push({ id: "sistem", label: "Lainnya" });
    return list;
  }, [role]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      const cat = classifyNotification(n);
      if (activeCategory !== "all" && cat !== activeCategory) return false;
      if (statusFilter === "unread" && n.is_read) return false;
      return true;
    });
  }, [notifications, activeCategory, statusFilter]);

  const paginatedNotifications = paginateList(filteredNotifications, notifPage, 10);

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

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    try {
      await api.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      emitRefresh();
    } catch {
      showToast("Gagal menghapus notifikasi.", "error");
    }
  };

  const handleDeleteAll = async () => {
    if (notifications.length === 0) return;
    const ok = await confirm({
      title: "Hapus Semua Notifikasi?",
      message: `Hapus semua ${notifications.length} notifikasi?`,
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
    role === "kurir"
      ? "Tugas pengantaran dan pembaruan status paket"
      : "Status pesanan, pembayaran, dan konsultasi Anda";

  return (
    <div className="notif-page-shell animate-fade-in">
      {(role !== "admin" || onBack) && (
        <div className="notif-page-header">
          {onBack && (
            <button
              type="button"
              className="btn-back-link is-icon-only"
              onClick={onBack}
              aria-label="Kembali"
              title="Kembali"
              style={{ marginBottom: "8px" }}
            >
              <ArrowLeft size={17} strokeWidth={1.8} />
            </button>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <h1 className="notif-page-title">Notifikasi</h1>
            {unreadCount > 0 && (
              <span className="notif-unread-pill">{unreadCount} baru</span>
            )}
          </div>
          <p className="notif-page-sub">{subtitleText}</p>
        </div>
      )}

      {/* Clean Single-Row Toolbar */}
      <div className="notif-toolbar">
        <div className="notif-segmented" role="tablist" aria-label="Filter status notifikasi">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "all"}
            className={`notif-seg-btn ${statusFilter === "all" ? "is-active" : ""}`}
            onClick={() => {
              setStatusFilter("all");
              setNotifPage(1);
            }}
          >
            Semua ({notifications.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "unread"}
            className={`notif-seg-btn ${statusFilter === "unread" ? "is-active" : ""}`}
            onClick={() => {
              setStatusFilter("unread");
              setNotifPage(1);
            }}
          >
            Belum Dibaca ({unreadCount})
          </button>
        </div>

        <div className="notif-toolbar-controls">
          <SelectDropdown
            className="form-select notif-cat-select"
            value={activeCategory}
            onChange={(e) => {
              setActiveCategory(e.target.value);
              setNotifPage(1);
            }}
            aria-label="Filter kategori notifikasi"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </SelectDropdown>

          <div className="notif-toolbar-actions">
            {unreadCount > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-secondary notif-action-btn"
                onClick={handleMarkAllRead}
                title="Tandai semua sudah dibaca"
              >
                <CheckCheck size={14} />
                <span className="notif-action-label-desktop">Tandai Dibaca</span>
                <span className="notif-action-label-mobile">Dibaca</span>
              </button>
            )}

            {notifications.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-secondary notif-action-btn notif-clear-btn"
                onClick={handleDeleteAll}
                title="Bersihkan semua notifikasi"
                aria-label="Bersihkan semua notifikasi"
                style={{ color: "#64748b" }}
              >
                <Trash2 size={14} />
                <span className="notif-action-label-desktop">Bersihkan</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Monochrome Notification Feed */}
      {loading ? (
        <div className="notif-empty-state">
          <p>Memuat notifikasi...</p>
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="notif-empty-state">
          <Inbox size={34} strokeWidth={1.5} color="#94a3b8" />
          <h3>Belum ada notifikasi</h3>
          <p>
            {activeCategory !== "all" || statusFilter !== "all"
              ? "Tidak ada notifikasi yang cocok dengan filter ini."
              : "Pemberitahuan terbaru akan muncul di sini."}
          </p>
        </div>
      ) : (
        <>
          <div className="notif-feed-box">
            {paginatedNotifications.items.map((n) => {
              const catKey = classifyNotification(n);
              const meta = CATEGORY_META[catKey] || CATEGORY_META.sistem;
              const CatIcon = meta.icon;
              const timeLabel = n.createdAt
                ? new Date(n.createdAt).toLocaleString("id-ID", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "";

              return (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  className={`notif-row ${!n.is_read ? "is-unread" : ""}`}
                  onClick={() => handleMarkReadAndOpen(n)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleMarkReadAndOpen(n);
                    }
                  }}
                >
                  <div className={`notif-card-icon ${!n.is_read ? "is-unread" : ""}`}>
                    <CatIcon size={17} strokeWidth={1.75} />
                  </div>

                  <div className="notif-row-body">
                    <div className="notif-card-meta-row">
                      <span className="notif-meta-text">
                        {meta.label}
                        {timeLabel ? ` · ${timeLabel}` : ""}
                      </span>
                      {!n.is_read && (
                        <span className="notif-new-dot" aria-label="Belum dibaca" />
                      )}
                    </div>

                    <div className="notif-card-title">
                      {formatNotifText(n.title, role)}
                    </div>
                    <p className="notif-card-message">
                      {formatNotifText(n.message, role)}
                    </p>
                  </div>

                  <div className="notif-row-right">
                    <button
                      type="button"
                      className="notif-row-del-btn"
                      onClick={(e) => handleDelete(e, n.id)}
                      title="Hapus notifikasi"
                      aria-label="Hapus notifikasi"
                    >
                      <Trash2 size={14} />
                    </button>
                    <ChevronRight size={15} className="notif-row-arrow" />
                  </div>
                </div>
              );
            })}
          </div>

          {paginatedNotifications.totalItems > 10 && (
            <div style={{ marginTop: "12px", borderRadius: "12px", overflow: "hidden", border: "1px solid rgba(15, 23, 42, 0.08)" }}>
              <Pagination
                page={paginatedNotifications.page}
                totalItems={paginatedNotifications.totalItems}
                pageSize={10}
                onPageChange={setNotifPage}
                itemLabel="notifikasi"
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};
