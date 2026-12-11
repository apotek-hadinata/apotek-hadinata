import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { printOrderReceipt } from "../utils/printReceipt";
import { downloadExcelCsv } from "../utils/exportCsv";
import { SelectDropdown } from "../components/SelectDropdown";
import { getPaymentMethodInfo } from "../utils/paymentLabel";
import { formatOrderCode, matchesOrderSearch } from "../utils/orderCode";
import { AdminDateFilterBar } from "../components/AdminDateFilterBar";
import { Pagination } from "../components/Pagination";
import { paginateList } from "../utils/paginate";
import { matchesDateFilter } from "../utils/dateFilter";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Truck,
  Package,
  Eye,
  X,
  CreditCard,
  MapPin,
  Phone,
  User,
  AlertTriangle,
  Printer,
  Download,
} from "lucide-react";

// Helper untuk membaca metode pembayaran spesifik (Transfer Bank / BCA VA / QRIS / COD)
const extractPaymentMethodLabel = (order) => {
  const payment = (order?.Payments && order.Payments[0]) || null;
  return getPaymentMethodInfo(payment).label;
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
  const [paymentFilter, setPaymentFilter] = useState("all"); // 'all' | 'TRANSFER' | 'QRIS' | 'COD'
  const [searchQuery, setSearchQuery] = useState("");
  const [orderPage, setOrderPage] = useState(1);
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

  const getOrderLabel = (orderId) => {
    const found =
      (selectedOrder && selectedOrder.id === orderId ? selectedOrder : null) ||
      orders.find((o) => o.id === orderId);
    return formatOrderCode(found || orderId);
  };

  const handleUpdateStatus = async (orderId, newStatus, paymentStatus) => {
    const orderCode = getOrderLabel(orderId);
    const confirmMeta = {
      processing: {
        title: `Terima & Siapkan ${orderCode}?`,
        message: "Pesanan masuk tahap disiapkan. Klik 'Siap Diantar' setelah paket selesai dikemas.",
        confirmText: "Ya, Terima & Siapkan",
        variant: "primary",
      },
      ready_to_ship: {
        title: `Tandai ${orderCode} Siap Diantar?`,
        message: "Pastikan pesanan sudah dikemas. Kurir akan menerima notifikasi pengambilan.",
        confirmText: "Ya, Siap Diantar",
        variant: "primary",
      },
      completed: {
        title: `Selesaikan ${orderCode}?`,
        message: "Tandai pesanan ini sebagai Selesai & Lunas.",
        confirmText: "Ya, Tandai Selesai",
        variant: "primary",
      },
      cancelled: {
        title: `Batalkan ${orderCode}?`,
        message: "Stok produk yang dipesan akan dikembalikan otomatis.",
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
        processing: `${orderCode} diterima. Siapkan paket lalu klik "Siap Diantar".`,
        ready_to_ship: `${orderCode} siap diantar oleh kurir.`,
        completed: `${orderCode} selesai.`,
        cancelled: `${orderCode} dibatalkan dan stok dikembalikan.`,
      };
      notify("success", successLabels[newStatus] || `Status pesanan ${orderCode} diperbarui.`);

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
    const orderCode = getOrderLabel(orderId);
    const ok = await confirm({
      title: `Konfirmasi Pengembalian Paket ${orderCode}?`,
      message: `Pastikan paket gagal antar ${orderCode} sudah kembali ke apotek sebelum memulihkan stok.`,
      confirmText: "Ya, Konfirmasi Kembali",
      variant: "warning",
    });
    if (!ok) return;
    try {
      setActionId(orderId);
      const res = await api.confirmFailedPackageReturn(orderId);
      notify("success", res?.message || `Paket gagal ${orderCode} dikonfirmasi kembali & stok dipulihkan.`);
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
            <Clock size={12} /> COD · Perlu Diproses
          </span>
        );
      case "paid":
        return (
          <span className="badge badge-user">
            <CheckCircle2 size={12} /> Lunas · Perlu Diproses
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
              <Clock size={12} /> Menunggu Kurir
            </span>
          );
        }
        return (
          <span className="badge badge-user">
            <Package size={12} /> Siap Diantar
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
            <Clock size={12} /> Kedaluwarsa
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

  // Reset halaman ke 1 saat filter/pencarian berubah agar hasil tidak tersesat di halaman kosong
  useEffect(() => {
    setOrderPage(1);
  }, [datePreset, customDate, statusFilter, paymentFilter, searchQuery]);

  // Saat admin mengetik pencarian, cari lintas semua tanggal agar pesanan kemarin/minggu lalu langsung ketemu
  const hasSearch = Boolean(searchQuery.trim());
  const ordersByDate = orders.filter((ord) =>
    matchesDateFilter(ord.createdAt, datePreset, customDate)
  );
  const searchSourceOrders = hasSearch ? orders : ordersByDate;

  const filteredOrders = searchSourceOrders.filter((ord) => {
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

    if (paymentFilter !== "all") {
      const label = extractPaymentMethodLabel(ord);
      if (paymentFilter === "COD" && !label.startsWith("COD")) return false;
      if (paymentFilter === "QRIS" && !label.toUpperCase().includes("QRIS")) return false;
      if (paymentFilter === "TRANSFER" && !label.startsWith("Transfer")) return false;
    }

    if (hasSearch) {
      return matchesOrderSearch(ord, searchQuery);
    }

    return true;
  });

  const paginatedOrders = paginateList(filteredOrders, orderPage, 15);

  const statusCountBase = hasSearch
    ? orders.filter((ord) => matchesOrderSearch(ord, searchQuery))
    : ordersByDate;

  // Counts for status filter pills
  const waitingAccCount = statusCountBase.filter((o) => ["pending", "pending_payment", "paid"].includes(o.order_status)).length;
  const prepOrReadyCount = statusCountBase.filter((o) => ["processing", "ready_to_ship"].includes(o.order_status)).length;
  const shippingCount = statusCountBase.filter((o) => o.order_status === "shipping").length;
  const completedOrders = statusCountBase.filter((o) => o.order_status === "completed");
  const cancelledCount = statusCountBase.filter((o) => ["cancelled", "rejected", "expired"].includes(o.order_status)).length;

  const handleExportOrdersCsv = () => {
    if (filteredOrders.length === 0) {
      showToast("Tidak ada data transaksi pada filter ini untuk diekspor.", "warning");
      return;
    }
    const orderStatusLabels = {
      pending_payment: "Menunggu Bayar",
      pending: "Perlu Diproses",
      paid: "Perlu Diproses",
      processing: "Disiapkan",
      ready_to_ship: "Siap Diantar",
      shipping: "Sedang Diantar",
      completed: "Selesai",
      expired: "Kedaluwarsa",
      cancelled: "Dibatalkan",
      rejected: "Dibatalkan",
    };
    const headers = [
      "No Pesanan",
      "Waktu",
      "Pelanggan",
      "Metode Pembayaran",
      "Status Bayar",
      "Status Pesanan",
      "Total (Rp)",
    ];
    const rows = filteredOrders.map((o) => [
      formatOrderCode(o),
      o.createdAt
        ? new Date(o.createdAt).toLocaleString("id-ID", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "-",
      o.recipient_name || o.customer?.name || o.User?.name || "-",
      extractPaymentMethodLabel(o),
      o.payment_status === "paid" ? "Lunas" : "Belum Lunas",
      orderStatusLabels[o.order_status] || o.order_status,
      Number(o.total_payment || 0),
    ]);
    const dateSuffix =
      datePreset === "date" && customDate
        ? customDate.replace(/\.\./g, "_sd_")
        : datePreset;
    downloadExcelCsv(
      `laporan-transaksi-${dateSuffix}-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="animate-fade-in">
      {/* Compact Daily Filter & Action Bar (Desktop: 2 bars, Mobile: 1 unified filter card) */}
      <div className="admin-orders-head-wrap">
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
            {courierSummary && (
              <span
                className="admin-orders-courier-pill"
                title={
                  courierSummary.has_available
                    ? `${courierSummary.available} kurir siap antar di apotek`
                    : courierSummary.on_delivery > 0
                    ? `${courierSummary.on_delivery} kurir sedang mengantar — pesanan bisa diterima saat kurir kembali`
                    : "Belum ada kurir siap antar di apotek"
                }
                style={{
                  borderColor: courierSummary.has_available
                    ? "#99f6e4"
                    : courierSummary.on_delivery > 0
                    ? "#fde68a"
                    : "#fecaca",
                  background: courierSummary.has_available
                    ? "#f0fdfa"
                    : courierSummary.on_delivery > 0
                    ? "#fffbeb"
                    : "#fef2f2",
                  color: courierSummary.has_available
                    ? "#0f766e"
                    : courierSummary.on_delivery > 0
                    ? "#b45309"
                    : "#b91c1c",
                }}
              >
                <Truck size={13} />
                {courierSummary.has_available
                  ? `${courierSummary.available} kurir standby`
                  : courierSummary.on_delivery > 0
                  ? `${courierSummary.on_delivery} kurir di jalan`
                  : "Kurir offline"}
              </span>
            )}
            <span className="admin-orders-mobile-count">
              {filteredOrders.length} pesanan
            </span>
            <button
              className="btn btn-secondary btn-sm admin-orders-desktop-export"
              onClick={handleExportOrdersCsv}
              disabled={filteredOrders.length === 0}
            >
              <Download size={14} strokeWidth={1.6} /> Export CSV ({filteredOrders.length})
            </button>
          </div>
        </div>

        {/* Status Filter & Search Toolbar */}
        <div
          className="admin-toolbar admin-orders-toolbar"
          style={{ gap: "10px", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}
        >
          <div className="admin-filter-pills has-mobile-select">
            {[
              { key: "all", label: "Semua", count: statusCountBase.length },
              { key: "pending", label: "Perlu Diproses", count: waitingAccCount },
              { key: "processing", label: "Diproses", count: prepOrReadyCount },
              { key: "shipping", label: "Diantar", count: shippingCount },
              { key: "completed", label: "Selesai", count: completedOrders.length },
              { key: "cancelled", label: "Batal", count: cancelledCount },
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

          <div className="admin-orders-filters">
            <div className="admin-orders-dropdown-row">
              <SelectDropdown
                className="form-select admin-mobile-filter-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter status pesanan"
              >
                <option value="all">Semua Status ({statusCountBase.length})</option>
                <option value="pending">Perlu Diproses ({waitingAccCount})</option>
                <option value="processing">Diproses ({prepOrReadyCount})</option>
                <option value="shipping">Diantar ({shippingCount})</option>
                <option value="completed">Selesai ({completedOrders.length})</option>
                <option value="cancelled">Batal ({cancelledCount})</option>
              </SelectDropdown>

              <SelectDropdown
                className="form-select admin-orders-pay-select"
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                aria-label="Filter metode pembayaran"
              >
                <option value="all">Semua Pembayaran</option>
                <option value="TRANSFER">Transfer Bank</option>
                <option value="QRIS">QRIS</option>
                <option value="COD">COD</option>
              </SelectDropdown>
            </div>
            <div className="admin-orders-search-row">
              <input
                type="text"
                className="form-input admin-orders-search"
                placeholder="Cari kode HDN, nama, no. HP, alamat..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm admin-orders-mobile-export"
                onClick={handleExportOrdersCsv}
                disabled={filteredOrders.length === 0}
                title={`Export CSV (${filteredOrders.length})`}
              >
                <Download size={13} strokeWidth={1.7} /> CSV
              </button>
            </div>
          </div>
        </div>
      </div>

      {hasSearch && datePreset !== "all" && (
        <div
          style={{
            fontSize: "0.78rem",
            color: "#475569",
            marginBottom: "10px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <span>
            Mencari <strong>&ldquo;{searchQuery.trim()}&rdquo;</strong> lintas semua tanggal ({filteredOrders.length} hasil ditemukan).
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ padding: "2px 8px", fontSize: "0.74rem" }}
            onClick={() => setSearchQuery("")}
          >
            Reset cari
          </button>
        </div>
      )}

      {notification.message && (
        <div
          className={`alert alert-${notification.type === "error" ? "error" : "success"} animate-fade-in`}
          style={{ marginBottom: "14px" }}
        >
          {notification.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Orders List: Desktop Table + Mobile Seller Cards */}
      <div className="table-container admin-orders-container">
        <table className="data-table admin-desktop-only-table">
          <thead>
            <tr>
              <th>Pesanan &amp; Waktu</th>
              <th>Pelanggan</th>
              <th>Produk</th>
              <th>Pembayaran</th>
              <th>Status &amp; Kurir</th>
              <th>Total</th>
              <th style={{ textAlign: "right" }}>Aksi</th>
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
              paginatedOrders.items.map((ord) => {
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
                      <div style={{ fontWeight: 800, color: "var(--color-text-main)", fontVariantNumeric: "tabular-nums" }}>
                        {formatOrderCode(ord)}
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
                        <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)", marginTop: "3px", whiteSpace: "nowrap" }}>
                          Shift {batchInfo.batch_number}
                          {ord.Shipping?.route_order ? ` • Urutan ${ord.Shipping.route_order}` : ""}
                        </div>
                      )}
                      {courierName && (
                        <div style={{ fontSize: "0.73rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
                          Kurir: <strong>{courierName}</strong>
                        </div>
                      )}
                    </td>

                    <td style={{ whiteSpace: "nowrap" }}>
                      <strong style={{ color: "var(--color-primary)", whiteSpace: "nowrap" }}>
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
                                  <CheckCircle2 size={14} /> Terima &amp; Siapkan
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

                        {ord.Shipping?.shipping_status === "failed" && !ord.Shipping?.return_confirmed_at && (
                          <button
                            className="btn btn-sm btn-primary"
                            disabled={isBusy}
                            onClick={() => handleConfirmFailedReturn(ord.id)}
                            title="Konfirmasi penerimaan fisik paket gagal kembali & pulihkan stok obat"
                          >
                            Konfirmasi Kembali
                          </button>
                        )}

                        <button
                          className="btn btn-sm btn-secondary"
                          onClick={() => setSelectedOrder(ord)}
                          title="Lihat Detail Pesanan"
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

        {/* Mobile Native-Style Order Cards */}
        <div className="amo-list">
          {loading ? (
            <div className="amo-empty">Memuat daftar pesanan masuk...</div>
          ) : filteredOrders.length === 0 ? (
            <div className="amo-empty">Tidak ada pesanan pada filter ini.</div>
          ) : (
            paginatedOrders.items.map((ord) => {
              const items = ord.items || ord.OrderItems || [];
              const buyerName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
              const buyerPhone = ord.recipient_phone || ord.customer?.phone || ord.User?.phone || "-";
              const payMethod = extractPaymentMethodLabel(ord);
              const waitingMidtransPay = !isCodOrder(ord) && ord.payment_status !== "paid";
              const courierName = ord.Shipping?.admin?.name || null;
              const batchInfo = ord.Shipping?.deliveryBatch || ord.Shipping?.DeliveryBatch || null;
              const isBusy = actionId === ord.id;
              const orderDateStr = new Date(ord.createdAt).toLocaleString("id-ID", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <article key={ord.id} className="amo-card">
                  <div className="amo-head">
                    <div className="amo-head-id">
                      <strong style={{ fontVariantNumeric: "tabular-nums" }}>{formatOrderCode(ord)}</strong>
                      <span className="amo-time">{orderDateStr}</span>
                    </div>
                    <div className="amo-head-badge">{renderStatusBadge(ord.order_status, ord)}</div>
                  </div>

                  {items.length > 0 && (
                    <div className="amo-product">
                      <span className="amo-product-qty">{items[0].quantity}x</span>
                      <span className="amo-product-name">
                        {items[0].medicine_name || items[0].Medicine?.name || "Obat"}
                      </span>
                      {items.length > 1 && (
                        <span className="amo-product-more">+{items.length - 1} lain</span>
                      )}
                    </div>
                  )}

                  <div className="amo-meta-box">
                    <div className="amo-meta-row">
                      <User size={13} strokeWidth={1.7} className="amo-meta-icon" />
                      <span className="amo-meta-text">
                        <strong>{buyerName}</strong>
                        <span className="amo-meta-sep">·</span>
                        <span>{buyerPhone}</span>
                      </span>
                    </div>

                    <div className="amo-meta-row">
                      <CreditCard size={13} strokeWidth={1.7} className="amo-meta-icon" />
                      <span className="amo-meta-text">
                        <span>{payMethod}</span>
                        <span className="amo-meta-sep">·</span>
                        {ord.order_status === "expired" ? (
                          <span style={{ color: "#b91c1c", fontWeight: 600 }}>Batas bayar habis</span>
                        ) : ["cancelled", "rejected"].includes(ord.order_status) ? (
                          <span style={{ color: "#64748b", fontWeight: 500 }}>Dibatalkan</span>
                        ) : (
                          <span
                            className="amo-pay-pill"
                            style={{ color: ord.payment_status === "paid" ? "#0f766e" : "#b45309" }}
                          >
                            <span
                              className={`status-dot ${ord.payment_status === "paid" ? "status-dot-active" : "status-dot-warning"}`}
                            />
                            {ord.payment_status === "paid" ? "Lunas" : "Belum lunas"}
                          </span>
                        )}
                      </span>
                    </div>

                    {(batchInfo || courierName) && (
                      <div className="amo-meta-row">
                        <Truck size={13} strokeWidth={1.7} className="amo-meta-icon" />
                        <span className="amo-meta-text">
                          {batchInfo && (
                            <span>
                              Shift {batchInfo.batch_number}
                              {ord.Shipping?.route_order ? ` (Urutan ${ord.Shipping.route_order})` : ""}
                            </span>
                          )}
                          {batchInfo && courierName && <span className="amo-meta-sep">·</span>}
                          {courierName && <span>{courierName}</span>}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="amo-foot">
                    <strong className="amo-total">
                      Rp {(ord.total_payment || 0).toLocaleString("id-ID")}
                    </strong>
                    <div className="amo-actions">
                      {["pending", "pending_payment", "paid"].includes(ord.order_status) && (
                        <>
                          <button
                            className="btn btn-sm btn-primary"
                            disabled={isBusy || waitingMidtransPay || !courierStandby}
                            onClick={() => handleUpdateStatus(ord.id, "processing")}
                          >
                            {waitingMidtransPay ? (
                              <>
                                <Clock size={13} /> Menunggu Bayar
                              </>
                            ) : !courierStandby ? (
                              <>
                                <Clock size={13} /> Tunggu Kurir
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={13} /> Terima
                              </>
                            )}
                          </button>
                          <button
                            className="btn btn-sm btn-secondary"
                            disabled={isBusy}
                            onClick={() => handleUpdateStatus(ord.id, "cancelled")}
                            title="Batalkan Pesanan"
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
                        >
                          <Package size={13} /> Siap Diantar
                        </button>
                      )}

                      {ord.Shipping?.shipping_status === "failed" && !ord.Shipping?.return_confirmed_at && (
                        <button
                          className="btn btn-sm btn-primary"
                          disabled={isBusy}
                          onClick={() => handleConfirmFailedReturn(ord.id)}
                        >
                          Konfirmasi Kembali
                        </button>
                      )}

                      <button
                        className="btn btn-sm btn-secondary"
                        onClick={() => setSelectedOrder(ord)}
                      >
                        <Eye size={13} /> Detail
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <Pagination
          page={paginatedOrders.page}
          totalItems={paginatedOrders.totalItems}
          pageSize={15}
          onPageChange={setOrderPage}
          itemLabel="pesanan"
        />
      </div>

      {/* ==========================================
          MODAL: ORDER DETAIL & APPROVAL
          ========================================== */}
      {selectedOrder && (
        <div className="modal-overlay" onClick={() => setSelectedOrder(null)}>
          <div className="modal-container" style={{ maxWidth: "660px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: "1.1rem", fontVariantNumeric: "tabular-nums" }}>
                  {formatOrderCode(selectedOrder)}
                </h3>
                <span style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>
                  {new Date(selectedOrder.createdAt).toLocaleString("id-ID", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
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
                    Kurir: <strong>{selectedOrder.Shipping.admin.name}</strong> (
                    {{
                      pending: "Menunggu diambil",
                      picked_up: "Diambil kurir",
                      on_delivery: "Sedang diantar",
                      delivered: "Terkirim",
                      failed: "Gagal antar",
                    }[selectedOrder.Shipping.shipping_status] || selectedOrder.Shipping.shipping_status}
                    )
                    {selectedOrder.Shipping.recipient_received_by && ` • Diterima: ${selectedOrder.Shipping.recipient_received_by}`}
                    {selectedOrder.Shipping.failure_reason && ` • Alasan: ${selectedOrder.Shipping.failure_reason}`}
                    {selectedOrder.Shipping.proof_photo && (
                      <div>
                        <a href={selectedOrder.Shipping.proof_photo} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-primary)", fontWeight: 600, fontSize: "0.8rem" }}>
                          Lihat Bukti Pengantaran &rarr;
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Items Table */}
              <h4 style={{ fontSize: "0.9rem", marginBottom: "8px" }}>Daftar Produk</h4>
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
                              <div className="admin-order-batch-line">
                                <span>Kode Stok:</span>
                                {fefoBatches.map((batchLabel, bi) => (
                                  <code key={bi} className="admin-order-batch-pill">
                                    {batchLabel}
                                  </code>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>Rp {unitPrice.toLocaleString("id-ID")}</td>
                          <td style={{ whiteSpace: "nowrap" }}>{it.quantity}</td>
                          <td style={{ textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>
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
                  <span>Ongkir</span>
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
                            <Clock size={14} /> Menunggu Bayar
                          </>
                        ) : !courierStandby ? (
                          <>
                            <Clock size={14} /> Tunggu Kurir
                          </>
                        ) : (
                          <>
                            <CheckCircle2 size={14} /> Terima &amp; Siapkan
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
                    <Package size={14} /> Siap Diantar
                  </button>
                )}

                {selectedOrder.order_status === "ready_to_ship" && (
                  <span style={{ fontSize: "0.78rem", color: "#0f766e", fontWeight: 500 }}>
                    Menunggu kurir mengambil paket
                  </span>
                )}

                {selectedOrder.order_status === "shipping" && (
                  <span style={{ fontSize: "0.78rem", color: "#1d4ed8", fontWeight: 500 }}>
                    Sedang diantar kurir
                  </span>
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
