import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { printOrderReceipt } from "../utils/printReceipt";
import { AdminDateFilterBar } from "../components/AdminDateFilterBar";
import { matchesDateFilter, formatDateFilterLabel } from "../utils/dateFilter";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Truck,
  Package,
  Eye,
  X,
  RefreshCw,
  CreditCard,
  MapPin,
  Phone,
  User,
  Receipt,
  AlertTriangle,
  Printer,
  Download,
} from "lucide-react";

// Helper untuk membaca metode pembayaran asli dari Payment.raw_response / transaction_reference
const extractPaymentMethodLabel = (order) => {
  const payment = (order?.Payments && order.Payments[0]) || null;
  if (!payment) return "Midtrans Non-Tunai";

  if (payment.raw_response) {
    try {
      const parsed = JSON.parse(payment.raw_response);
      if (parsed.method === "COD") {
        return "COD (Bayar di Tempat)";
      }
      if (parsed.method) {
        return ["QRIS", "MIDTRANS"].includes(parsed.method) ? "Midtrans Non-Tunai" : parsed.method;
      }
    } catch {
      // ignore JSON parse error
    }
  }

  if (payment.transaction_reference?.startsWith("COD-")) return "COD (Bayar di Tempat)";
  return "Midtrans Non-Tunai";
};

const isCodOrder = (order) => extractPaymentMethodLabel(order).startsWith("COD");

export const AdminOrders = () => {
  const { confirm, showToast } = useDialog();
  const [orders, setOrders] = useState([]);
  const [courierStandby, setCourierStandby] = useState(true);
  const [courierSummary, setCourierSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);
  const [datePreset, setDatePreset] = useState("today");
  const [customDate, setCustomDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [notification, setNotification] = useState({ type: "", message: "" });

  const notify = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: "", message: "" }), 4000);
  };

  const loadOrders = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await api.getAllOrders();
      if (res?.data && Array.isArray(res.data)) {
        setOrders(res.data);
        setCourierStandby(res.courier_standby !== false);
        setCourierSummary(res.courier_summary || null);
      } else {
        setOrders([]);
      }
    } catch (err) {
      if (!silent) notify("error", err.message || "Gagal memuat daftar pesanan");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    const interval = setInterval(() => loadOrders(true), 15000);
    return () => clearInterval(interval);
  }, []);

  const handleUpdateStatus = async (orderId, newStatus, paymentStatus) => {
    const confirmMeta = {
      processing: {
        title: `Setujui (ACC) & Siapkan Pesanan #${orderId}?`,
        message: "Pesanan masuk tahap Sedang Disiapkan Admin. Kurir baru bisa mengambil paket setelah Anda menekan tombol 'Siap Diantar'.",
        confirmText: "Ya, ACC & Siapkan",
        variant: "primary",
      },
      ready_to_ship: {
        title: `Tandai Pesanan #${orderId} Siap Diantar?`,
        message: "Pastikan obat sudah dikemas dengan benar. Notifikasi akan dikirim ke kurir dan paket siap diambil.",
        confirmText: "Ya, Siap Diantar",
        variant: "primary",
      },
      completed: {
        title: `Selesaikan Pesanan #${orderId}?`,
        message: "Tandai pesanan ini sebagai Selesai & Lunas.",
        confirmText: "Ya, Tandai Selesai",
        variant: "primary",
      },
      cancelled: {
        title: `Batalkan Pesanan #${orderId}?`,
        message: "Stok kloter obat yang terpakai akan dikembalikan secara otomatis.",
        confirmText: "Ya, Batalkan",
        variant: "danger",
      },
    };

    if (confirmMeta[newStatus]) {
      const ok = await confirm(confirmMeta[newStatus]);
      if (!ok) return;
    }

    try {
      setActionId(orderId);
      await api.updateOrderStatus(orderId, newStatus, paymentStatus);

      const successLabels = {
        processing: `Pesanan #${orderId} di-ACC. Siapkan obat lalu tekan "Siap Diantar" agar kurir dapat mengambil paket.`,
        ready_to_ship: `Pesanan #${orderId} ditandai Siap Diantar — Kurir kini dapat mengambil paket.`,
        completed: `Pesanan #${orderId} telah ditandai selesai.`,
        cancelled: `Pesanan #${orderId} dibatalkan dan stok FEFO telah dikembalikan.`,
      };
      notify("success", successLabels[newStatus] || `Status pesanan #${orderId} diperbarui.`);

      await loadOrders();

      if (selectedOrder && selectedOrder.id === orderId) {
        const detail = await api.getOrderById(orderId);
        if (detail?.data) setSelectedOrder(detail.data);
      }
    } catch (err) {
      notify("error", err.message || "Gagal memperbarui status pesanan");
    } finally {
      setActionId(null);
    }
  };

  const handleConfirmFailedReturn = async (orderId) => {
    const ok = await confirm({
      title: `Konfirmasi Pengembalian Paket #${orderId}?`,
      message: `Pastikan fisik paket gagal antar Pesanan #${orderId} & setoran COD telah kembali utuh ke apotek sebelum memulihkan stok FEFO.`,
      confirmText: "Ya, Konfirmasi Kembali",
      variant: "warning",
    });
    if (!ok) return;
    try {
      setActionId(orderId);
      const res = await api.confirmFailedPackageReturn(orderId);
      notify("success", res?.message || `Paket gagal #${orderId} dikonfirmasi kembali & stok dipulihkan.`);
      await loadOrders();
      if (selectedOrder && selectedOrder.id === orderId) {
        const detail = await api.getOrderById(orderId);
        if (detail?.data) setSelectedOrder(detail.data);
      }
    } catch (err) {
      notify("error", err.message || "Gagal mengonfirmasi pengembalian paket.");
    } finally {
      setActionId(null);
    }
  };

  const renderStatusBadge = (status, ord = null) => {
    switch (status) {
      case "pending_payment":
        return (
          <span className="badge badge-admin">
            <Clock size={12} /> Menunggu Bayar (Midtrans)
          </span>
        );
      case "pending":
        return (
          <span className="badge badge-admin">
            <Clock size={12} /> COD (Siap ACC)
          </span>
        );
      case "paid":
        return (
          <span className="badge badge-user">
            <CheckCircle2 size={12} /> Lunas Midtrans (Siap ACC)
          </span>
        );
      case "processing":
        return (
          <span
            className="badge"
            style={{ background: "#fef3c7", color: "#b45309", border: "1px solid #fcd34d" }}
          >
            <Package size={12} /> Sedang Disiapkan Admin
          </span>
        );
      case "ready_to_ship": {
        const batchStatus = ord?.Shipping?.deliveryBatch?.status || ord?.Shipping?.DeliveryBatch?.status;
        if (batchStatus === "waiting_courier" || !courierStandby) {
          return (
            <span
              className="badge"
              style={{ background: "#fff7ed", color: "#c2410c", border: "1px solid #fed7aa" }}
            >
              <Clock size={12} /> Siap Diantar (Menunggu Kurir)
            </span>
          );
        }
        return (
          <span className="badge badge-user">
            <Package size={12} /> Siap Diantar Kurir
          </span>
        );
      }
      case "shipping":
        return (
          <span className="badge badge-kurir" style={{ background: "#dbeafe", color: "#1d4ed8", borderColor: "#93c5fd" }}>
            <Truck size={12} /> Sedang Diantar
          </span>
        );
      case "completed":
        return (
          <span className="badge badge-user">
            <CheckCircle2 size={12} /> Selesai
          </span>
        );
      case "expired":
        return (
          <span className="badge badge-danger">
            <Clock size={12} /> Kedaluwarsa (&gt;30m)
          </span>
        );
      case "cancelled":
      case "rejected":
        return (
          <span className="badge badge-danger">
            <XCircle size={12} /> Dibatalkan
          </span>
        );
      default:
        return <span className="badge">{status}</span>;
    }
  };

  // Daily-filtered orders (KPIs and status tab counts sync to selected day/period)
  const periodLabel = formatDateFilterLabel(datePreset, customDate);
  const ordersByDate = orders.filter((ord) =>
    matchesDateFilter(ord.createdAt, datePreset, customDate)
  );

  const filteredOrders = ordersByDate.filter((ord) => {
    if (statusFilter !== "all") {
      if (statusFilter === "pending" && !["pending", "pending_payment", "paid"].includes(ord.order_status)) {
        return false;
      }
      if (statusFilter === "processing" && !["processing", "ready_to_ship"].includes(ord.order_status)) {
        return false;
      }
      if (statusFilter === "shipping" && ord.order_status !== "shipping") {
        return false;
      }
      if (statusFilter === "completed" && ord.order_status !== "completed") {
        return false;
      }
      if (statusFilter === "cancelled" && !["cancelled", "rejected", "expired"].includes(ord.order_status)) {
        return false;
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const customerName = (ord.recipient_name || ord.customer?.name || ord.User?.name || "").toLowerCase();
      const addr = (ord.shipping_address || ord.Shipping?.shipping_address || "").toLowerCase();
      const idMatch = String(ord.id).includes(q);
      return idMatch || customerName.includes(q) || addr.includes(q);
    }

    return true;
  });

  // KPI Metrics (synced to selected daily filter)
  const waitingAccCount = ordersByDate.filter((o) => ["pending", "pending_payment", "paid"].includes(o.order_status)).length;
  const prepOrReadyCount = ordersByDate.filter((o) => ["processing", "ready_to_ship"].includes(o.order_status)).length;
  const shippingCount = ordersByDate.filter((o) => o.order_status === "shipping").length;
  const activeDeliveryCount = prepOrReadyCount + shippingCount;
  const completedOrders = ordersByDate.filter((o) => o.order_status === "completed");
  const cancelledCount = ordersByDate.filter((o) => ["cancelled", "rejected", "expired"].includes(o.order_status)).length;
  const totalRevenue = ordersByDate
    .filter((o) => o.payment_status === "paid" && !["cancelled", "rejected", "expired"].includes(o.order_status))
    .reduce((sum, o) => sum + Number(o.total_payment || 0), 0);

  const handleExportOrdersCsv = () => {
    if (filteredOrders.length === 0) {
      showToast("Tidak ada data transaksi pada filter ini untuk diekspor.", "warning");
      return;
    }
    const headers = ["No Nota", "Waktu", "Kanal", "Pelanggan", "Metode Pembayaran", "Status Bayar", "Status Pesanan", "Total (Rp)"];
    const rows = filteredOrders.map((o) => [
      `#${o.id}`,
      o.createdAt ? new Date(o.createdAt).toLocaleString("id-ID") : "-",
      "Online",
      (o.recipient_name || o.customer?.name || o.User?.name || "-").replace(/"/g, '""'),
      extractPaymentMethodLabel(o),
      o.payment_status,
      o.order_status,
      o.total_payment || 0,
    ]);
    const csvContent =
      "\uFEFF" +
      [headers, ...rows]
        .map((r) => r.map((v) => `"${v}"`).join(","))
        .join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const dateSuffix = datePreset === "date" && customDate ? customDate : datePreset;
    link.download = `laporan-transaksi-${dateSuffix}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-fade-in">
      {/* Compact Daily Filter & Action Bar */}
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
          <button className="btn btn-secondary btn-sm" onClick={handleExportOrdersCsv} disabled={filteredOrders.length === 0}>
            <Download size={14} strokeWidth={1.6} /> Export CSV ({filteredOrders.length})
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => loadOrders()} disabled={loading}>
            <RefreshCw size={14} strokeWidth={1.6} /> Segarkan
          </button>
        </div>
      </div>

      {notification.message && (
        <div
          className={`alert alert-${notification.type === "error" ? "error" : "success"} animate-fade-in`}
          style={{ marginBottom: "16px" }}
        >
          {notification.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* 4 Focused KPI Cards (Synced to Daily Filter) */}
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">
            <span>Menunggu ACC</span>
            <Clock size={15} strokeWidth={1.6} />
          </div>
          <div className={`admin-kpi-value ${waitingAccCount > 0 ? "is-warning" : ""}`}>
            {waitingAccCount}
          </div>
          <div className="admin-kpi-meta">Pesanan baru / lunas • {periodLabel}</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-label">
            <span>Disiapkan &amp; Diantar</span>
            <Truck size={15} strokeWidth={1.6} />
          </div>
          <div className="admin-kpi-value">{activeDeliveryCount}</div>
          <div className="admin-kpi-meta">{prepOrReadyCount} di apotek • {shippingCount} di jalan</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-label">
            <span>Pesanan Selesai</span>
            <CheckCircle2 size={15} strokeWidth={1.6} />
          </div>
          <div className="admin-kpi-value">{completedOrders.length}</div>
          <div className="admin-kpi-meta">Dari {ordersByDate.length} pesanan • {periodLabel}</div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-label">
            <span>Omzet Lunas</span>
            <Receipt size={15} strokeWidth={1.6} />
          </div>
          <div className="admin-kpi-value is-accent">
            Rp {totalRevenue.toLocaleString("id-ID")}
          </div>
          <div className="admin-kpi-meta">Pembayaran lunas • {periodLabel}</div>
        </div>
      </div>

      {/* Banner Status Kesiapan Kurir (Real-Time ACC Guard) */}
      {courierSummary && (
        <div
          className={`alert ${
            courierSummary.has_available
              ? "alert-success"
              : courierSummary.on_delivery > 0
              ? "alert-warning"
              : "alert-danger"
          }`}
          style={{
            marginBottom: "16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Truck size={18} />
            <div style={{ fontSize: "0.86rem", lineHeight: 1.45 }}>
              {courierSummary.has_available ? (
                <span>
                  <strong>{courierSummary.available} Kurir Standby di Apotek</strong>
                  {courierSummary.on_delivery > 0 ? ` (${courierSummary.on_delivery} sedang di jalan)` : ""} — Admin dapat melakukan <strong>ACC &amp; Siapkan</strong> lalu klik <strong>Siap Diantar</strong> saat obat selesai dikemas.
                </span>
              ) : courierSummary.on_delivery > 0 ? (
                <span>
                  <strong>Kurir Sedang Dalam Perjalanan ({courierSummary.on_delivery} kurir di jalan).</strong>{" "}
                  Tombol <strong>ACC</strong> ditahan sementara hingga kurir kembali ke apotek dan mengaktifkan <strong>Standby di Apotek</strong>.
                </span>
              ) : (
                <span>
                  <strong>Belum Ada Kurir di Apotek ({courierSummary.offline} kurir Offline / Istirahat).</strong>{" "}
                  Tombol <strong>ACC</strong> ditahan sementara hingga ada kurir yang mengaktifkan <strong>Standby di Apotek</strong>.
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => loadOrders()}
            style={{ whiteSpace: "nowrap" }}
          >
            <RefreshCw size={13} /> Cek Status Kurir
          </button>
        </div>
      )}

      {/* Status Filter & Search Toolbar */}
      <div className="admin-toolbar">
        <div className="admin-filter-pills">
          {[
            { key: "all", label: "Semua", count: ordersByDate.length },
            { key: "pending", label: "Menunggu ACC", count: waitingAccCount },
            { key: "processing", label: "Disiapkan / Siap Kirim", count: prepOrReadyCount },
            { key: "shipping", label: "Sedang Diantar", count: shippingCount },
            { key: "completed", label: "Selesai", count: completedOrders.length },
            { key: "cancelled", label: "Batal / Kedaluwarsa", count: cancelledCount },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`admin-filter-pill ${statusFilter === tab.key ? "is-active" : ""}`}
              onClick={() => setStatusFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="admin-filter-pill-count">{tab.count}</span>
            </button>
          ))}
        </div>

        <div style={{ minWidth: "240px", flex: "0 1 300px" }}>
          <input
            type="text"
            className="form-input"
            placeholder="Cari no. nota, nama, atau alamat"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nota & Waktu</th>
              <th>Pelanggan / Penerima</th>
              <th>Rincian Obat</th>
              <th>Pembayaran</th>
              <th>Status & Kurir</th>
              <th>Total</th>
              <th style={{ textAlign: "right" }}>Tindakan Admin</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: "40px", color: "var(--color-text-muted)" }}>
                  Memuat daftar pesanan masuk...
                </td>
              </tr>
            ) : filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: "40px", color: "var(--color-text-muted)" }}>
                  Tidak ada pesanan pada filter ini.
                </td>
              </tr>
            ) : (
              filteredOrders.map((ord) => {
                const items = ord.items || ord.OrderItems || [];
                const buyerName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
                const buyerPhone = ord.recipient_phone || ord.customer?.phone || ord.User?.phone || "-";
                const payMethod = extractPaymentMethodLabel(ord);
                const waitingMidtransPay = !isCodOrder(ord) && ord.payment_status !== "paid";
                const courierName = ord.Shipping?.admin?.name || null;
                const batchInfo = ord.Shipping?.deliveryBatch || ord.Shipping?.DeliveryBatch || null;
                const isBusy = actionId === ord.id;

                return (
                  <tr key={ord.id}>
                    <td>
                      <div style={{ fontWeight: 800, color: "var(--color-text-main)" }}>
                        #{ord.id}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
                        {new Date(ord.createdAt).toLocaleString("id-ID", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </td>

                    <td>
                      <strong>{buyerName}</strong>
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                        {buyerPhone}
                      </div>
                    </td>

                    <td>
                      {items.length === 0 ? (
                        <span style={{ color: "var(--color-text-muted)" }}>-</span>
                      ) : (
                        <div style={{ fontSize: "0.82rem" }}>
                          <div>
                            <strong>{items[0].quantity}x</strong>{" "}
                            {items[0].medicine_name || items[0].Medicine?.name || "Obat"}
                          </div>
                          {items.length > 1 && (
                            <span style={{ fontSize: "0.73rem", color: "var(--color-primary)", fontWeight: 600 }}>
                              +{items.length - 1} produk lainnya
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td>
                      <div style={{ fontWeight: 500, fontSize: "0.82rem" }}>{payMethod}</div>
                      {ord.order_status === "expired" ? (
                        <span style={{ fontSize: "0.72rem", fontWeight: 500, color: "#b91c1c" }}>
                          Batas bayar habis
                        </span>
                      ) : ["cancelled", "rejected"].includes(ord.order_status) ? (
                        <span style={{ fontSize: "0.72rem", fontWeight: 500, color: "#6b7280" }}>
                          Dibatalkan
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            color: ord.payment_status === "paid" ? "#0f766e" : "#b45309",
                          }}
                        >
                          <span className={`status-dot ${ord.payment_status === "paid" ? "status-dot-active" : "status-dot-warning"}`} />
                          {ord.payment_status === "paid" ? "Lunas" : "Belum lunas"}
                        </span>
                      )}
                    </td>

                    <td>
                      <div>{renderStatusBadge(ord.order_status, ord)}</div>
                      {batchInfo && (
                        <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)", marginTop: "3px" }}>
                          Shift {batchInfo.batch_number} • Kloter #{batchInfo.wave_number}
                          {ord.Shipping?.route_order ? ` • Rute #${ord.Shipping.route_order}` : ""}
                        </div>
                      )}
                      {courierName && (
                        <div style={{ fontSize: "0.73rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
                          Kurir: <strong>{courierName}</strong>
                        </div>
                      )}
                    </td>

                    <td>
                      <strong style={{ color: "var(--color-primary)" }}>
                        Rp {(ord.total_payment || 0).toLocaleString("id-ID")}
                      </strong>
                    </td>

                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                        {["pending", "pending_payment", "paid"].includes(ord.order_status) && (
                          <>
                            <button
                              className="btn btn-sm btn-primary"
                              disabled={isBusy || waitingMidtransPay || !courierStandby}
                              onClick={() => handleUpdateStatus(ord.id, "processing")}
                              title={
                                waitingMidtransPay
                                  ? "Pembayaran Midtrans akan terverifikasi otomatis menjadi LUNAS setelah pelanggan membayar"
                                  : !courierStandby
                                  ? courierSummary?.on_delivery > 0
                                    ? "Menunggu kurir kembali dari pengantaran & mengaktifkan 'Standby di Apotek'"
                                    : "Belum ada kurir berstatus 'Standby di Apotek'"
                                  : "Setujui pesanan & mulai siapkan obat"
                              }
                            >
                              {waitingMidtransPay ? (
                                <>
                                  <Clock size={14} /> Menunggu Bayar
                                </>
                              ) : !courierStandby ? (
                                <>
                                  <Clock size={14} /> Tunggu Kurir
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 size={14} /> ACC &amp; Siapkan
                                </>
                              )}
                            </button>
                            <button
                              className="btn btn-sm btn-secondary"
                              disabled={isBusy}
                              onClick={() => handleUpdateStatus(ord.id, "cancelled")}
                              title="Tolak / Batalkan Pesanan"
                              style={{ color: "var(--color-danger)" }}
                            >
                              <XCircle size={14} />
                            </button>
                          </>
                        )}

                        {ord.order_status === "processing" && (
                          <button
                            className="btn btn-sm btn-primary"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(ord.id, "ready_to_ship")}
                            title="Tandai obat selesai dikemas dan siap diambil kurir"
                          >
                            <Package size={14} /> Siap Diantar
                          </button>
                        )}

                        {["processing", "ready_to_ship", "shipping"].includes(ord.order_status) && (
                          <button
                            className="btn btn-sm btn-outline-primary"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(ord.id, "completed", "paid")}
                            title="Selesaikan pesanan secara manual"
                          >
                            <CheckCircle2 size={14} /> Selesai
                          </button>
                        )}

                        {ord.Shipping?.shipping_status === "failed" && !ord.Shipping?.return_confirmed_at && (
                          <button
                            className="btn btn-sm btn-primary"
                            disabled={isBusy}
                            onClick={() => handleConfirmFailedReturn(ord.id)}
                            title="Konfirmasi penerimaan fisik paket gagal kembali & pulihkan stok FEFO"
                          >
                            Konfirmasi Kembali
                          </button>
                        )}

                        <button
                          className="btn btn-sm btn-secondary"
                          onClick={() => setSelectedOrder(ord)}
                          title="Lihat Detail Nota"
                        >
                          <Eye size={14} /> Detail
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ==========================================
          MODAL: ORDER DETAIL & APPROVAL
          ========================================== */}
      {selectedOrder && (
        <div className="modal-overlay" onClick={() => setSelectedOrder(null)}>
          <div className="modal-container" style={{ maxWidth: "660px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: "1.15rem" }}>Detail Nota Pesanan #{selectedOrder.id}</h3>
                <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                  Dibuat pada {new Date(selectedOrder.createdAt).toLocaleString("id-ID")}
                </span>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                style={{ background: "none", border: "none", cursor: "pointer" }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "8px" }}>
                <div>{renderStatusBadge(selectedOrder.order_status, selectedOrder)}</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 700 }}>
                  Metode: <span style={{ color: "var(--color-primary)" }}>{extractPaymentMethodLabel(selectedOrder)}</span>{" "}
                  ({selectedOrder.payment_status === "paid" ? "LUNAS" : "BELUM LUNAS"})
                </div>
              </div>

              {/* Recipient & Shipping Box */}
              <div
                style={{
                  background: "var(--color-bg)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: "14px 16px",
                  marginBottom: "16px",
                  fontSize: "0.88rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                  <User size={15} color="var(--color-primary)" />
                  <strong>Penerima:</strong>{" "}
                  {selectedOrder.recipient_name || selectedOrder.customer?.name || selectedOrder.User?.name || "Pelanggan"}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                  <Phone size={15} color="var(--color-primary)" />
                  <strong>Kontak:</strong>{" "}
                  {selectedOrder.recipient_phone || selectedOrder.customer?.phone || selectedOrder.User?.phone || "-"}
                </div>
                <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                  <MapPin size={15} color="var(--color-danger)" style={{ marginTop: "3px", flexShrink: 0 }} />
                  <div>
                    <strong>Alamat Pengiriman:</strong>
                    <div style={{ color: "var(--color-text-muted)" }}>
                      {selectedOrder.shipping_address || selectedOrder.Shipping?.shipping_address || "-"}
                    </div>
                  </div>
                </div>
                {selectedOrder.Shipping?.admin && (
                  <div style={{ marginTop: "8px", paddingTop: "8px", borderTop: "1px dashed var(--color-border)" }}>
                    <Truck size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "6px" }} />
                    Kurir Pengantar: <strong>{selectedOrder.Shipping.admin.name}</strong> ({selectedOrder.Shipping.shipping_status})
                    {selectedOrder.Shipping.recipient_received_by && ` • Penerima: ${selectedOrder.Shipping.recipient_received_by}`}
                    {selectedOrder.Shipping.failure_reason && ` • Alasan gagal: ${selectedOrder.Shipping.failure_reason}`}
                    {selectedOrder.Shipping.proof_photo && (
                      <div>
                        <a href={selectedOrder.Shipping.proof_photo} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-primary)", fontWeight: 600, fontSize: "0.8rem" }}>
                          Lihat Foto Bukti Pengantaran &rarr;
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Items Table */}
              <h4 style={{ fontSize: "0.95rem", marginBottom: "8px" }}>Daftar Obat yang Dipesan</h4>
              <div className="table-container" style={{ marginBottom: "16px" }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Nama Obat</th>
                      <th>Harga</th>
                      <th>Qty</th>
                      <th style={{ textAlign: "right" }}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedOrder.items || selectedOrder.OrderItems || []).map((it, i) => {
                      const unitPrice = it.price_at_purchase || it.Medicine?.price || 0;
                      const sub = it.subtotal || unitPrice * it.quantity;
                      const fefoBatches = (it.OrderItemBatches || [])
                        .map((b) =>
                          b.MedicineBatch
                            ? `${b.MedicineBatch.batch_number} (${b.quantity}x)`
                            : null
                        )
                        .filter(Boolean);
                      return (
                        <tr key={i}>
                          <td>
                            <strong>{it.medicine_name || it.Medicine?.name || "Obat"}</strong>
                            {it.SKU_code && (
                              <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>{it.SKU_code}</div>
                            )}
                            {fefoBatches.length > 0 && (
                              <div style={{ fontSize: "0.7rem", color: "var(--color-primary)", marginTop: "2px" }}>
                                Kloter FEFO: <code>{fefoBatches.join(", ")}</code>
                              </div>
                            )}
                          </td>
                          <td>Rp {unitPrice.toLocaleString("id-ID")}</td>
                          <td>{it.quantity}</td>
                          <td style={{ textAlign: "right", fontWeight: 700 }}>
                            Rp {sub.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Financial Summary */}
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "0.9rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-muted)" }}>
                  <span>Subtotal Produk</span>
                  <span>Rp {(selectedOrder.total_items_price || 0).toLocaleString("id-ID")}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-muted)" }}>
                  <span>Ongkos Kirim Kurir</span>
                  <span>Rp {(selectedOrder.shipping_cost || 0).toLocaleString("id-ID")}</span>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontWeight: 800,
                    fontSize: "1.1rem",
                    color: "var(--color-primary)",
                    paddingTop: "8px",
                    borderTop: "1px solid var(--color-border)",
                  }}
                >
                  <span>Total Tagihan</span>
                  <span>Rp {(selectedOrder.total_payment || 0).toLocaleString("id-ID")}</span>
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ flexWrap: "wrap", justifyContent: "space-between" }}>
              <div style={{ display: "flex", gap: "8px" }}>
                <button className="btn btn-secondary btn-sm" onClick={() => setSelectedOrder(null)}>
                  Tutup
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    printOrderReceipt(selectedOrder, extractPaymentMethodLabel(selectedOrder))
                  }
                >
                  <Printer size={14} /> Cetak Nota
                </button>
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {isCodOrder(selectedOrder) &&
                  selectedOrder.payment_status !== "paid" &&
                  !["cancelled", "rejected"].includes(selectedOrder.order_status) && (
                    <button
                      className="btn btn-outline-primary btn-sm"
                      disabled={actionId === selectedOrder.id}
                      onClick={() =>
                        handleUpdateStatus(selectedOrder.id, selectedOrder.order_status, "paid")
                      }
                    >
                      <CreditCard size={14} /> Tandai COD Lunas
                    </button>
                  )}

                {["pending", "pending_payment", "paid"].includes(selectedOrder.order_status) && (() => {
                  const modalWaitingMidtrans = !isCodOrder(selectedOrder) && selectedOrder.payment_status !== "paid";
                  return (
                    <>
                      <button
                        className="btn btn-danger btn-sm"
                        disabled={actionId === selectedOrder.id}
                        onClick={() => handleUpdateStatus(selectedOrder.id, "cancelled")}
                      >
                        <XCircle size={14} /> Batalkan Pesanan
                      </button>
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={actionId === selectedOrder.id || modalWaitingMidtrans || !courierStandby}
                        onClick={() => handleUpdateStatus(selectedOrder.id, "processing")}
                        title={
                          modalWaitingMidtrans
                            ? "Menunggu pembayaran Midtrans terverifikasi otomatis menjadi LUNAS"
                            : !courierStandby
                            ? courierSummary?.on_delivery > 0
                              ? "Menunggu kurir kembali dari pengantaran & mengaktifkan 'Standby di Apotek'"
                              : "Belum ada kurir berstatus 'Standby di Apotek'"
                            : "Setujui pesanan & mulai siapkan obat"
                        }
                      >
                        {modalWaitingMidtrans ? (
                          <>
                            <Clock size={14} /> Menunggu Bayar Midtrans
                          </>
                        ) : !courierStandby ? (
                          <>
                            <Clock size={14} /> Tunggu Kurir di Apotek
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={14} /> ACC &amp; Siapkan Obat
                          </>
                        )}
                      </button>
                    </>
                  );
                })()}

                {selectedOrder.order_status === "processing" && (
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={actionId === selectedOrder.id}
                    onClick={() => handleUpdateStatus(selectedOrder.id, "ready_to_ship")}
                  >
                    <Package size={14} /> Siap Diantar Kurir
                  </button>
                )}

                {["processing", "ready_to_ship", "shipping"].includes(selectedOrder.order_status) && (
                  <button
                    className="btn btn-outline-primary btn-sm"
                    disabled={actionId === selectedOrder.id}
                    onClick={() => handleUpdateStatus(selectedOrder.id, "completed", "paid")}
                  >
                    <CheckCircle2 size={14} /> Tandai Selesai
                  </button>
                )}

                {selectedOrder.Shipping?.shipping_status === "failed" && !selectedOrder.Shipping?.return_confirmed_at && (
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={actionId === selectedOrder.id}
                    onClick={() => handleConfirmFailedReturn(selectedOrder.id)}
                  >
                    <CheckCircle2 size={14} /> Konfirmasi Paket Kembali
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
