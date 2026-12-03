import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { AdminDateFilterBar } from "../components/AdminDateFilterBar";
import {
  matchesDateFilter,
  formatDateFilterLabel,
  getLastNDaysKeys,
  getRelativeDateKey,
  toLocalDateKey,
} from "../utils/dateFilter";
import {
  Clock,
  Plus,
  ArrowRight,
  MessageSquare,
  Package,
  Banknote,
  Truck,
  RefreshCw,
} from "lucide-react";

const ORDER_STATUS_META = {
  pending_payment: { label: "Menunggu Bayar", cls: "badge-admin" },
  pending: { label: "COD • Siap ACC", cls: "badge-admin" },
  paid: { label: "Lunas • Siap ACC", cls: "badge-user" },
  processing: { label: "Disiapkan Admin", cls: "badge-admin" },
  ready_to_ship: { label: "Siap Diantar", cls: "badge-user" },
  shipping: { label: "Sedang Diantar", cls: "badge-kurir" },
  completed: { label: "Selesai", cls: "badge-user" },
  expired: { label: "Kedaluwarsa", cls: "badge-danger" },
  cancelled: { label: "Dibatalkan", cls: "badge-danger" },
  rejected: { label: "Ditolak", cls: "badge-danger" },
};

const formatCompactRupiah = (amount) => {
  const num = Number(amount || 0);
  if (num >= 1000000) return `${(num / 1000000).toFixed(1).replace(".0", "")}jt`;
  if (num >= 1000) return `${Math.round(num / 1000)}rb`;
  return String(num);
};

export const DashboardAdmin = ({ onNavigate }) => {
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [chatRooms, setChatRooms] = useState([]);
  const [loading, setLoading] = useState(true);

  // Daily filter state: 'today' | 'yesterday' | 'last7' | 'all' | 'date'
  const [datePreset, setDatePreset] = useState("today");
  const [customDate, setCustomDate] = useState("");

  const fetchData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [medRes, catRes, ordRes, chatRes] = await Promise.allSettled([
        api.getMedicines(),
        api.getCategories(),
        api.getAllOrders(),
        api.getAdminChatRooms(),
      ]);

      if (medRes.status === "fulfilled" && medRes.value?.data) {
        setMedicines(medRes.value.data);
      }
      if (catRes.status === "fulfilled" && catRes.value?.data) {
        setCategories(catRes.value.data);
      }
      if (ordRes.status === "fulfilled" && ordRes.value?.data) {
        setOrders(ordRes.value.data);
      }
      if (chatRes.status === "fulfilled" && chatRes.value?.data) {
        setChatRooms(chatRes.value.data);
      }
    } catch (err) {
      console.error("Gagal memuat ringkasan operasional:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => fetchData(true), 60000);
    return () => clearInterval(interval);
  }, []);

  const periodLabel = formatDateFilterLabel(datePreset, customDate);
  const filteredOrders = orders.filter((o) =>
    matchesDateFilter(o.createdAt, datePreset, customDate)
  );

  const periodPaidOrders = filteredOrders.filter(
    (o) =>
      o.payment_status === "paid" &&
      !["cancelled", "rejected", "expired"].includes(o.order_status)
  );
  const periodRevenue = periodPaidOrders.reduce(
    (sum, o) => sum + Number(o.total_payment || 0),
    0
  );

  const needActionOrders = filteredOrders.filter((o) =>
    ["pending", "pending_payment", "paid", "processing"].includes(o.order_status)
  );
  const readyAndShippingOrders = filteredOrders.filter((o) =>
    ["ready_to_ship", "shipping"].includes(o.order_status)
  );

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const totalStockOnline = medicines.reduce((sum, med) => {
    const medStock = (med.batches || []).reduce((bSum, b) => {
      const exp = new Date(b.expiry_date);
      const valid = !Number.isNaN(exp.getTime()) && exp >= startOfToday;
      return valid ? bSum + (b.stock || 0) : bSum;
    }, 0);
    return sum + medStock;
  }, 0);

  const unreadChats = chatRooms.reduce((sum, r) => sum + (r.unread_count || 0), 0);

  // 7-day revenue trend data (clickable bars to filter by specific day)
  const todayKey = getRelativeDateKey(0);
  const last7Days = getLastNDaysKeys(7).map((day) => {
    const dayOrders = orders.filter((o) => toLocalDateKey(o.createdAt) === day.key);
    const dayPaid = dayOrders.filter(
      (o) =>
        o.payment_status === "paid" &&
        !["cancelled", "rejected", "expired"].includes(o.order_status)
    );
    const revenue = dayPaid.reduce((sum, o) => sum + Number(o.total_payment || 0), 0);
    return {
      ...day,
      revenue,
      orderCount: dayOrders.length,
      paidCount: dayPaid.length,
    };
  });
  const maxDayRevenue = Math.max(...last7Days.map((d) => d.revenue), 1);
  const weekRevenueTotal = last7Days.reduce((sum, d) => sum + d.revenue, 0);

  // Nearest 5 expiring active batches (FEFO watchlist)
  const allBatches = [];
  medicines.forEach((med) => {
    (med.batches || []).forEach((b) => {
      if ((b.stock || 0) > 0) {
        allBatches.push({
          ...b,
          medicineName: med.name,
          SKU: med.SKU_code,
        });
      }
    });
  });
  allBatches.sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date));
  const topFefoBatches = allBatches.slice(0, 5);
  const recentOrders = filteredOrders.slice(0, 6);

  const getDaysRemaining = (dateStr) => {
    const diff = Math.ceil((new Date(dateStr).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diff <= 0) return { text: "Kedaluwarsa", cls: "expiry-urgent" };
    if (diff <= 30) return { text: `${diff} hari`, cls: "expiry-urgent" };
    if (diff <= 90) return { text: `${diff} hari`, cls: "expiry-warning" };
    return { text: `${diff} hari`, cls: "expiry-safe" };
  };

  const handleSelectDayBar = (dayKey) => {
    if (datePreset === "date" && customDate === dayKey) {
      setDatePreset("all");
      setCustomDate("");
      return;
    }
    setDatePreset("date");
    setCustomDate(dayKey);
  };

  return (
    <div className="animate-fade-in">
      {/* Compact Action & Daily Filter Bar */}
      <div className="admin-page-bar">
        <div className="admin-page-bar-left">
          <AdminDateFilterBar
            preset={datePreset}
            customDate={customDate}
            onPresetChange={(p) => {
              setDatePreset(p);
              if (p !== "date") setCustomDate("");
            }}
            onDateChange={(val) => {
              setDatePreset("date");
              setCustomDate(val);
            }}
          />
        </div>

        <div className="admin-page-bar-right">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fetchData()}
            disabled={loading}
          >
            <RefreshCw size={14} strokeWidth={1.6} /> Segarkan
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigate("orders")}
          >
            <Package size={14} strokeWidth={1.6} /> Kelola Pesanan
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate("medicines")}
          >
            <Plus size={14} strokeWidth={1.6} /> Tambah Obat
          </button>
        </div>
      </div>

      {/* 4 Focused KPI Cards (Synced to Daily Filter) */}
      <div className="admin-kpi-grid">
        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate("orders")}
        >
          <div className="admin-kpi-label">
            <span>Omzet Lunas</span>
            <Banknote size={15} strokeWidth={1.6} />
          </div>
          <div className="admin-kpi-value is-accent">
            Rp {periodRevenue.toLocaleString("id-ID")}
          </div>
          <div className="admin-kpi-meta">
            {periodPaidOrders.length} transaksi lunas • {periodLabel}
          </div>
        </button>

        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate("orders")}
        >
          <div className="admin-kpi-label">
            <span>Perlu Tindakan Admin</span>
            <Clock size={15} strokeWidth={1.6} />
          </div>
          <div className={`admin-kpi-value ${needActionOrders.length > 0 ? "is-warning" : ""}`}>
            {needActionOrders.length}
          </div>
          <div className="admin-kpi-meta">
            Menunggu ACC atau sedang disiapkan • {periodLabel}
          </div>
        </button>

        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate("orders")}
        >
          <div className="admin-kpi-label">
            <span>Siap &amp; Sedang Diantar</span>
            <Truck size={15} strokeWidth={1.6} />
          </div>
          <div className="admin-kpi-value">{readyAndShippingOrders.length}</div>
          <div className="admin-kpi-meta">
            Dari {filteredOrders.length} total pesanan • {periodLabel}
          </div>
        </button>

        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate(unreadChats > 0 ? "chats" : "medicines")}
        >
          <div className="admin-kpi-label">
            <span>Stok Aktif &amp; Chat</span>
            <MessageSquare size={15} strokeWidth={1.6} />
          </div>
          <div className="admin-kpi-value">{totalStockOnline.toLocaleString("id-ID")}</div>
          <div className="admin-kpi-meta">
            {medicines.length} obat ({categories.length} kategori) •{" "}
            {unreadChats > 0 ? `${unreadChats} chat belum dibalas` : "chat terbalas"}
          </div>
        </button>
      </div>

      {/* Visual Moment: 7-Day Daily Revenue & Order Bar Chart */}
      <section className="admin-chart-card" aria-label="Tren penjualan 7 hari terakhir">
        <div className="admin-chart-header">
          <div>
            <h2 className="admin-chart-title">Penjualan 7 hari terakhir</h2>
            <p className="admin-chart-sub">
              Klik salah satu batang tanggal untuk menyaring ringkasan dan tabel ke hari tersebut
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>Total 7 hari</div>
            <div style={{ fontWeight: 600, fontSize: "1rem", color: "#0f766e", fontVariantNumeric: "tabular-nums" }}>
              Rp {weekRevenueTotal.toLocaleString("id-ID")}
            </div>
          </div>
        </div>

        <div className="admin-chart-bars">
          {last7Days.map((day) => {
            const pct = day.revenue > 0 ? Math.max(10, Math.round((day.revenue / maxDayRevenue) * 100)) : 4;
            const isSelected =
              (datePreset === "date" && customDate === day.key) ||
              (datePreset === "today" && day.key === todayKey) ||
              (datePreset === "yesterday" && day.key === getRelativeDateKey(-1));
            const isToday = day.key === todayKey;

            return (
              <button
                key={day.key}
                type="button"
                className={`admin-chart-col ${isToday ? "is-today" : ""} ${isSelected ? "is-selected" : ""}`}
                onClick={() => handleSelectDayBar(day.key)}
                title={`${day.shortLabel}: Rp ${day.revenue.toLocaleString("id-ID")} (${day.orderCount} pesanan)`}
              >
                <span className="admin-chart-amount">
                  {day.revenue > 0 ? formatCompactRupiah(day.revenue) : "0"}
                </span>
                <div className="admin-chart-track">
                  <div className="admin-chart-bar" style={{ height: `${pct}%` }} />
                </div>
                <span className="admin-chart-day">{isToday ? "Hari ini" : day.shortLabel}</span>
                <span className="admin-chart-orders">{day.orderCount} nota</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Operational Split Panels */}
      <div className="admin-split-grid">
        {/* Panel 1: Filtered Orders */}
        <section className="admin-panel">
          <div className="admin-panel-head">
            <div>
              <h2 className="admin-panel-title">Pesanan ({periodLabel})</h2>
              <p className="admin-panel-sub">
                Menampilkan {recentOrders.length} dari {filteredOrders.length} transaksi pada periode ini
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onNavigate("orders")}
            >
              Lihat semua <ArrowRight size={13} />
            </button>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nota &amp; Waktu</th>
                  <th>Pelanggan</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: "28px", color: "#6b7280" }}>
                      Memuat transaksi...
                    </td>
                  </tr>
                ) : recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: "28px", color: "#6b7280" }}>
                      Tidak ada transaksi pada {periodLabel.toLowerCase()}.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((ord) => {
                    const meta = ORDER_STATUS_META[ord.order_status] || {
                      label: ord.order_status,
                      cls: "badge-kurir",
                    };
                    return (
                      <tr
                        key={ord.id}
                        style={{ cursor: "pointer" }}
                        onClick={() => onNavigate("orders")}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>#{ord.id}</div>
                          <div style={{ fontSize: "0.73rem", color: "#6b7280" }}>
                            {ord.createdAt
                              ? new Date(ord.createdAt).toLocaleString("id-ID", {
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "-"}
                          </div>
                        </td>
                        <td>{ord.recipient_name || ord.customer?.name || "Pelanggan"}</td>
                        <td>
                          <span className={`badge ${meta.cls}`}>{meta.label}</span>
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 600 }}>
                          Rp {(ord.total_payment || 0).toLocaleString("id-ID")}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Panel 2: FEFO Batch Expiry Watchlist */}
        <section className="admin-panel">
          <div className="admin-panel-head">
            <div>
              <h2 className="admin-panel-title">Prioritas Kloter FEFO</h2>
              <p className="admin-panel-sub">5 batch aktif dengan masa kedaluwarsa terdekat</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onNavigate("medicines")}
            >
              Audit batch <ArrowRight size={13} />
            </button>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nama Obat</th>
                  <th>Batch</th>
                  <th>Stok</th>
                  <th style={{ textAlign: "right" }}>Sisa Umur</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: "28px", color: "#6b7280" }}>
                      Memuat data batch...
                    </td>
                  </tr>
                ) : topFefoBatches.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: "center", padding: "28px", color: "#6b7280" }}>
                      Belum ada kloter stok aktif.
                    </td>
                  </tr>
                ) : (
                  topFefoBatches.map((b) => {
                    const rem = getDaysRemaining(b.expiry_date);
                    return (
                      <tr
                        key={b.id}
                        style={{ cursor: "pointer" }}
                        onClick={() => onNavigate("medicines")}
                      >
                        <td style={{ fontWeight: 500 }}>{b.medicineName}</td>
                        <td>
                          <code>{b.batch_number}</code>
                        </td>
                        <td>{b.stock} unit</td>
                        <td style={{ textAlign: "right" }}>
                          <span className={`expiry-tag ${rem.cls}`}>{rem.text}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
