import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { printOrderReceipt } from "../utils/printReceipt";
import {
  ArrowLeft,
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

export const AdminOrders = ({ onBack }) => {
  const { confirm, showToast } = useDialog();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [notification, setNotification] = useState({ type: "", message: "" });

  const notify = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: "", message: "" }), 4000);
  };

  const loadOrders = async () => {
    try {
      setLoading(true);
      const res = await api.getAllOrders();
      if (res?.data && Array.isArray(res.data)) {
        setOrders(res.data);
      } else {
        setOrders([]);
      }
    } catch (err) {
      notify("error", err.message || "Gagal memuat daftar pesanan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleUpdateStatus = async (orderId, newStatus, paymentStatus) => {
    const confirmMeta = {
      processing: {
        title: `Setujui (ACC) Pesanan #${orderId}?`,
        message: "Pesanan akan dimasukkan ke Antrean Pengiriman Shift untuk diambil kurir.",
        confirmText: "Ya, ACC Pesanan",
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
        processing: `Pesanan #${orderId} berhasil di-ACC dan dijadwalkan ke antrean Shift pengantaran!`,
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

  const renderStatusBadge = (status) => {
    switch (status) {
      case "pending":
      case "pending_payment":
        return (
          <span className="badge badge-admin">
            <Clock size={12} /> Menunggu Bayar / ACC
          </span>
        );
      case "paid":
        return (
          <span className="badge badge-user">
            <CheckCircle2 size={12} /> Lunas Midtrans (Siap ACC)
          </span>
        );
      case "processing":
      case "ready_to_ship":
        return (
          <span className="badge badge-kurir">
            <Package size={12} /> Siap Antar Shift Kurir
          </span>
        );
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

  // Filtered Orders
  const filteredOrders = orders.filter((ord) => {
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

  // KPI Metrics
  const waitingAccCount = orders.filter((o) => ["pending", "pending_payment", "paid"].includes(o.order_status)).length;
  const activeDeliveryCount = orders.filter((o) =>
    ["processing", "ready_to_ship", "shipping"].includes(o.order_status)
  ).length;
  const completedOrders = orders.filter((o) => o.order_status === "completed");
  const totalRevenue = completedOrders.reduce((sum, o) => sum + (o.total_payment || 0), 0);

  const handleExportOrdersCsv = () => {
    if (orders.length === 0) {
      showToast("Belum ada data transaksi untuk diekspor.", "warning");
      return;
    }
    const headers = ["No Nota", "Waktu", "Kanal", "Pelanggan", "Metode Pembayaran", "Status Bayar", "Status Pesanan", "Total (Rp)"];
    const rows = orders.map((o) => [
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
    link.download = `laporan-transaksi-apotek-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="dashboard-header">
        <div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={onBack}
            style={{ marginBottom: "8px" }}
          >
            <ArrowLeft size={14} /> Kembali ke Dashboard
          </button>
          <h1>Manajemen & Validasi Pesanan Online</h1>
          <p style={{ color: "var(--color-text-muted)" }}>
            Setujui (ACC) pesanan lunas Midtrans atau COD untuk dijadwalkan ke shift pengantaran kurir internal.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button className="btn btn-secondary btn-sm" onClick={handleExportOrdersCsv} disabled={orders.length === 0}>
            <Download size={14} /> Export CSV Transaksi
          </button>
          <button className="btn btn-secondary btn-sm" onClick={loadOrders} disabled={loading}>
            <RefreshCw size={15} /> Segarkan Data
          </button>
        </div>
      </div>

      {notification.message && (
        <div
          className={`alert alert-${notification.type === "error" ? "error" : "success"} animate-fade-in`}
        >
          {notification.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Typographic KPI Summary Cards */}
      <div className="stats-grid" style={{ marginBottom: "24px" }}>
        <div className="stat-card">
          <div className="stat-card-top">
            <span>Menunggu Validasi (ACC)</span>
            <Clock size={15} />
          </div>
          <div className="stat-val" style={{ color: waitingAccCount > 0 ? "var(--color-warning)" : "var(--color-text-main)" }}>
            {waitingAccCount}
          </div>
          <div className="stat-lbl">Pesanan online baru / lunas</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Diproses & Diantar Kurir</span>
            <Truck size={15} />
          </div>
          <div className="stat-val">{activeDeliveryCount}</div>
          <div className="stat-lbl">Dalam antrean Shift 1/2 Sampit</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Transaksi Selesai</span>
            <CheckCircle2 size={15} />
          </div>
          <div className="stat-val">{completedOrders.length}</div>
          <div className="stat-lbl">Pesanan online tuntas diantar</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Omzet Pesanan Selesai</span>
            <Receipt size={15} />
          </div>
          <div className="stat-val" style={{ fontSize: "1.35rem" }}>
            Rp {totalRevenue.toLocaleString("id-ID")}
          </div>
          <div className="stat-lbl">Akumulasi pembayaran lunas</div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          marginBottom: "16px",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {[
            { key: "all", label: "Semua" },
            { key: "pending", label: `Menunggu ACC (${waitingAccCount})` },
            { key: "processing", label: "Antrean Shift" },
            { key: "shipping", label: "Sedang Diantar" },
            { key: "completed", label: "Selesai" },
            { key: "cancelled", label: "Batal / Kedaluwarsa" },
          ].map((tab) => (
            <button
              key={tab.key}
              className={`btn btn-sm ${statusFilter === tab.key ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ minWidth: "250px", flex: "0 1 320px" }}>
          <input
            type="text"
            className="form-input"
            placeholder="Cari No. Nota, nama pembeli, alamat..."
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
                      <div style={{ fontWeight: 600, fontSize: "0.82rem" }}>{payMethod}</div>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          color: ord.payment_status === "paid" ? "var(--color-success)" : "var(--color-warning)",
                        }}
                      >
                        <span className={`status-dot ${ord.payment_status === "paid" ? "status-dot-active" : "status-dot-warning"}`} />
                        {ord.payment_status === "paid" ? "LUNAS" : "BELUM LUNAS"}
                      </span>
                    </td>

                    <td>
                      <div>{renderStatusBadge(ord.order_status)}</div>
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
                              disabled={isBusy}
                              onClick={() => handleUpdateStatus(ord.id, "processing")}
                              title="Setujui pesanan & masukkan ke antrean Shift pengantaran"
                            >
                              <CheckCircle2 size={14} /> ACC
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
                <div>{renderStatusBadge(selectedOrder.order_status)}</div>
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
                {selectedOrder.payment_status !== "paid" &&
                  !["cancelled", "rejected"].includes(selectedOrder.order_status) && (
                    <button
                      className="btn btn-outline-primary btn-sm"
                      disabled={actionId === selectedOrder.id}
                      onClick={() =>
                        handleUpdateStatus(selectedOrder.id, selectedOrder.order_status, "paid")
                      }
                    >
                      <CreditCard size={14} /> Tandai Sudah Lunas
                    </button>
                  )}

                {["pending", "pending_payment", "paid"].includes(selectedOrder.order_status) && (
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
                      disabled={actionId === selectedOrder.id}
                      onClick={() => handleUpdateStatus(selectedOrder.id, "processing")}
                    >
                      <CheckCircle2 size={14} /> ACC & Teruskan ke Kurir
                    </button>
                  </>
                )}

                {["processing", "ready_to_ship", "shipping"].includes(selectedOrder.order_status) && (
                  <button
                    className="btn btn-primary btn-sm"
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
