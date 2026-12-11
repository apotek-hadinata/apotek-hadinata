import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { useDialog } from "../context/DialogContext";
import { printOrderReceipt } from "../utils/printReceipt";
import { getPaymentMethodInfo } from "../utils/paymentLabel";
import { formatOrderCode } from "../utils/orderCode";
import { SimulatedMidtransModal } from "../components/SimulatedMidtransModal";
import { SelectDropdown } from "../components/SelectDropdown";
import {
  Package,
  Clock,
  CheckCircle2,
  Truck,
  AlertCircle,
  CreditCard,
  ExternalLink,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Receipt,
  Printer,
  MapPin,
  XCircle,
  ShoppingBag,
  Copy,
  Check,
} from "lucide-react";

const isClosedOrder = (status) => ["expired", "cancelled", "rejected"].includes(status);

const getOrderStatusMeta = (orderStatus, isCod = false) => {
  switch (orderStatus) {
    case "pending_payment":
      return { label: "Menunggu pembayaran", tone: "amber", icon: Clock };
    case "pending":
      return {
        label: isCod ? "Menunggu konfirmasi" : "Menunggu pembayaran",
        tone: "amber",
        icon: Clock,
      };
    case "paid":
      return { label: "Lunas • Menunggu konfirmasi", tone: "teal", icon: CheckCircle2 };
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
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);
  const [simOrder, setSimOrder] = useState(null);
  const [copiedCode, setCopiedCode] = useState("");
  const [verifyFeedback, setVerifyFeedback] = useState({ type: "", text: "" });

  const handleCopyOrderCode = async (e, code) => {
    if (e) e.stopPropagation();
    if (!code || code === "-") return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? "" : prev)), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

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

  const handleCancelOrder = async (orderId) => {
    const reason = await prompt({
      title: "Batalkan Pesanan?",
      message: "Pesanan akan dibatalkan. Tulis alasan (opsional).",
      defaultValue: "",
      placeholder: "Alasan pembatalan (opsional)",
      confirmText: "Ya, Batalkan",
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
        text: res?.message || "Pesanan dibatalkan.",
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
    const interval = setInterval(refreshSilent, 5000);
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
            Belum ada pesanan. Mulai belanja obat atau vitamin.
          </p>
          <button type="button" className="uo-primary-btn" onClick={onBackToCatalog}>
            <span>Lihat Produk</span>
            <ArrowRight size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    );
  }

  const buildOrderViewModel = (order) => {
    const items = order.items || order.OrderItems || [];
    const payment = (order.Payments && order.Payments[0]) || null;
    const payInfo = getPaymentMethodInfo(payment);
    const shipping = order.Shipping || null;
    const batchInfo = shipping?.deliveryBatch || shipping?.DeliveryBatch || null;
    const closed = isClosedOrder(order.order_status);

    const statusMeta = getOrderStatusMeta(order.order_status, payInfo.isCod);
    const payStatusMeta = getPaymentStatusMeta(order, payInfo.isCod);
    const stepIndex = getProgressStepIndex(order.order_status);

    const itemsSubtotal =
      Number(order.total_items_price) > 0
        ? Number(order.total_items_price)
        : items.reduce(
            (sum, it) =>
              sum + Number(it.subtotal || (it.price_at_purchase || it.Medicine?.price || 0) * it.quantity),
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
      deliveryHeadline = "Batas bayar habis · pesanan dibatalkan";
    } else if (order.order_status === "cancelled" || order.order_status === "rejected") {
      deliveryHeadline = "Pesanan dibatalkan";
    } else if (shipping?.shipping_status === "delivered" || order.order_status === "completed") {
      deliveryHeadline = shipping?.recipient_received_by
        ? `Diterima oleh ${shipping.recipient_received_by}`
        : "Pesanan selesai";
    } else if (shipping?.shipping_status === "shipping" || shipping?.shipping_status === "in_transit") {
      const courierLabel = shipping?.admin?.name
        ? `${shipping.admin.name}${shipping.admin.license_plate ? ` (${shipping.admin.license_plate})` : ""}`
        : "kurir apotek";
      deliveryHeadline = `Diantar oleh ${courierLabel}`;
    } else if (shipping?.shipping_status === "failed") {
      deliveryHeadline = `Pengantaran gagal${shipping.failure_reason ? `: ${shipping.failure_reason}` : ""}`;
    } else if (order.order_status === "processing" || order.order_status === "ready_to_ship") {
      deliveryHeadline = "Sedang disiapkan apotek";
    } else if (order.order_status === "pending_payment") {
      deliveryHeadline = deadlineStr
        ? `Bayar sebelum ${deadlineStr} WIB`
        : "Menunggu pembayaran";
    } else if (
      (order.order_status === "pending" || order.order_status === "paid") &&
      courierSummary &&
      !courierSummary.has_available
    ) {
      const prefix = order.order_status === "paid" ? "Lunas" : "COD diterima";
      deliveryHeadline =
        courierSummary.on_delivery > 0
          ? `${prefix} · menunggu kurir selesai antar`
          : `${prefix} · menunggu kurir`;
    } else if (order.order_status === "paid") {
      deliveryHeadline = "Lunas · menunggu konfirmasi apotek";
    } else {
      deliveryHeadline = "Menunggu konfirmasi apotek";
    }

    const shiftLabel = batchInfo?.start_time
      ? `${String(batchInfo.start_time).replace(":", ".")}–${String(batchInfo.end_time || "").replace(":", ".")} WIB`
      : shipping?.preferred_shift === 1
      ? "07.00–11.00 WIB"
      : shipping?.preferred_shift === 2
      ? "13.00–16.30 WIB"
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

    return {
      items,
      payment,
      payInfo,
      shipping,
      closed,
      statusMeta,
      payStatusMeta,
      stepIndex,
      itemsSubtotal,
      totalPayment,
      shippingCost,
      deliveryHeadline,
      shiftLabel,
      deliveryAddress,
      canCancel,
      canPayMidtrans,
    };
  };

  const selectedOrder = selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null;

  return (
    <>
      <div className="uo-page">
        {selectedOrder ? (
          /* =========================================================
             DETAIL PESANAN (GAYA SHOPEE — STEPPER GARIS-GARIS MUNCUL DI SINI)
             ========================================================= */
          (() => {
            const vm = buildOrderViewModel(selectedOrder);
            const StatusIcon = vm.statusMeta.icon;
            return (
              <div className="animate-fade-in">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "18px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-back-link is-icon-only"
                    onClick={() => setSelectedOrderId(null)}
                    aria-label="Kembali ke Pesanan Saya"
                    title="Kembali ke Pesanan Saya"
                  >
                    <ArrowLeft size={17} strokeWidth={1.8} />
                  </button>
                  <span className={`uo-status-pill is-${vm.statusMeta.tone}`}>
                    <StatusIcon size={13} strokeWidth={1.75} />
                    <span>{vm.statusMeta.label}</span>
                  </span>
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

                <article className={`uo-card ${vm.closed ? "is-closed" : ""}`}>
                  <div className="uo-card-head">
                    <div className="uo-card-meta">
                      <span
                        className="uo-order-code"
                        style={{
                          fontWeight: 700,
                          color: "#0f172a",
                          fontVariantNumeric: "tabular-nums",
                          letterSpacing: "0.01em",
                        }}
                      >
                        {formatOrderCode(selectedOrder)}
                      </span>
                      <span className="uo-meta-sep" aria-hidden="true">•</span>
                      <span className="uo-date">
                        {formatOrderDate(selectedOrder.createdAt)}
                      </span>
                      <span className="uo-meta-sep" aria-hidden="true">•</span>
                      <span className="uo-pay-method">{vm.payInfo.label}</span>
                    </div>
                    <button
                      type="button"
                      className="uo-secondary-btn is-sm"
                      onClick={(e) => handleCopyOrderCode(e, formatOrderCode(selectedOrder))}
                      title="Salin kode pesanan untuk ditanyakan ke admin"
                      style={{ padding: "4px 10px", fontSize: "0.76rem", gap: "5px" }}
                    >
                      {copiedCode === formatOrderCode(selectedOrder) ? (
                        <>
                          <Check size={13} strokeWidth={2} />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} strokeWidth={1.75} />
                          <span>Salin Kode</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Stepper Garis-Garis Pelacakan (Hanya di Detail Pesanan) */}
                  {!vm.closed && vm.stepIndex >= 0 && (
                    <div className="uo-stepper" aria-label="Tahap pesanan">
                      {[
                        selectedOrder.order_status === "pending_payment" ? "Menunggu bayar" : "Pesanan masuk",
                        "Disiapkan",
                        "Diantar kurir",
                        "Selesai",
                      ].map((stepLabel, idx) => {
                        const isDone = idx < vm.stepIndex || selectedOrder.order_status === "completed";
                        const isCurrent = idx === vm.stepIndex && selectedOrder.order_status !== "completed";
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

                  <div className="uo-card-body">
                    <div className="uo-body-main">
                      {/* Daftar Lengkap Item */}
                      <div className="uo-items">
                        {vm.items.map((item, idx) => {
                          const lineSubtotal =
                            item.subtotal ||
                            (item.price_at_purchase || item.Medicine?.price || 0) * item.quantity;
                          return (
                            <div key={idx} className="uo-item-row">
                              <div className="uo-item-left">
                                <span className="uo-item-qty">{item.quantity}x</span>
                                <span className="uo-item-name">
                                  {item.medicine_name || item.Medicine?.name || "Produk"}
                                </span>
                              </div>
                              <span className="uo-item-price">{formatRupiah(lineSubtotal)}</span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Informasi Pengantaran & Alamat */}
                      <div className={`uo-info-box ${vm.closed ? "is-muted" : ""}`}>
                        <div className="uo-info-headline">
                          {vm.closed ? (
                            <AlertCircle size={15} strokeWidth={1.5} className="uo-info-icon is-red" />
                          ) : (
                            <Truck size={15} strokeWidth={1.5} className="uo-info-icon" />
                          )}
                          <span>{vm.deliveryHeadline}</span>
                        </div>

                        {!vm.closed && (
                          <div className="uo-info-details">
                            {vm.shiftLabel && <span className="uo-shift-tag">{vm.shiftLabel}</span>}
                            {vm.deliveryAddress && (
                              <div className="uo-address-line">
                                <MapPin size={13} strokeWidth={1.5} />
                                <span>
                                  {vm.deliveryAddress}
                                  {vm.shipping?.distance ? ` (${vm.shipping.distance} km)` : ""}
                                </span>
                              </div>
                            )}
                            {vm.shipping?.proof_photo && (
                              <a
                                href={vm.shipping.proof_photo}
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

                    {/* Rincian Biaya */}
                    <div className="uo-cost-box">
                      <div className="uo-cost-row">
                        <span>Subtotal</span>
                        <span className="uo-num">{formatRupiah(vm.itemsSubtotal)}</span>
                      </div>
                      <div className="uo-cost-row">
                        <span>Ongkos kirim</span>
                        <span className="uo-num">
                          {vm.shippingCost === 0 ? "Gratis" : formatRupiah(vm.shippingCost)}
                        </span>
                      </div>
                      <div className="uo-cost-total">
                        <span>Total</span>
                        <span className="uo-total-val">{formatRupiah(vm.totalPayment)}</span>
                      </div>
                      <div className={`uo-pay-state is-${vm.payStatusMeta.tone}`}>
                        {vm.payStatusMeta.label}
                      </div>
                    </div>
                  </div>

                  {/* Aksi Detail Pesanan */}
                  <div className="uo-card-foot">
                    <button
                      type="button"
                      className="uo-secondary-btn is-sm"
                      onClick={() => printOrderReceipt(selectedOrder, vm.payInfo.label)}
                    >
                      <Printer size={14} strokeWidth={1.5} />
                      <span>Cetak nota</span>
                    </button>

                    <div className="uo-foot-right">
                      {vm.canCancel && (
                        <button
                          type="button"
                          className="uo-danger-btn is-sm"
                          disabled={cancellingId === selectedOrder.id}
                          onClick={() => handleCancelOrder(selectedOrder.id)}
                        >
                          <XCircle size={14} strokeWidth={1.5} />
                          <span>{cancellingId === selectedOrder.id ? "Membatalkan" : "Batalkan"}</span>
                        </button>
                      )}

                      {vm.canPayMidtrans &&
                        (vm.payment.qr_string.includes("simulated-order-") ? (
                          <button
                            type="button"
                            className="uo-primary-btn is-sm"
                            onClick={() => setSimOrder(selectedOrder)}
                          >
                            <CreditCard size={14} strokeWidth={1.5} />
                            <span>Bayar sekarang</span>
                          </button>
                        ) : (
                          <a
                            href={vm.payment.qr_string}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="uo-primary-btn is-sm"
                          >
                            <CreditCard size={14} strokeWidth={1.5} />
                            <span>Bayar sekarang</span>
                            <ExternalLink size={12} strokeWidth={1.5} />
                          </a>
                        ))}
                    </div>
                  </div>
                </article>
              </div>
            );
          })()
        ) : (
          /* =========================================================
             DAFTAR PESANAN RINGKAS (GAYA SHOPEE — TANPA HASHTAG & TANPA STEPPER)
             ========================================================= */
          <>
            <header className="uo-header">
              <div>
                <h1 className="uo-title">Pesanan Saya</h1>
                <p className="uo-subtitle">Daftar dan status pesanan Anda</p>
              </div>
              <div className="uo-header-actions">
                <button type="button" className="uo-primary-btn" onClick={onBackToCatalog}>
                  <ShoppingBag size={15} strokeWidth={1.8} />
                  <span>Beli Obat</span>
                </button>
              </div>
            </header>

            <div className="uo-mobile-toolbar">
              <SelectDropdown
                className="form-select uo-mobile-status-select"
                value={statusTab}
                onChange={(e) => setStatusTab(e.target.value)}
                aria-label="Filter status pesanan"
              >
                <option value="all">Semua ({counts.all})</option>
                <option value="active">Berlangsung ({counts.active})</option>
                <option value="completed">Selesai ({counts.completed})</option>
                <option value="closed">Dibatalkan ({counts.closed})</option>
              </SelectDropdown>
              <button type="button" className="uo-primary-btn uo-mobile-shop-btn" onClick={onBackToCatalog}>
                <ShoppingBag size={14} strokeWidth={1.8} />
                <span>Beli Obat</span>
              </button>
            </div>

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
                <p className="uo-empty-desc">Belum ada pesanan di kategori ini</p>
              </div>
            ) : (
              <div className="uo-list">
                {filteredOrders.map((order) => {
                  const vm = buildOrderViewModel(order);
                  const StatusIcon = vm.statusMeta.icon;
                  const firstItem = vm.items[0];
                  const extraItemsCount = Math.max(0, vm.items.length - 1);

                  return (
                    <article
                      key={order.id}
                      className={`uo-card ${vm.closed ? "is-closed" : ""}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => setSelectedOrderId(order.id)}
                    >
                      <div className="uo-card-head">
                        <div className="uo-card-meta">
                          <span
                            className="uo-order-code"
                            style={{
                              fontWeight: 700,
                              color: "#0f172a",
                              fontVariantNumeric: "tabular-nums",
                              letterSpacing: "0.01em",
                            }}
                          >
                            {formatOrderCode(order)}
                          </span>
                          <span className="uo-meta-sep" aria-hidden="true">•</span>
                          <span className="uo-date">
                            {formatOrderDate(order.createdAt)}
                          </span>
                          <span className="uo-meta-sep" aria-hidden="true">•</span>
                          <span className="uo-pay-method">{vm.payInfo.label}</span>
                        </div>
                        <span className={`uo-status-pill is-${vm.statusMeta.tone}`}>
                          <StatusIcon size={13} strokeWidth={1.75} />
                          <span>{vm.statusMeta.label}</span>
                        </span>
                      </div>

                      <div className="uo-card-summary">
                        <div style={{ minWidth: 0, flex: "1 1 200px" }}>
                          {firstItem && (
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                              <span className="uo-item-qty">{firstItem.quantity}x</span>
                              <span className="uo-item-name" style={{ fontWeight: 600, color: "#0f172a" }}>
                                {firstItem.medicine_name || firstItem.Medicine?.name || "Produk"}
                              </span>
                            </div>
                          )}
                          {extraItemsCount > 0 && (
                            <div style={{ fontSize: "0.78rem", color: "#64748b", marginLeft: "34px" }}>
                              +{extraItemsCount} produk lainnya
                            </div>
                          )}
                        </div>

                        <div className="uo-card-total">
                          <span className="uo-card-total-label">Total Pesanan</span>
                          <span className="uo-total-val" style={{ fontSize: "1rem" }}>
                            {formatRupiah(vm.totalPayment)}
                          </span>
                        </div>
                      </div>

                      <div className="uo-card-foot" onClick={(e) => e.stopPropagation()}>
                        <span className="uo-foot-total-mobile">{formatRupiah(vm.totalPayment)}</span>

                        <div className="uo-foot-actions">
                          {vm.canPayMidtrans &&
                            (vm.payment.qr_string.includes("simulated-order-") ? (
                              <button
                                type="button"
                                className="uo-primary-btn is-sm"
                                onClick={() => setSimOrder(order)}
                              >
                                <CreditCard size={14} strokeWidth={1.5} />
                                <span>Bayar</span>
                              </button>
                            ) : (
                              <a
                                href={vm.payment.qr_string}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="uo-primary-btn is-sm"
                              >
                                <CreditCard size={14} strokeWidth={1.5} />
                                <span>Bayar</span>
                                <ExternalLink size={12} strokeWidth={1.5} />
                              </a>
                            ))}

                          <button
                            type="button"
                            className="uo-secondary-btn is-sm uo-detail-btn"
                            onClick={() => setSelectedOrderId(order.id)}
                          >
                            <span>Detail</span>
                            <ChevronRight size={14} strokeWidth={1.75} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <SimulatedMidtransModal
        isOpen={Boolean(simOrder)}
        onClose={() => setSimOrder(null)}
        orderId={simOrder?.id}
        amount={simOrder?.total_payment}
        paymentDeadline={simOrder?.payment_deadline}
        initialChannel={
          getPaymentMethodInfo((simOrder?.Payments && simOrder.Payments[0]) || null).simChannel ||
          "QRIS"
        }
        onSuccess={async (res) => {
          setVerifyFeedback({
            type: "success",
            text: res?.message || "Pembayaran berhasil dikonfirmasi.",
          });
          await fetchOrders(true);
        }}
      />
    </>
  );
};
