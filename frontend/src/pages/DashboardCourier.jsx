import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import { getPaymentMethodInfo } from "../utils/paymentLabel";
import { formatOrderCode } from "../utils/orderCode";
import { Pagination } from "../components/Pagination";
import { paginateList } from "../utils/paginate";
import { sanitizePersonName } from "../utils/inputSanitizers";
import {
  Truck,
  Package,
  MapPin,
  Phone,
  CheckCircle2,
  Clock,
  ExternalLink,
  Navigation,
  XCircle,
  Banknote,
  X,
  Search,
  Image as ImageIcon,
} from "lucide-react";

const toLocalDateKey = (value) => {
  const dt = value instanceof Date ? value : new Date(value || 0);
  if (Number.isNaN(dt.getTime())) return "";
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

const checkIsCod = (order) => {
  const payment = (order?.Payments && order.Payments[0]) || null;
  return getPaymentMethodInfo(payment).isCod;
};

const formatWhatsAppUrl = (phone, recipientName, orderCode) => {
  if (!phone || phone === "-") return null;
  let digits = String(phone).replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    digits = `62${digits.slice(1)}`;
  }
  const text = encodeURIComponent(
    `Halo ${recipientName || "Kak"}, saya kurir Apotek Hadinata sedang mengantarkan paket pesanan ${orderCode}.`
  );
  return `https://wa.me/${digits}?text=${text}`;
};

const getOrderStatusBadge = (orderStatus, shippingStatus) => {
  if (shippingStatus === "failed") {
    return {
      label: "Gagal Antar",
      style: { background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca" },
    };
  }
  if (shippingStatus === "delivered" || orderStatus === "completed") {
    return {
      label: "Terkirim",
      style: { background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" },
    };
  }
  if (shippingStatus === "shipping" || shippingStatus === "in_transit" || orderStatus === "shipping") {
    return {
      label: "Sedang Diantar",
      style: { background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe" },
    };
  }
  if (orderStatus === "ready_to_ship") {
    return {
      label: "Siap Diantar",
      style: { background: "#f0fdfa", color: "#0f766e", border: "1px solid #99f6e4" },
    };
  }
  if (orderStatus === "processing") {
    return {
      label: "Disiapkan Apotek",
      style: { background: "#fffbeb", color: "#b45309", border: "1px solid #fde68a" },
    };
  }
  return {
    label: orderStatus || "Menunggu",
    style: { background: "#f1f5f9", color: "#475569", border: "1px solid #cbd5e1" },
  };
};

const getPaymentBadge = (order, isCod) => {
  const payment = (order?.Payments && order.Payments[0]) || null;
  const info = getPaymentMethodInfo(payment);
  if (order?.payment_status === "paid") {
    return {
      label: isCod ? "COD Lunas" : `${info.label} • Lunas`,
      style: { background: "#f8fafc", color: "#334155", border: "1px solid rgba(15,23,42,0.1)" },
    };
  }
  if (isCod) {
    return {
      label: `Tagih COD Rp ${(order?.total_payment || 0).toLocaleString("id-ID")}`,
      style: { background: "#fffbeb", color: "#b45309", border: "1px solid #fde68a" },
    };
  }
  return {
    label: "Belum Bayar",
    style: { background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca" },
  };
};

const buildGoogleMapsUrl = (ship) => {
  const addr = ship.shipping_address || ship.Order?.shipping_address || "";
  if (addr) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
  }
  if (ship.latitude && ship.longitude) {
    return `https://www.google.com/maps/search/?api=1&query=${ship.latitude},${ship.longitude}`;
  }
  return "https://www.google.com/maps";
};

const formatDateShort = (isoStr) => {
  if (!isoStr) return "-";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const DashboardCourier = ({ activeNavTab, onSelectNavTab }) => {
  const { user } = useAuth();
  const { confirm, showToast } = useDialog();
  const [activeTab, setActiveTab] = useState("jobs"); // 'jobs' | 'active' | 'history'
  const [courierStatus, setCourierStatus] = useState(user?.courier_status || "offline");
  const [waves, setWaves] = useState([]);
  const [availableJobs, setAvailableJobs] = useState([]);
  const [selectedJobIds, setSelectedJobIds] = useState([]);
  const [myShipments, setMyShipments] = useState([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySearch, setHistorySearch] = useState("");
  const [historyPeriod, setHistoryPeriod] = useState("all"); // 'all' | 'today' | '7d' | '30d' | 'custom'
  const [historyDate, setHistoryDate] = useState("");
  const [historyStatus, setHistoryStatus] = useState("all"); // 'all' | 'delivered' | 'failed'
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Delivery / Failure Modal State
  const [proofModal, setProofModal] = useState({
    open: false,
    ship: null,
    status: "delivered",
    recipient_received_by: "",
    failure_reason: "",
    proof_photo: "",
    uploading: false,
  });

  useEffect(() => {
    if (activeNavTab === "courier_jobs") {
      setActiveTab("jobs");
    } else if (activeNavTab === "courier_active") {
      setActiveTab("active");
    }
  }, [activeNavTab]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    if (onSelectNavTab) {
      onSelectNavTab(tab === "jobs" ? "courier_jobs" : "courier_active");
    }
  };

  const loadData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [jobsRes, shipRes] = await Promise.allSettled([
        api.getAvailableJobs(),
        api.getMyShipments(),
      ]);

      if (jobsRes.status === "fulfilled" && jobsRes.value) {
        if (jobsRes.value.courier_status) {
          setCourierStatus(jobsRes.value.courier_status);
        }
        setWaves(Array.isArray(jobsRes.value.waves) ? jobsRes.value.waves : []);
        setAvailableJobs(Array.isArray(jobsRes.value.data) ? jobsRes.value.data : []);
      }
      if (shipRes.status === "fulfilled" && shipRes.value?.data) {
        setMyShipments(shipRes.value.data);
      }
    } catch (err) {
      console.error("Gagal mengambil data kurir:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData(true), 15000);
    return () => clearInterval(interval);
  }, []);

  const handleChangeCourierStatus = async (nextStatus) => {
    if (nextStatus === courierStatus) return;
    const labels = {
      offline: "Offline / Istirahat",
      available: "Standby di Apotek",
      on_delivery: "Sedang di Jalan",
    };
    try {
      setActionLoading(true);
      await api.updateCourierStatus(nextStatus);
      setCourierStatus(nextStatus);
      setMessage(`Status kehadiran diperbarui menjadi ${labels[nextStatus] || nextStatus}.`);
      await loadData(true);
      setTimeout(() => setMessage(""), 3500);
    } catch (err) {
      showToast(err.message || "Gagal memperbarui status kehadiran kurir", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleClaimWave = async (batchId) => {
    const ok = await confirm({
      title: "Ambil Antrean Tugas Shift?",
      message:
        "Semua paket siap antar pada shift ini akan langsung ditugaskan ke Anda.",
      confirmText: "Ya, Ambil Tugas",
      variant: "primary",
    });
    if (!ok) return;
    try {
      setActionLoading(true);
      const res = await api.claimDeliveryWave(batchId);
      setMessage(res?.message || "Seluruh paket Shift berhasil diambil.");
      await loadData();
      switchTab("active");
      setTimeout(() => setMessage(""), 4000);
    } catch (err) {
      showToast(err.message || "Gagal mengambil tugas pengantaran Shift", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handlePickup = async (shippingId) => {
    try {
      setActionLoading(true);
      await api.pickupShipping(shippingId);
      const remainingReady = availableJobs.filter(
        (j) => j.id !== shippingId && j.Order?.order_status === "ready_to_ship"
      ).length;
      setSelectedJobIds((prev) => prev.filter((id) => id !== shippingId));
      await loadData();
      if (remainingReady === 0) {
        setMessage("Tugas pengiriman berhasil diambil. Paket siap diantarkan.");
        switchTab("active");
      } else {
        setMessage(
          `Paket berhasil diambil. Masih ada ${remainingReady} paket siap antar lain yang bisa Anda ambil sekalian.`
        );
      }
      setTimeout(() => setMessage(""), 4000);
    } catch (err) {
      showToast(err.message || "Gagal mengambil tugas pengiriman", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handlePickupMultiple = async (idsToPickup) => {
    const uniqueIds = [...new Set(idsToPickup)].filter(Boolean);
    if (uniqueIds.length === 0) return;
    try {
      setActionLoading(true);
      let successCount = 0;
      let lastError = "";
      for (const shippingId of uniqueIds) {
        try {
          await api.pickupShipping(shippingId);
          successCount += 1;
        } catch (err) {
          lastError = err.message || "Sebagian paket gagal diambil.";
        }
      }
      setSelectedJobIds([]);
      await loadData();
      if (successCount > 0) {
        setMessage(
          `${successCount} paket berhasil diambil sekaligus dan masuk ke daftar Sedang Diantar.`
        );
        switchTab("active");
        setTimeout(() => setMessage(""), 4500);
      }
      if (lastError && successCount < uniqueIds.length) {
        showToast(lastError, "warning");
      }
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSelectJob = (jobId) => {
    setSelectedJobIds((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId]
    );
  };

  const openProofModal = (ship, targetStatus) => {
    const ord = ship.Order || {};
    const defaultName = ord.recipient_name || ord.customer?.name || ord.User?.name || "";
    setProofModal({
      open: true,
      ship,
      status: targetStatus,
      recipient_received_by: targetStatus === "delivered" ? defaultName : "",
      failure_reason: targetStatus === "failed" ? "Pelanggan tidak berada di lokasi" : "",
      proof_photo: "",
      uploading: false,
    });
  };

  const handleUploadProofFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setProofModal((prev) => ({ ...prev, uploading: true }));
      const res = await api.uploadDeliveryProof(file);
      if (res?.imageUrl) {
        setProofModal((prev) => ({ ...prev, proof_photo: res.imageUrl }));
      }
    } catch (err) {
      showToast(err.message || "Gagal mengunggah foto bukti", "error");
    } finally {
      setProofModal((prev) => ({ ...prev, uploading: false }));
      e.target.value = "";
    }
  };

  const handleSubmitProofModal = async (e) => {
    e.preventDefault();
    const { ship, status, recipient_received_by, failure_reason, proof_photo } = proofModal;
    if (!ship) return;
    if (status === "delivered" && !recipient_received_by.trim()) {
      showToast("Nama penerima barang wajib diisi.", "warning");
      return;
    }
    if (status === "delivered" && !proof_photo) {
      showToast("Foto bukti serah terima wajib diunggah terlebih dahulu.", "warning");
      return;
    }
    if (status === "failed" && !failure_reason.trim()) {
      showToast("Alasan gagal kirim wajib diisi.", "warning");
      return;
    }

    try {
      setActionLoading(true);
      const res = await api.updateShippingStatus(ship.id, status, {
        failure_reason: status === "failed" ? failure_reason.trim() : undefined,
        recipient_received_by: status === "delivered" ? recipient_received_by.trim() : undefined,
        proof_photo: proof_photo || undefined,
      });
      setProofModal((prev) => ({ ...prev, open: false }));
      if (res?.courier_status) {
        setCourierStatus(res.courier_status);
      }
      const shipOrderCode = formatOrderCode(ship.Order || ship.order_id, ship.createdAt);
      setMessage(
        res?.message ||
          (status === "delivered"
            ? `Pengantaran ${shipOrderCode} selesai & nota digital dikirim via WhatsApp.`
            : `Pengantaran ${shipOrderCode} dicatat gagal. Kembalikan paket ke Admin di apotek.`)
      );
      await loadData();
      setActiveTab("history");
      setTimeout(() => setMessage(""), 5500);
    } catch (err) {
      showToast(err.message || "Gagal memperbarui status pengiriman", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const activeDeliveries = myShipments
    .filter(
      (s) => s.shipping_status === "shipping" || s.shipping_status === "in_transit" || s.shipping_status === "assigned"
    )
    .sort((a, b) => (a.route_order || 999) - (b.route_order || 999));

  const todayKey = toLocalDateKey(new Date());

  const historyDeliveries = myShipments.filter(
    (s) => s.shipping_status === "delivered" || s.shipping_status === "failed"
  );

  const filteredHistoryDeliveries = historyDeliveries.filter((ship) => {
    if (historyStatus !== "all" && ship.shipping_status !== historyStatus) return false;

    const rawTime = ship.delivered_at || ship.updatedAt || ship.createdAt;
    const itemDateKey = toLocalDateKey(rawTime);
    if (historyPeriod === "today" && itemDateKey !== todayKey) return false;
    if (historyPeriod === "custom" && historyDate && itemDateKey !== historyDate) return false;
    if (historyPeriod === "7d" || historyPeriod === "30d") {
      const daysBack = historyPeriod === "7d" ? 6 : 29;
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - daysBack);
      const itemMs = new Date(rawTime || 0).getTime();
      if (Number.isNaN(itemMs) || itemMs < d.getTime()) return false;
    }

    const q = historySearch.trim().toLowerCase();
    if (q) {
      const ord = ship.Order || {};
      const orderCode = formatOrderCode(ord.id ? ord : ship.order_id, ord.createdAt || ship.createdAt).toLowerCase();
      const recipient = String(ord.recipient_name || ord.customer?.name || ord.User?.name || "").toLowerCase();
      const receivedBy = String(ship.recipient_received_by || "").toLowerCase();
      const address = String(ship.shipping_address || ord.shipping_address || "").toLowerCase();
      if (!orderCode.includes(q) && !recipient.includes(q) && !receivedBy.includes(q) && !address.includes(q)) {
        return false;
      }
    }

    return true;
  });

  const paginatedHistory = paginateList(filteredHistoryDeliveries, historyPage, 15);
  const isReturningToPharmacy = courierStatus === "on_delivery" && activeDeliveries.length === 0;

  const readyAvailableCount = availableJobs.filter(
    (j) => j.Order?.order_status === "ready_to_ship"
  ).length;
  const preparingAvailableCount = Math.max(0, availableJobs.length - readyAvailableCount);

  const activeCodTotal = activeDeliveries.reduce((sum, s) => {
    const ord = s.Order || {};
    if (checkIsCod(ord) && ord.payment_status !== "paid") {
      return sum + Number(ord.total_payment || 0);
    }
    return sum;
  }, 0);

  const todayDelivered = historyDeliveries.filter(
    (s) => s.shipping_status === "delivered" && toLocalDateKey(s.delivered_at || s.updatedAt || 0) === todayKey
  );

  const todayCodCollected = todayDelivered.reduce((sum, s) => {
    const ord = s.Order || {};
    return checkIsCod(ord) ? sum + Number(ord.total_payment || 0) : sum;
  }, 0);

  return (
    <div className="cr-page animate-fade-in">
      {/* Header & Status Control */}
      <header className="cr-header">
        <h1 className="cr-title">
          {activeTab === "jobs"
            ? "Tugas Tersedia"
            : activeTab === "active"
            ? "Sedang Diantar"
            : "Riwayat Antar"}
        </h1>

        <div className="cr-header-actions">
          {activeDeliveries.length > 0 ? (
            <span className="cr-status-pill is-delivering">
              <span className="cr-status-dot" />
              Sedang di Jalan · {activeDeliveries.length} paket
            </span>
          ) : isReturningToPharmacy ? (
            <span className="cr-status-pill is-returning">
              <span className="cr-status-dot" />
              Kembali ke Apotek
            </span>
          ) : (
            <div className="cr-status-switch" role="group" aria-label="Status kehadiran kurir">
              <button
                type="button"
                className={`cr-switch-btn ${courierStatus === "available" ? "is-active is-standby" : ""}`}
                disabled={actionLoading}
                onClick={() => handleChangeCourierStatus("available")}
              >
                <span className="cr-switch-dot" />
                Standby di Apotek
              </button>
              <button
                type="button"
                className={`cr-switch-btn ${courierStatus === "offline" ? "is-active" : ""}`}
                disabled={actionLoading}
                onClick={() => handleChangeCourierStatus("offline")}
              >
                Offline
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 3 Tab Kartu Ringkas (sekaligus navigasi Tugas / Diantar / Riwayat) */}
      <div className="cr-kpi-grid" role="tablist" aria-label="Menu pengantaran kurir">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "jobs"}
          className={`cr-kpi-card ${activeTab === "jobs" ? "is-selected" : ""}`}
          onClick={() => switchTab("jobs")}
        >
          <div className="cr-kpi-label">
            <span>Tugas Tersedia</span>
            <Clock size={15} strokeWidth={1.6} />
          </div>
          <div className={`cr-kpi-value ${availableJobs.length > 0 ? "is-accent" : ""}`}>
            {availableJobs.length}
          </div>
          <div className="cr-kpi-meta">
            {preparingAvailableCount > 0
              ? `${readyAvailableCount} siap · ${preparingAvailableCount} dikemas`
              : readyAvailableCount > 0
              ? "Paket siap dijemput"
              : "Belum ada paket siap"}
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "active"}
          className={`cr-kpi-card ${activeTab === "active" ? "is-selected" : ""}`}
          onClick={() => switchTab("active")}
        >
          <div className="cr-kpi-label">
            <span>Sedang Diantar</span>
            <Truck size={15} strokeWidth={1.6} />
          </div>
          <div className={`cr-kpi-value ${activeDeliveries.length > 0 ? "is-blue" : ""}`}>
            {activeDeliveries.length}
          </div>
          <div className="cr-kpi-meta">
            {activeCodTotal > 0
              ? `Tagih COD Rp ${activeCodTotal.toLocaleString("id-ID")}`
              : activeDeliveries.length > 0
              ? "Semua non-COD / lunas"
              : "Tidak ada paket di jalan"}
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          className={`cr-kpi-card ${activeTab === "history" ? "is-selected" : ""}`}
          onClick={() => setActiveTab("history")}
        >
          <div className="cr-kpi-label">
            <span>Riwayat Antar</span>
            <CheckCircle2 size={15} strokeWidth={1.6} />
          </div>
          <div className="cr-kpi-value">{historyDeliveries.length}</div>
          <div className="cr-kpi-meta">
            {todayCodCollected > 0
              ? `${todayDelivered.length} hari ini · COD Rp ${todayCodCollected.toLocaleString("id-ID")}`
              : `${todayDelivered.length} selesai hari ini`}
          </div>
        </button>
      </div>

      {/* Single Return-to-Pharmacy Action Banner */}
      {isReturningToPharmacy && (
        <div className="cr-return-banner animate-fade-in">
          <div className="cr-return-info">
            <div className="cr-return-icon">
              <Navigation size={17} />
            </div>
            <div>
              <div className="cr-return-title">Semua paket selesai diantar</div>
              <div className="cr-return-desc">
                Tekan tombol di samping setelah tiba kembali di apotek.
              </div>
            </div>
          </div>
          <div className="cr-return-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={actionLoading}
              onClick={() => handleChangeCourierStatus("available")}
            >
              <CheckCircle2 size={14} /> Tiba di Apotek
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={actionLoading}
              onClick={() => handleChangeCourierStatus("offline")}
            >
              Istirahat
            </button>
          </div>
        </div>
      )}

      {message && (
        <div className="alert alert-success animate-fade-in" style={{ marginBottom: "16px" }}>
          <CheckCircle2 size={16} />
          <span>{message}</span>
        </div>
      )}

      {loading ? (
        <div className="cr-empty-card">
          <div className="spinner" style={{ margin: "0 auto 12px" }} />
          <p className="cr-empty-desc">Memuat daftar pengantaran...</p>
        </div>
      ) : activeTab === "jobs" ? (
        /* TAB 1: TUGAS TERSEDIA */
        <div>
          {waves.length > 0 && (
            <div className="cr-wave-grid">
              {waves.map((wave) => {
                const waveStatusMap = {
                  collecting: { label: "Mengumpulkan", cls: "badge-admin" },
                  ready: { label: "Siap Diantar", cls: "badge-user" },
                  waiting_courier: { label: "Menunggu Kurir", cls: "badge-danger" },
                  dispatching: { label: "Sedang Dikirim", cls: "badge-kurir" },
                };
                const st = waveStatusMap[wave.status] || { label: wave.status, cls: "badge-kurir" };
                const waveShippings = Array.isArray(wave.shippings) ? wave.shippings : [];
                const readyCount =
                  typeof wave.ready_count === "number"
                    ? wave.ready_count
                    : waveShippings.filter((s) => s.Order?.order_status === "ready_to_ship").length;
                const preparingCount =
                  typeof wave.preparing_count === "number"
                    ? wave.preparing_count
                    : waveShippings.filter((s) => s.Order?.order_status === "processing").length;
                const canClaimWave = !actionLoading && readyCount > 0 && courierStatus !== "offline";

                return (
                  <div key={wave.id} className="cr-wave-card">
                    <div className="cr-card-top">
                      <div>
                        <div className="cr-card-id">
                          Shift {wave.batch_number} ({wave.start_time}–{wave.end_time})
                        </div>
                        <div className="cr-card-sub">
                          {wave.delivery_date} · Siap antar <strong>{readyCount}</strong>
                          {preparingCount > 0 ? ` · Disiapkan ${preparingCount}` : ""} · Kapasitas {waveShippings.length}/{wave.capacity}
                        </div>
                      </div>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${canClaimWave ? "btn-primary" : "btn-secondary"}`}
                      disabled={!canClaimWave}
                      onClick={() => handleClaimWave(wave.id)}
                    >
                      {readyCount === 0 ? (
                        <>
                          <Clock size={14} /> Menunggu Apotek Siapkan Paket
                        </>
                      ) : courierStatus === "offline" ? (
                        <>
                          <Clock size={14} /> Aktifkan Standby di Apotek
                        </>
                      ) : (
                        <>
                          <Truck size={14} /> Ambil Semua Siap Antar ({readyCount})
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {availableJobs.length === 0 ? (
            <div className="cr-empty-card">
              <div className="cr-empty-icon">
                <CheckCircle2 size={22} />
              </div>
              <h3 className="cr-empty-title">Belum ada tugas baru</h3>
              <p className="cr-empty-desc">
                Pesanan siap kirim akan muncul otomatis di sini.
              </p>
            </div>
          ) : (
            <>
              {(() => {
                const readyJobs = availableJobs.filter((j) => j.Order?.order_status === "ready_to_ship");
                const readyIds = readyJobs.map((j) => j.id);
                const validSelected = selectedJobIds.filter((id) => readyIds.includes(id));
                const allReadySelected = readyIds.length > 0 && validSelected.length === readyIds.length;
                if (readyJobs.length === 0) return null;
                return (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      flexWrap: "wrap",
                      padding: "12px 16px",
                      marginBottom: "14px",
                      borderRadius: "12px",
                      background: "#ffffff",
                      border: "1px solid rgba(15, 23, 42, 0.09)",
                    }}
                  >
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "8px",
                        fontSize: "0.84rem",
                        fontWeight: 600,
                        color: "#0f172a",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={allReadySelected}
                        onChange={(e) => setSelectedJobIds(e.target.checked ? readyIds : [])}
                      />
                      <span>
                        Pilih semua siap antar ({readyJobs.length} paket)
                      </span>
                    </label>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {validSelected.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={actionLoading || courierStatus === "offline"}
                          onClick={() => handlePickupMultiple(validSelected)}
                        >
                          <Truck size={14} /> Ambil Terpilih ({validSelected.length})
                        </button>
                      )}
                      {readyJobs.length > 1 && validSelected.length === 0 && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={actionLoading || courierStatus === "offline"}
                          onClick={() => handlePickupMultiple(readyIds)}
                        >
                          <Truck size={14} /> Ambil Semua Siap Antar ({readyJobs.length})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="cr-card-grid">
                {availableJobs.map((job) => {
                  const ord = job.Order || {};
                  const orderCode = formatOrderCode(ord.id ? ord : job.order_id, ord.createdAt || job.createdAt);
                  const recipientName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
                  const recipientPhone = ord.recipient_phone || ord.customer?.phone || ord.User?.phone || "-";
                  const isCod = checkIsCod(ord);
                  const items = ord.items || ord.OrderItems || [];
                  const waUrl = formatWhatsAppUrl(recipientPhone, recipientName, orderCode);
                  const batch = job.deliveryBatch || job.DeliveryBatch || null;
                  const isReadyToShip = ord.order_status === "ready_to_ship";
                  const todayLocal = (() => {
                    const d = new Date();
                    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                  })();
                  const scheduledDate = batch?.delivery_date || job.delivery_date || "";
                  const isFutureSchedule = Boolean(scheduledDate && scheduledDate > todayLocal);
                  const orderBadge = getOrderStatusBadge(ord.order_status, job.shipping_status);
                  const paymentBadge = getPaymentBadge(ord, isCod);
                  const canPickup = !actionLoading && isReadyToShip && courierStatus !== "offline" && !isFutureSchedule;
                  const isSelected = selectedJobIds.includes(job.id);

                  return (
                    <article
                      key={job.id}
                      className="cr-card"
                      style={
                        isSelected
                          ? { borderColor: "var(--color-primary)", background: "#f7fdfc" }
                          : undefined
                      }
                    >
                      <div className="cr-card-top">
                        <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                          {isReadyToShip && !isFutureSchedule && (
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${orderCode}`}
                              checked={isSelected}
                              onChange={() => toggleSelectJob(job.id)}
                              style={{ marginTop: "3px", cursor: "pointer" }}
                            />
                          )}
                          <div>
                            <div className="cr-card-id">{orderCode}</div>
                            <div className="cr-card-sub">
                              Urutan {job.route_order || 1}
                              {batch ? ` · Shift ${batch.batch_number}` : ""}
                              {job.distance > 0 ? ` · ${job.distance} km` : ""}
                            </div>
                          </div>
                        </div>
                        <div className="cr-badges">
                          <span className="badge" style={orderBadge.style}>{orderBadge.label}</span>
                          <span className="badge" style={paymentBadge.style}>{paymentBadge.label}</span>
                        </div>
                      </div>

                      <div className="cr-card-body">
                        <div className="cr-recipient-row">
                          <div className="cr-recipient-name">
                            <span>{recipientName}</span>
                            <span className="cr-dot">·</span>
                            <span className="is-num" style={{ color: "#475569", fontWeight: 500 }}>
                              {recipientPhone}
                            </span>
                          </div>
                          {waUrl && (
                            <a href={waUrl} target="_blank" rel="noopener noreferrer" className="cr-wa-link">
                              WhatsApp <ExternalLink size={11} />
                            </a>
                          )}
                        </div>

                        <div className="cr-address-row">
                          <MapPin size={14} style={{ flexShrink: 0, marginTop: "3px", color: "#64748b" }} />
                          <span>{job.shipping_address || ord.shipping_address || "Alamat tercatat di pesanan"}</span>
                        </div>

                        {items.length > 0 && (
                          <div className="cr-items-box">
                            {items.map((it) => `${it.quantity}× ${it.medicine_name || it.Medicine?.name || "Produk"}`).join(" · ")}
                          </div>
                        )}
                      </div>

                      <div className="cr-card-foot">
                        <button
                          type="button"
                          className={`btn btn-sm btn-block ${canPickup ? "btn-primary" : "btn-secondary"}`}
                          disabled={!canPickup}
                          onClick={() => handlePickup(job.id)}
                        >
                          {!isReadyToShip ? (
                            <>
                              <Clock size={14} /> Menunggu Apotek Siapkan Paket
                            </>
                          ) : isFutureSchedule ? (
                            <>
                              <Clock size={14} /> Dijadwalkan tgl {scheduledDate}
                            </>
                          ) : courierStatus === "offline" ? (
                            <>
                              <Clock size={14} /> Aktifkan Standby di Apotek
                            </>
                          ) : (
                            <>
                              <Truck size={14} /> Ambil Tugas Pengantaran
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : activeTab === "active" ? (
        /* TAB 2: SEDANG DIANTAR */
        <div>
          {activeDeliveries.length === 0 ? (
            <div className="cr-empty-card">
              <div className="cr-empty-icon">
                <Package size={22} />
              </div>
              <h3 className="cr-empty-title">Tidak ada paket diantar</h3>
              <p className="cr-empty-desc">
                Ambil paket dari tab Tugas Tersedia.
              </p>
            </div>
          ) : (
            <div className="cr-card-grid">
              {[...activeDeliveries]
                .sort((a, b) => (a.route_order || 999) - (b.route_order || 999) || (a.distance || 999) - (b.distance || 999) || a.id - b.id)
                .map((ship, idx) => {
                const ord = ship.Order || {};
                const orderCode = formatOrderCode(ord.id ? ord : ship.order_id, ord.createdAt || ship.createdAt);
                const recipientName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
                const recipientPhone = ord.recipient_phone || ord.customer?.phone || ord.User?.phone || "-";
                const isCod = checkIsCod(ord);
                const waUrl = formatWhatsAppUrl(recipientPhone, recipientName, orderCode);
                const mapsUrl = buildGoogleMapsUrl(ship);
                const batch = ship.deliveryBatch || ship.DeliveryBatch || null;
                const items = ord.items || ord.OrderItems || [];
                const orderBadge = getOrderStatusBadge(ord.order_status, ship.shipping_status);
                const paymentBadge = getPaymentBadge(ord, isCod);

                return (
                  <article key={ship.id} className="cr-card is-active-delivery">
                    <div className="cr-card-top">
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <span className="cr-stop-badge" title={`Urutan antar ke-${idx + 1}`}>
                          {idx + 1}
                        </span>
                        <div>
                          <div className="cr-card-id">{orderCode}</div>
                          <div className="cr-card-sub">
                            Urutan {idx + 1}
                            {ship.distance ? ` · ${ship.distance} km` : ""}
                            {batch ? ` · Shift ${batch.batch_number}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="cr-badges">
                        <span className="badge" style={orderBadge.style}>{orderBadge.label}</span>
                        <span className="badge" style={paymentBadge.style}>{paymentBadge.label}</span>
                      </div>
                    </div>

                    {isCod && ord.payment_status !== "paid" && (
                      <div className="cr-cod-strip">
                        <Banknote size={15} />
                        <span>
                          Tagih Tunai COD: <strong>Rp {(ord.total_payment || 0).toLocaleString("id-ID")}</strong>
                        </span>
                      </div>
                    )}

                    <div className="cr-card-body">
                      <div className="cr-recipient-row">
                        <div className="cr-recipient-name">
                          <span>{recipientName}</span>
                          <span className="cr-dot">·</span>
                          <span className="is-num" style={{ color: "#475569", fontWeight: 500 }}>
                            {recipientPhone}
                          </span>
                        </div>
                      </div>

                      <div className="cr-address-row">
                        <MapPin size={14} style={{ flexShrink: 0, marginTop: "3px", color: "#64748b" }} />
                        <span>{ship.shipping_address || ord.shipping_address}</span>
                      </div>

                      {items.length > 0 && (
                        <div className="cr-items-box">
                          {items.map((it) => `${it.quantity}× ${it.medicine_name || it.Medicine?.name || "Produk"}`).join(" · ")}
                        </div>
                      )}
                    </div>

                    <div className="cr-card-foot">
                      <div className="cr-action-row">
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                          style={{ flex: 1 }}
                        >
                          <Navigation size={14} /> Google Maps
                        </a>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-secondary btn-sm"
                            style={{ flex: 1 }}
                          >
                            <Phone size={14} /> WhatsApp
                          </a>
                        )}
                      </div>
                      <div className="cr-action-row" style={{ marginTop: "8px" }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => openProofModal(ship, "delivered")}
                          disabled={actionLoading}
                        >
                          <CheckCircle2 size={15} />
                          {isCod && ord.payment_status !== "paid" ? "Terima COD & Selesai" : "Selesaikan Pengantaran"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => openProofModal(ship, "failed")}
                          disabled={actionLoading}
                        >
                          <XCircle size={14} /> Gagal
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* TAB 3: RIWAYAT ANTAR */
        <div>
          {historyDeliveries.length === 0 ? (
            <div className="cr-empty-card">
              <div className="cr-empty-icon">
                <Package size={22} />
              </div>
              <h3 className="cr-empty-title">Belum ada riwayat</h3>
              <p className="cr-empty-desc">
                Paket selesai akan tercatat di sini.
              </p>
            </div>
          ) : (
            <>
              <div className="cr-history-toolbar">
                <div className="cr-history-toolbar-top">
                  <div className="cr-history-search-wrap">
                    <Search size={15} className="cr-history-search-icon" aria-hidden="true" />
                    <input
                      type="text"
                      className="cr-history-search-input"
                      placeholder="Cari kode HDN, nama penerima, atau alamat..."
                      value={historySearch}
                      onChange={(e) => {
                        setHistorySearch(e.target.value);
                        setHistoryPage(1);
                      }}
                    />
                    {historySearch && (
                      <button
                        type="button"
                        className="cr-history-clear-btn"
                        aria-label="Hapus pencarian"
                        onClick={() => {
                          setHistorySearch("");
                          setHistoryPage(1);
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <div className="cr-history-pills" role="group" aria-label="Filter status pengantaran">
                    {[
                      { id: "all", label: "Semua" },
                      { id: "delivered", label: "Terkirim" },
                      { id: "failed", label: "Gagal" },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={`cr-history-pill ${historyStatus === st.id ? "is-active" : ""}`}
                        onClick={() => {
                          setHistoryStatus(st.id);
                          setHistoryPage(1);
                        }}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cr-history-toolbar-bottom">
                  <div className="cr-history-pills" role="group" aria-label="Filter periode pengantaran">
                    {[
                      { id: "all", label: "Semua Waktu" },
                      { id: "today", label: "Hari Ini" },
                      { id: "7d", label: "7 Hari" },
                      { id: "30d", label: "30 Hari" },
                    ].map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        className={`cr-history-pill ${historyPeriod === pr.id ? "is-active" : ""}`}
                        onClick={() => {
                          setHistoryPeriod(pr.id);
                          if (pr.id !== "custom") setHistoryDate("");
                          setHistoryPage(1);
                        }}
                      >
                        {pr.label}
                      </button>
                    ))}
                    <input
                      type="date"
                      className={`cr-history-date-input ${historyPeriod === "custom" ? "is-active" : ""}`}
                      aria-label="Pilih tanggal spesifik"
                      value={historyDate}
                      max={todayKey}
                      onChange={(e) => {
                        const val = e.target.value;
                        setHistoryDate(val);
                        setHistoryPeriod(val ? "custom" : "all");
                        setHistoryPage(1);
                      }}
                    />
                  </div>
                  <span className="cr-history-count">
                    {filteredHistoryDeliveries.length} dari {historyDeliveries.length} paket
                  </span>
                </div>
              </div>

              {filteredHistoryDeliveries.length === 0 ? (
                <div className="cr-empty-card">
                  <div className="cr-empty-icon">
                    <Search size={20} />
                  </div>
                  <h3 className="cr-empty-title">Riwayat tidak ditemukan</h3>
                  <p className="cr-empty-desc">
                    Coba ubah kata kunci pencarian, status, atau rentang tanggal.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: "12px" }}
                    onClick={() => {
                      setHistorySearch("");
                      setHistoryPeriod("all");
                      setHistoryDate("");
                      setHistoryStatus("all");
                      setHistoryPage(1);
                    }}
                  >
                    Reset Filter
                  </button>
                </div>
              ) : (
                <>
                  <div className="cr-history-list">
                {paginatedHistory.items.map((ship) => {
                  const isDelivered = ship.shipping_status === "delivered";
                  const ord = ship.Order || {};
                  const orderCode = formatOrderCode(ord.id ? ord : ship.order_id, ord.createdAt || ship.createdAt);
                  const isCod = checkIsCod(ord);
                  const recipientName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
                  const orderBadge = getOrderStatusBadge(ord.order_status, ship.shipping_status);
                  const paymentBadge = getPaymentBadge(ord, isCod);
                  const receivedByDifferent =
                    ship.recipient_received_by &&
                    ship.recipient_received_by.trim().toLowerCase() !== recipientName.trim().toLowerCase();

                  return (
                    <article key={ship.id} className="cr-history-card">
                      <div className="cr-card-top">
                        <div>
                          <div className="cr-card-id">{orderCode}</div>
                          <div className="cr-card-sub">
                            {formatDateShort(ship.delivered_at || ship.updatedAt)}
                          </div>
                        </div>
                        <div className="cr-badges">
                          <span className="badge" style={orderBadge.style}>{orderBadge.label}</span>
                          <span className="badge" style={paymentBadge.style}>{paymentBadge.label}</span>
                        </div>
                      </div>

                      <div className="cr-history-body">
                        <div className="cr-recipient-name">
                          {recipientName}
                          {receivedByDifferent && (
                            <span style={{ fontWeight: 400, color: "#64748b", fontSize: "0.78rem" }}>
                              {" "}· Diterima oleh {ship.recipient_received_by}
                            </span>
                          )}
                        </div>
                        <div className="cr-address-row">
                          <MapPin size={13} style={{ flexShrink: 0, marginTop: "3px", color: "#94a3b8" }} />
                          <span>{ship.shipping_address || ord.shipping_address}</span>
                        </div>

                        {ship.failure_reason && !isDelivered && (
                          <div className="cr-fail-note">
                            Alasan: {ship.failure_reason}{" "}
                            {ship.return_confirmed_at
                              ? "· Paket kembali dikonfirmasi Admin"
                              : "· Menunggu konfirmasi Admin di apotek"}
                          </div>
                        )}
                      </div>

                      {ship.proof_photo && (
                        <div className="cr-history-foot">
                          <a
                            href={ship.proof_photo}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="cr-proof-link"
                          >
                            <ImageIcon size={13} />
                            <span>Lihat Foto Bukti</span>
                            <ExternalLink size={11} />
                          </a>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {paginatedHistory.totalItems > 15 && (
                <div style={{ marginTop: "14px", borderRadius: "12px", overflow: "hidden", border: "1px solid rgba(15, 23, 42, 0.08)" }}>
                  <Pagination
                    page={paginatedHistory.page}
                    totalItems={paginatedHistory.totalItems}
                    pageSize={15}
                    onPageChange={setHistoryPage}
                    itemLabel="riwayat"
                  />
                </div>
              )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION BAR (khusus layar HP <= 640px agar mudah 1 tangan) */}
      <nav className="cr-mobile-bottom-nav" aria-label="Navigasi Kurir">
        <button
          type="button"
          className={`cr-bottom-nav-btn ${activeTab === "jobs" ? "is-active" : ""}`}
          onClick={() => switchTab("jobs")}
        >
          <span className="cr-bottom-icon-wrap">
            <Clock size={19} strokeWidth={1.8} />
            {availableJobs.length > 0 && (
              <span className="cr-bottom-badge">{availableJobs.length}</span>
            )}
          </span>
          <span>Tugas</span>
        </button>

        <button
          type="button"
          className={`cr-bottom-nav-btn ${activeTab === "active" ? "is-active" : ""}`}
          onClick={() => switchTab("active")}
        >
          <span className="cr-bottom-icon-wrap">
            <Truck size={19} strokeWidth={1.8} />
            {activeDeliveries.length > 0 && (
              <span className="cr-bottom-badge is-blue">{activeDeliveries.length}</span>
            )}
          </span>
          <span>Diantar</span>
        </button>

        <button
          type="button"
          className={`cr-bottom-nav-btn ${activeTab === "history" ? "is-active" : ""}`}
          onClick={() => setActiveTab("history")}
        >
          <span className="cr-bottom-icon-wrap">
            <CheckCircle2 size={19} strokeWidth={1.8} />
          </span>
          <span>Riwayat</span>
        </button>
      </nav>

      {/* MODAL BUKTI SERAH TERIMA / GAGAL KIRIM */}
      {proofModal.open && proofModal.ship && (
        <div className="modal-overlay" onClick={() => setProofModal((prev) => ({ ...prev, open: false }))}>
          <div className="modal-container" style={{ maxWidth: "460px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {proofModal.status === "delivered"
                  ? `Bukti Serah Terima ${formatOrderCode(proofModal.ship.Order || proofModal.ship.order_id, proofModal.ship.createdAt)}`
                  : `Laporan Gagal Antar ${formatOrderCode(proofModal.ship.Order || proofModal.ship.order_id, proofModal.ship.createdAt)}`}
              </h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setProofModal((prev) => ({ ...prev, open: false }))}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmitProofModal}>
              <div className="modal-body">
                {proofModal.status === "delivered" ? (
                  <>
                    <div className="form-group">
                      <label className="form-label">Nama Penerima Paket *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        className="form-input"
                        placeholder="Nama penerima"
                        value={proofModal.recipient_received_by}
                        onChange={(e) =>
                          setProofModal((prev) => ({
                            ...prev,
                            recipient_received_by: sanitizePersonName(e.target.value),
                          }))
                        }
                      />
                    </div>
                    {checkIsCod(proofModal.ship.Order) && proofModal.ship.Order?.payment_status !== "paid" && (
                      <div className="alert alert-info" style={{ fontSize: "0.82rem", marginBottom: "14px" }}>
                        <Banknote size={16} />
                        <span>
                          Pastikan uang COD <strong>Rp {Number(proofModal.ship.Order?.total_payment || 0).toLocaleString("id-ID")}</strong> sudah diterima.
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="form-group">
                      <label className="form-label">Alasan Gagal Pengantaran *</label>
                      <textarea
                        rows={2}
                        required
                        className="form-textarea"
                        placeholder="Alasan gagal antar"
                        value={proofModal.failure_reason}
                        onChange={(e) =>
                          setProofModal((prev) => ({ ...prev, failure_reason: e.target.value }))
                        }
                      />
                    </div>
                    <div className="alert alert-warning" style={{ fontSize: "0.82rem", marginBottom: "14px" }}>
                      <span>Serahkan kembali paket gagal antar ke Admin Apotek.</span>
                    </div>
                  </>
                )}

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {proofModal.status === "delivered" ? "Foto Bukti Serah Terima *" : "Foto Lokasi (Opsional)"}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    required={proofModal.status === "delivered" && !proofModal.proof_photo}
                    className="form-input"
                    disabled={proofModal.uploading}
                    onChange={handleUploadProofFile}
                  />
                  {proofModal.status === "delivered" && !proofModal.proof_photo && !proofModal.uploading && (
                    <div style={{ fontSize: "0.74rem", color: "#b45309", marginTop: "6px" }}>
                      Unggah foto bukti serah terima terlebih dahulu.
                    </div>
                  )}
                  {proofModal.uploading && (
                    <div style={{ fontSize: "0.75rem", color: "#0f766e", marginTop: "6px" }}>
                      Mengunggah foto...
                    </div>
                  )}
                  {proofModal.proof_photo && (
                    <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "10px" }}>
                      <img
                        src={proofModal.proof_photo}
                        alt="Preview bukti"
                        style={{
                          width: "56px",
                          height: "56px",
                          objectFit: "cover",
                          borderRadius: "8px",
                          border: "1px solid rgba(15, 23, 42, 0.1)",
                        }}
                      />
                      <span style={{ fontSize: "0.78rem", color: "#047857", fontWeight: 500 }}>
                        Foto bukti siap dikirim
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setProofModal((prev) => ({ ...prev, open: false }))}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`btn btn-sm ${proofModal.status === "delivered" ? "btn-primary" : "btn-danger"}`}
                  disabled={actionLoading || proofModal.uploading || (proofModal.status === "delivered" && !proofModal.proof_photo)}
                >
                  {actionLoading
                    ? "Menyimpan..."
                    : proofModal.status === "delivered"
                    ? "Konfirmasi Selesai"
                    : "Kirim Laporan Gagal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
