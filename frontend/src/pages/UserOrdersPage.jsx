import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { printOrderReceipt } from "../utils/printReceipt";
import { SimulatedMidtransModal } from "../components/SimulatedMidtransModal";
import {
  Package,
  Clock,
  CheckCircle2,
  Truck,
  AlertCircle,
  CreditCard,
  ExternalLink,
  ArrowRight,
  Receipt,
  RefreshCw,
  Printer,
  MapPin,
  XCircle,
} from "lucide-react";

const getPaymentMethodInfo = (payment) => {
  if (!payment) return { isCod: false, label: "Transfer / QRIS" };
  if (payment.transaction_reference?.startsWith("COD-")) {
    return { isCod: true, label: "COD (Bayar di tempat)" };
  }
  if (payment.raw_response) {
    try {
      const parsed = JSON.parse(payment.raw_response);
      if (parsed.method === "COD") {
        return { isCod: true, label: "COD (Bayar di tempat)" };
      }
    } catch {
      // ignore
    }
  }
  return { isCod: false, label: "Transfer / QRIS" };
};

const isClosedOrder = (status) => ["expired", "cancelled", "rejected"].includes(status);

const getOrderStatusMeta = (orderStatus, isCod = false) => {
  switch (orderStatus) {
    case "pending_payment":
      return { label: "Menunggu pembayaran", tone: "amber", icon: Clock };
    case "pending":
      return {
        label: isCod ? "Menunggu ACC apotek" : "Menunggu pembayaran",
        tone: "amber",
        icon: Clock,
      };
    case "paid":
      return { label: "Lunas • Menunggu ACC", tone: "teal", icon: CheckCircle2 };
    case "processing":
      return { label: "Disiapkan apotek", tone: "blue", icon: Package };
    case "ready_to_ship":
      return { label: "Siap diantar kurir", tone: "teal", icon: Package };
    case "shipping":
      return { label: "Sedang diantar", tone: "blue", icon: Truck };
    case "completed":
      return { label: "Selesai", tone: "green", icon: CheckCircle2 };
    case "expired":
      return { label: "Kedaluwarsa", tone: "red", icon: Clock };
    case "cancelled":
    case "rejected":
      return { label: "Dibatalkan", tone: "red", icon: XCircle };
    default:
      return { label: orderStatus, tone: "neutral", icon: Package };
  }
};

const getPaymentStatusMeta = (order, isCod) => {
  if (order.order_status === "expired" || order.payment_status === "expired") {
    return { label: "Batas bayar habis", tone: "red" };
  }
  if (order.order_status === "cancelled" || order.order_status === "rejected") {
    return { label: "Transaksi dibatalkan", tone: "red" };
  }
  if (order.payment_status === "paid") {
    return { label: "Lunas", tone: "green" };
  }
  if (isCod) {
    return { label: "Bayar tunai ke kurir", tone: "neutral" };
  }
  return { label: "Belum dibayar", tone: "amber" };
};

const getProgressStepIndex = (orderStatus) => {
  switch (orderStatus) {
    case "pending":
    case "pending_payment":
    case "paid":
      return 0;
    case "processing":
    case "ready_to_ship":
      return 1;
    case "shipping":
      return 2;
    case "completed":
      return 3;
    default:
      return -1;
  }
};

const formatOrderDate = (isoStr) => {
  if (!isoStr) return "-";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatRupiah = (amount) => `Rp ${Number(amount || 0).toLocaleString("id-ID")}`;

export const UserOrdersPage = ({ onBackToCatalog }) => {
  const { prompt } = useDialog();
  const [orders, setOrders] = useState([]);
  const [courierSummary, setCourierSummary] = useState(null);
  const [statusTab, setStatusTab] = useState("all"); // 'all' | 'active' | 'completed' | 'closed'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [verifyingId, setVerifyingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [simOrder, setSimOrder] = useState(null);
  const [verifyFeedback, setVerifyFeedback] = useState({ type: "", text: "" });

  const fetchOrders = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await api.getMyOrders();
      if (res?.data && Array.isArray(res.data)) {
        setOrders(res.data);
        setCourierSummary(res.courier_summary || null);
      } else {
        setOrders([]);
      }
    } catch (err) {
      console.error("Gagal mengambil riwayat pesanan:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await fetchOrders(true);
    setRefreshing(false);
  };

  const handleCancelOrder = async (orderId) => {
    const reason = await prompt({
      title: `Batalkan Pesanan #${orderId}?`,
      message: "Sediaan obat akan otomatis dikembalikan ke apotek. Anda dapat menuliskan alasan pembatalan (opsional):",
      defaultValue: "Ingin mengubah daftar obat / alamat",
      placeholder: "Alasan pembatalan (opsional)",
      confirmText: "Ya, Batalkan Pesanan",
      cancelText: "Kembali",
      variant: "danger",
    });
    if (reason === null) return;

    try {
      setCancellingId(orderId);
      setVerifyFeedback({ type: "", text: "" });
      const res = await api.cancelMyOrder(orderId, reason);
      setVerifyFeedback({
        type: "info",
        text: res?.message || "Pesanan berhasil dibatalkan dan reservasi stok telah dipulihkan ke rak apotek.",
      });
      await fetchOrders(true);
    } catch (err) {
      setVerifyFeedback({
        type: "error",
        text: err.message || "Gagal membatalkan pesanan.",
      });
    } finally {
      setCancellingId(null);
    }
  };

  const handleVerifyMidtrans = async (orderId, simulateSandbox = false) => {
    try {
      setVerifyingId(orderId);
      setVerifyFeedback({ type: "", text: "" });
      const res = await api.verifyOrderPayment(orderId, simulateSandbox);
      setVerifyFeedback({
        type: res?.payment_status === "paid" ? "success" : "info",
        text: res?.message || "Status pembayaran diperbarui.",
      });
      await fetchOrders(true);
    } catch (err) {
      setVerifyFeedback({
        type: "error",
        text: err.message || "Gagal memverifikasi status pembayaran.",
      });
    } finally {
      setVerifyingId(null);
    }
  };

  useEffect(() => {
    fetchOrders();
    const params = new URLSearchParams(window.location.search);
    if (params.has("order_id") || params.has("transaction_status") || params.has("status_code")) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  // Auto-sinkronisasi pembayaran Midtrans saat pelanggan kembali ke tab atau setiap 10 detik
  useEffect(() => {
    const hasPendingMidtrans = orders.some((o) => {
      const payment = (o.Payments && o.Payments[0]) || null;
      const payInfo = getPaymentMethodInfo(payment);
      return (
        !payInfo.isCod &&
        (o.order_status === "pending_payment" || o.order_status === "pending") &&
        o.payment_status !== "paid" &&
        payment?.qr_string &&
        !payment.qr_string.includes("simulated-order-")
      );
    });
    if (!hasPendingMidtrans) return undefined;

    const refreshSilent = () => fetchOrders(true);
    const interval = setInterval(refreshSilent, 10000);
    const onFocus = () => refreshSilent();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshSilent();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [orders]);

  const counts = {
    all: orders.length,
    active: orders.filter((o) => !isClosedOrder(o.order_status) && o.order_status !== "completed").length,
    completed: orders.filter((o) => o.order_status === "completed").length,
    closed: orders.filter((o) => isClosedOrder(o.order_status)).length,
  };

  const filteredOrders = orders.filter((o) => {
    if (statusTab === "active") return !isClosedOrder(o.order_status) && o.order_status !== "completed";
    if (statusTab === "completed") return o.order_status === "completed";
    if (statusTab === "closed") return isClosedOrder(o.order_status);
    return true;
  });

  if (loading) {
    return (
      <div className="uo-page">
        <div className="uo-empty-card">
          <div className="spinner" style={{ margin: "0 auto 12px" }} />
          <p className="uo-empty-desc">Memuat riwayat pesanan Anda</p>
        </div>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="uo-page">
        <div className="uo-empty-card">
          <div className="uo-empty-icon">
            <Receipt size={20} strokeWidth={1.5} />
          </div>
          <h2 className="uo-empty-title">Belum ada riwayat pesanan</h2>
          <p className="uo-empty-desc">
            Anda belum membuat pesanan obat online. Telusuri katalog untuk memesan obat dan vitamin resmi BPOM.
          </p>
          <button type="button" className="uo-primary-btn" onClick={onBackToCatalog}>
            <span>Mulai belanja obat</span>
            <ArrowRight size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="uo-page">
        {/* Page Header */}
        <header className="uo-header">
          <div>
            <h1 className="uo-title">Pesanan Saya</h1>
            <p className="uo-subtitle">
              Pantau status pembayaran, rincian biaya, dan tahap pengantaran pesanan Anda
            </p>
          </div>
          <div className="uo-header-actions">
            <button
              type="button"
              className="uo-secondary-btn"
              onClick={handleManualRefresh}
              disabled={refreshing}
            >
              <RefreshCw size={15} strokeWidth={1.5} className={refreshing ? "uc-spin" : ""} />
              <span>Segarkan</span>
            </button>
            <button type="button" className="uo-primary-btn" onClick={onBackToCatalog}>
              <span>Belanja lagi</span>
            </button>
          </div>
        </header>

        {/* Status Filter Tabs */}
        <div className="uo-tabs" role="tablist" aria-label="Filter status pesanan">
          {[
            { id: "all", label: "Semua", count: counts.all },
            { id: "active", label: "Berlangsung", count: counts.active },
            { id: "completed", label: "Selesai", count: counts.completed },
            { id: "closed", label: "Dibatalkan", count: counts.closed },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusTab === tab.id}
              className={`uo-tab ${statusTab === tab.id ? "is-active" : ""}`}
              onClick={() => setStatusTab(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="uo-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>

        {verifyFeedback.text && (
          <div
            className={`alert alert-${
              verifyFeedback.type === "error"
                ? "danger"
                : verifyFeedback.type === "success"
                ? "success"
                : "info"
            }`}
            style={{ marginBottom: "16px" }}
          >
            {verifyFeedback.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{verifyFeedback.text}</span>
          </div>
        )}

        {filteredOrders.length === 0 ? (
          <div className="uo-empty-card">
            <p className="uo-empty-desc">Tidak ada pesanan pada kategori ini.</p>
          </div>
        ) : (
          <div className="uo-list">
            {filteredOrders.map((order) => {
              const items = order.items || order.OrderItems || [];
              const payment = (order.Payments && order.Payments[0]) || null;
              const payInfo = getPaymentMethodInfo(payment);
              const shipping = order.Shipping || null;
              const batchInfo = shipping?.deliveryBatch || shipping?.DeliveryBatch || null;
              const closed = isClosedOrder(order.order_status);

              const statusMeta = getOrderStatusMeta(order.order_status, payInfo.isCod);
              const StatusIcon = statusMeta.icon;
              const payStatusMeta = getPaymentStatusMeta(order, payInfo.isCod);
              const stepIndex = getProgressStepIndex(order.order_status);

              const itemsSubtotal =
                Number(order.total_items_price) > 0
                  ? Number(order.total_items_price)
                  : items.reduce(
                      (sum, it) =>
                        sum +
                        Number(it.subtotal || (it.price_at_purchase || it.Medicine?.price || 0) * it.quantity),
                      0
                    );
              const totalPayment = Number(order.total_payment || 0);
              const shippingCost =
                order.shipping_cost !== undefined && order.shipping_cost !== null
                  ? Number(order.shipping_cost)
                  : Math.max(0, totalPayment - itemsSubtotal);

              const deadlineStr = order.payment_deadline
                ? new Date(order.payment_deadline).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "";

              let deliveryHeadline = "";
              if (order.order_status === "expired") {
                deliveryHeadline =
                  "Pembayaran tidak diselesaikan dalam batas waktu 30 menit. Stok obat otomatis dikembalikan ke apotek.";
              } else if (order.order_status === "cancelled" || order.order_status === "rejected") {
                deliveryHeadline = "Pesanan dibatalkan dan tidak dilanjutkan ke pengantaran.";
              } else if (shipping?.shipping_status === "delivered" || order.order_status === "completed") {
                deliveryHeadline = shipping?.recipient_received_by
                  ? `Diterima oleh ${shipping.recipient_received_by}`
                  : "Pesanan telah tiba di alamat tujuan";
              } else if (shipping?.shipping_status === "shipping" || shipping?.shipping_status === "in_transit") {
                const courierLabel = shipping?.admin?.name
                  ? `${shipping.admin.name}${shipping.admin.license_plate ? ` (${shipping.admin.license_plate})` : ""}`
                  : "kurir apotek";
                deliveryHeadline = `Sedang diantar oleh ${courierLabel}`;
              } else if (shipping?.shipping_status === "failed") {
                deliveryHeadline = `Pengantaran terkendala${shipping.failure_reason ? `: ${shipping.failure_reason}` : ""}`;
              } else if (order.order_status === "processing" || order.order_status === "ready_to_ship") {
                deliveryHeadline = "Sedang disiapkan apotek untuk pengantaran kurir";
              } else if (order.order_status === "pending_payment") {
                deliveryHeadline = deadlineStr
                  ? `Selesaikan pembayaran sebelum ${deadlineStr} WIB agar pesanan segera diproses`
                  : "Menunggu penyelesaian pembayaran Midtrans (verifikasi otomatis)";
              } else if (
                (order.order_status === "pending" || order.order_status === "paid") &&
                courierSummary &&
                !courierSummary.has_available
              ) {
                const prefix = order.order_status === "paid" ? "Pembayaran lunas" : "Pesanan COD diterima";
                deliveryHeadline =
                  courierSummary.on_delivery > 0
                    ? `${prefix} — menunggu kurir kembali dari pengantaran sebelumnya untuk segera di-ACC`
                    : `${prefix} — menunggu kurir standby di apotek untuk proses ACC`;
              } else if (order.order_status === "paid") {
                deliveryHeadline = "Pembayaran lunas — menunggu ACC dari Admin Apotek";
              } else {
                deliveryHeadline = "Pesanan COD diterima — menunggu ACC dari Admin Apotek";
              }

              const shiftLabel = batchInfo
                ? `Shift ${batchInfo.batch_number} • ${String(batchInfo.start_time || "").replace(":", ".")}–${String(batchInfo.end_time || "").replace(":", ".")} WIB`
                : shipping?.preferred_shift
                ? `Shift ${shipping.preferred_shift}`
                : null;

              const deliveryAddress = order.shipping_address || shipping?.shipping_address || "";
              const canCancel =
                (order.order_status === "pending" || order.order_status === "pending_payment") &&
                order.payment_status !== "paid";
              const canPayMidtrans =
                !payInfo.isCod &&
                (order.order_status === "pending" || order.order_status === "pending_payment") &&
                order.payment_status !== "paid" &&
                Boolean(payment?.qr_string);

              return (
                <article key={order.id} className={`uo-card ${closed ? "is-closed" : ""}`}>
                  {/* Card Top Row: Nota, Date, Payment Method & Primary Status */}
                  <div className="uo-card-head">
                    <div className="uo-card-meta">
                      <span className="uo-nota">Nota #{order.id}</span>
                      <span className="uo-meta-sep" aria-hidden="true">•</span>
                      <span className="uo-date">{formatOrderDate(order.createdAt)}</span>
                      <span className="uo-meta-sep" aria-hidden="true">•</span>
                      <span className="uo-pay-method">{payInfo.label}</span>
                    </div>
                    <span className={`uo-status-pill is-${statusMeta.tone}`}>
                      <StatusIcon size={13} strokeWidth={1.75} />
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>

                  {/* Stepper for Active & Completed Orders */}
                  {!closed && stepIndex >= 0 && (
                    <div className="uo-stepper" aria-label="Tahap pesanan">
                      {[
                        order.order_status === "pending_payment" ? "Menunggu bayar" : "Pesanan masuk",
                        "Disiapkan",
                        "Diantar kurir",
                        "Selesai",
                      ].map((stepLabel, idx) => {
                        const isDone = idx < stepIndex || order.order_status === "completed";
                        const isCurrent = idx === stepIndex && order.order_status !== "completed";
                        return (
                          <div
                            key={stepLabel}
                            className={`uo-step ${isDone ? "is-done" : ""} ${isCurrent ? "is-current" : ""}`}
                          >
                            <div className="uo-step-track">
                              <span className="uo-step-dot" />
                              {idx < 3 && <span className="uo-step-line" />}
                            </div>
                            <span className="uo-step-label">{stepLabel}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Card Body: Left Items + Delivery Info, Right Receipt Summary */}
                  <div className="uo-card-body">
                    <div className="uo-body-main">
                      {/* Ordered Items */}
                      <div className="uo-items">
                        {items.map((item, idx) => {
                          const lineSubtotal =
                            item.subtotal ||
                            (item.price_at_purchase || item.Medicine?.price || 0) * item.quantity;
                          return (
                            <div key={idx} className="uo-item-row">
                              <div className="uo-item-left">
                                <span className="uo-item-qty">{item.quantity}x</span>
                                <span className="uo-item-name">
                                  {item.medicine_name || item.Medicine?.name || "Obat"}
                                </span>
                              </div>
                              <span className="uo-item-price">{formatRupiah(lineSubtotal)}</span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Honest Delivery / Closed Status Box */}
                      <div className={`uo-info-box ${closed ? "is-muted" : ""}`}>
                        <div className="uo-info-headline">
                          {closed ? (
                            <AlertCircle size={15} strokeWidth={1.5} className="uo-info-icon is-red" />
                          ) : (
                            <Truck size={15} strokeWidth={1.5} className="uo-info-icon" />
                          )}
                          <span>{deliveryHeadline}</span>
                        </div>

                        {!closed && (
                          <div className="uo-info-details">
                            {shiftLabel && <span className="uo-shift-tag">{shiftLabel}</span>}
                            {deliveryAddress && (
                              <div className="uo-address-line">
                                <MapPin size={13} strokeWidth={1.5} />
                                <span>
                                  {deliveryAddress}
                                  {shipping?.distance ? ` (${shipping.distance} km)` : ""}
                                </span>
                              </div>
                            )}
                            {shipping?.proof_photo && (
                              <a
                                href={shipping.proof_photo}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="uo-proof-link"
                              >
                                Lihat foto bukti pengantaran
                                <ExternalLink size={12} strokeWidth={1.5} />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right Receipt Summary */}
                    <div className="uo-cost-box">
                      <div className="uo-cost-row">
                        <span>Subtotal obat</span>
                        <span className="uo-num">{formatRupiah(itemsSubtotal)}</span>
                      </div>
                      <div className="uo-cost-row">
                        <span>Ongkos kirim</span>
                        <span className="uo-num">
                          {shippingCost === 0 ? "Gratis" : formatRupiah(shippingCost)}
                        </span>
                      </div>
                      <div className="uo-cost-total">
                        <span>Total tagihan</span>
                        <span className="uo-total-val">{formatRupiah(totalPayment)}</span>
                      </div>
                      <div className={`uo-pay-state is-${payStatusMeta.tone}`}>
                        {payStatusMeta.label}
                      </div>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="uo-card-foot">
                    <button
                      type="button"
                      className="uo-secondary-btn is-sm"
                      onClick={() => printOrderReceipt(order, payInfo.label)}
                    >
                      <Printer size={14} strokeWidth={1.5} />
                      <span>Cetak nota</span>
                    </button>

                    <div className="uo-foot-right">
                      {canCancel && (
                        <button
                          type="button"
                          className="uo-danger-btn is-sm"
                          disabled={cancellingId === order.id}
                          onClick={() => handleCancelOrder(order.id)}
                        >
                          <XCircle size={14} strokeWidth={1.5} />
                          <span>{cancellingId === order.id ? "Membatalkan" : "Batalkan"}</span>
                        </button>
                      )}

                      {canPayMidtrans &&
                        (payment.qr_string.includes("simulated-order-") ? (
                          <button
                            type="button"
                            className="uo-primary-btn is-sm"
                            onClick={() => setSimOrder(order)}
                          >
                            <CreditCard size={14} strokeWidth={1.5} />
                            <span>Bayar sekarang</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="uo-secondary-btn is-sm"
                              disabled={verifyingId === order.id}
                              onClick={() => handleVerifyMidtrans(order.id, false)}
                              title="Sinkronkan status pembayaran langsung dari Midtrans API"
                            >
                              <RefreshCw size={13} strokeWidth={1.5} />
                              <span>{verifyingId === order.id ? "Mengecek" : "Cek status bayar"}</span>
                            </button>
                            <a
                              href={payment.qr_string}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="uo-primary-btn is-sm"
                            >
                              <CreditCard size={14} strokeWidth={1.5} />
                              <span>Bayar sekarang</span>
                              <ExternalLink size={12} strokeWidth={1.5} />
                            </a>
                          </>
                        ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <SimulatedMidtransModal
        isOpen={Boolean(simOrder)}
        onClose={() => setSimOrder(null)}
        orderId={simOrder?.id}
        amount={simOrder?.total_payment}
        paymentDeadline={simOrder?.payment_deadline}
        onSuccess={async (res) => {
          setVerifyFeedback({
            type: "success",
            text: res?.message || "Pembayaran berhasil dikonfirmasi LUNAS.",
          });
          await fetchOrders(true);
        }}
      />
    </>
  );
};
