import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import {
  Truck,
  Package,
  MapPin,
  Phone,
  CheckCircle2,
  Clock,
  ExternalLink,
  Navigation,
  RefreshCw,
  XCircle,
  Banknote,
} from "lucide-react";

const checkIsCod = (order) => {
  const payment = (order?.Payments && order.Payments[0]) || null;
  if (!payment) return false;
  if (payment.transaction_reference?.startsWith("COD-")) return true;
  if (payment.raw_response) {
    try {
      return JSON.parse(payment.raw_response)?.method === "COD";
    } catch {
      return false;
    }
  }
  return false;
};

const formatWhatsAppUrl = (phone, recipientName, orderId) => {
  if (!phone || phone === "-") return null;
  let digits = String(phone).replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    digits = `62${digits.slice(1)}`;
  }
  const text = encodeURIComponent(
    `Halo ${recipientName || "Kak"}, saya kurir Apotek Hadinata sedang mengantarkan paket obat Pesanan #${orderId}.`
  );
  return `https://wa.me/${digits}?text=${text}`;
};

const getOrderStatusBadge = (orderStatus, shippingStatus) => {
  if (shippingStatus === "failed") {
    return {
      label: "Gagal Antar",
      style: { background: "#fee2e2", color: "#b91c1c", border: "1px solid #fecaca" },
    };
  }
  if (shippingStatus === "delivered" || orderStatus === "completed") {
    return {
      label: "Selesai • Terkirim",
      style: { background: "#dcfce7", color: "#15803d", border: "1px solid #bbf7d0" },
    };
  }
  if (shippingStatus === "shipping" || shippingStatus === "in_transit" || orderStatus === "shipping") {
    return {
      label: "Sedang Diantar",
      style: { background: "#dbeafe", color: "#1d4ed8", border: "1px solid #93c5fd" },
    };
  }
  if (orderStatus === "ready_to_ship") {
    return {
      label: "Siap Diantar",
      style: { background: "#dcfce7", color: "#0f766e", border: "1px solid #99f6e4" },
    };
  }
  if (orderStatus === "processing") {
    return {
      label: "Belum Siap • Disiapkan Admin",
      style: { background: "#fef3c7", color: "#b45309", border: "1px solid #fcd34d" },
    };
  }
  return {
    label: orderStatus || "Menunggu",
    style: { background: "#f1f5f9", color: "#475569", border: "1px solid #cbd5e1" },
  };
};

const getPaymentBadge = (order, isCod) => {
  if (order?.payment_status === "paid") {
    return {
      label: isCod ? "COD Lunas" : "Lunas Midtrans",
      style: { background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" },
    };
  }
  if (isCod) {
    return {
      label: `COD • Tagih Rp ${(order?.total_payment || 0).toLocaleString("id-ID")}`,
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

export const DashboardCourier = ({ activeNavTab, onSelectNavTab }) => {
  const { user } = useAuth();
  const { confirm, showToast } = useDialog();
  // 3 tabs matching PRD Modul 5: 'jobs' | 'active' | 'history'
  const [activeTab, setActiveTab] = useState("jobs");
  const [courierStatus, setCourierStatus] = useState(user?.courier_status || "offline");
  const [waves, setWaves] = useState([]);
  const [availableJobs, setAvailableJobs] = useState([]);
  const [myShipments, setMyShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState("");

  // Delivery / Failure Modal State (AD-K03)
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
      setMessage(`Status kehadiran diperbarui menjadi: ${labels[nextStatus] || nextStatus}`);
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
      message: "Seluruh paket pada antrean Shift ini akan ditugaskan kepada Anda dan status berubah menjadi Sedang di Jalan.",
      confirmText: "Ya, Ambil Tugas",
      variant: "primary",
    });
    if (!ok) return;
    try {
      setActionLoading(true);
      const res = await api.claimDeliveryWave(batchId);
      setMessage(res?.message || "Seluruh paket tugas Shift berhasil diambil! Status kurir menjadi Sedang di Jalan.");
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
      setMessage("Tugas pengiriman berhasil diambil! Paket siap diantarkan.");
      await loadData();
      switchTab("active");
      setTimeout(() => setMessage(""), 3500);
    } catch (err) {
      showToast(err.message || "Gagal mengambil tugas pengiriman", "error");
    } finally {
      setActionLoading(false);
    }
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
      setMessage(
        res?.message ||
          (status === "delivered"
            ? `Pengantaran #${ship.order_id} selesai & nota digital dikirim via WhatsApp!`
            : `Pengantaran #${ship.order_id} dicatat gagal. Kembalikan paket & setoran COD ke Admin di apotek.`)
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
  const historyDeliveries = myShipments.filter(
    (s) => s.shipping_status === "delivered" || s.shipping_status === "failed"
  );
  const isReturningToPharmacy = courierStatus === "on_delivery" && activeDeliveries.length === 0;

  return (
    <div className="animate-fade-in">
      <div className="dashboard-header">
        <div className="dashboard-title-group">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <h1>Portal Kurir Internal</h1>
            <span className="badge badge-kurir">Logistik Apotek</span>
          </div>
          <p>
            Halo, <strong>{user?.name}</strong>. Kelola penjemputan obat di apotek dan antarkan langsung ke alamat pelanggan.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          {(courierStatus === "on_delivery" || activeDeliveries.length > 0) && (
            <span
              className="badge"
              style={
                isReturningToPharmacy
                  ? {
                      background: "#fef3c7",
                      color: "#b45309",
                      border: "1px solid #fcd34d",
                      padding: "6px 10px",
                    }
                  : {
                      background: "#dbeafe",
                      color: "#1d4ed8",
                      border: "1px solid #93c5fd",
                      padding: "6px 10px",
                    }
              }
              title={
                isReturningToPharmacy
                  ? "Semua paket selesai — klik 'Saya Sudah Tiba di Apotek' setibanya kembali di apotek"
                  : "Status otomatis aktif saat membawa paket pengantaran"
              }
            >
              <Truck size={13} />{" "}
              {isReturningToPharmacy
                ? "Kembali ke Apotek"
                : `Sedang di Jalan (${activeDeliveries.length} paket)`}
            </span>
          )}
          <div style={{ display: "inline-flex", gap: "4px", background: "var(--color-bg)", padding: "4px", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
            {[
              { key: "offline", label: "Offline / Istirahat" },
              { key: "available", label: "Standby di Apotek" },
            ].map((st) => (
              <button
                key={st.key}
                type="button"
                className={`btn btn-sm ${courierStatus === st.key ? "btn-primary" : "btn-secondary"}`}
                onClick={() => handleChangeCourierStatus(st.key)}
                disabled={actionLoading || activeDeliveries.length > 0}
                title={
                  activeDeliveries.length > 0
                    ? "Selesaikan semua pengantaran aktif terlebih dahulu sebelum mengubah kehadiran"
                    : `Ubah status kehadiran menjadi ${st.label}`
                }
              >
                {st.label}
              </button>
            ))}
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => loadData()} disabled={loading}>
            <RefreshCw size={14} /> Segarkan Tugas
          </button>
        </div>
      </div>

      {isReturningToPharmacy && (
        <div
          className="alert alert-warning animate-fade-in"
          style={{
            marginBottom: "18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.86rem" }}>
            <Navigation size={17} />
            <span>
              <strong>Semua paket sudah selesai diantar — perjalanan kembali ke apotek.</strong>{" "}
              Tekan tombol di samping setelah Anda tiba di apotek agar Admin dapat langsung ACC pesanan berikutnya.
            </span>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={actionLoading}
              onClick={() => handleChangeCourierStatus("available")}
            >
              <CheckCircle2 size={14} /> Saya Sudah Tiba di Apotek
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={actionLoading}
              onClick={() => handleChangeCourierStatus("offline")}
            >
              Offline / Istirahat
            </button>
          </div>
        </div>
      )}

      {message && (
        <div className="alert alert-success animate-fade-in" style={{ marginBottom: "20px" }}>
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}

      {/* 3 Sub-Tabs matching PRD Modul 5 */}
      <div className="auth-tabs" style={{ maxWidth: "600px", marginBottom: "24px" }}>
        <button
          className={`auth-tab-btn ${activeTab === "jobs" ? "active" : ""}`}
          onClick={() => switchTab("jobs")}
        >
          <Clock size={15} />
          Tugas Tersedia ({availableJobs.length})
        </button>
        <button
          className={`auth-tab-btn ${activeTab === "active" ? "active" : ""}`}
          onClick={() => switchTab("active")}
        >
          <Truck size={15} />
          Sedang Diantar ({activeDeliveries.length})
        </button>
        <button
          className={`auth-tab-btn ${activeTab === "history" ? "active" : ""}`}
          onClick={() => setActiveTab("history")}
        >
          <CheckCircle2 size={15} />
          Riwayat Antar ({historyDeliveries.length})
        </button>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: "48px 0", color: "var(--color-text-muted)" }}>
          <Truck size={36} style={{ margin: "0 auto 12px", color: "var(--color-secondary)" }} />
          <p>Memuat data tugas pengantaran...</p>
        </div>
      ) : activeTab === "jobs" ? (
        /* TAB 1: TUGAS TERSEDIA (ANTREAN SHIFT 1 / SHIFT 2 & URUTAN RUTE TERDEKAT) */
        <div>
          {waves.length > 0 && (
            <div style={{ marginBottom: "20px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))", gap: "12px" }}>
              {waves.map((wave) => {
                const waveStatusMap = {
                  collecting: { label: "Mengumpulkan Pesanan (Timer 30m)", cls: "badge-admin" },
                  ready: { label: "Siap Diantar Kurir", cls: "badge-user" },
                  waiting_courier: { label: "Menunggu Kurir Standby", cls: "badge-danger" },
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
                const canClaimWave = !actionLoading && readyCount > 0 && courierStatus === "available";

                return (
                  <div key={wave.id} className="card" style={{ borderLeft: "4px solid var(--color-primary)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", gap: "8px", flexWrap: "wrap" }}>
                      <strong>
                        Shift {wave.batch_number} ({wave.start_time}–{wave.end_time}) • Kloter #{wave.wave_number}
                      </strong>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--color-text-muted)", marginBottom: "10px" }}>
                      Tanggal: {wave.delivery_date} • Siap antar: <strong>{readyCount}</strong>
                      {preparingCount > 0 ? ` • Disiapkan Admin: ${preparingCount}` : ""} • Kapasitas: {waveShippings.length}/{wave.capacity}
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${canClaimWave ? "btn-primary" : "btn-secondary"}`}
                      disabled={!canClaimWave}
                      onClick={() => handleClaimWave(wave.id)}
                    >
                      {readyCount === 0 ? (
                        <>
                          <Clock size={14} /> Menunggu Admin Siapkan Obat
                        </>
                      ) : courierStatus !== "available" ? (
                        <>
                          <Clock size={14} /> Aktifkan Standby di Apotek
                        </>
                      ) : (
                        <>
                          <Truck size={14} /> Ambil Semua Paket Siap Antar ({readyCount})
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {availableJobs.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "48px 24px" }}>
              <CheckCircle2 size={40} color="var(--color-success)" style={{ margin: "0 auto 12px" }} />
              <h3>Belum Ada Tugas Antar Baru</h3>
              <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", marginTop: "4px" }}>
                Pesanan online akan muncul di sini sesuai jadwal Shift 1/2 setelah disetujui (ACC) oleh Admin.
              </p>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))", gap: "16px" }}>
              {availableJobs.map((job) => {
                const ord = job.Order || {};
                const recipientName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
                const recipientPhone = ord.recipient_phone || ord.customer?.phone || ord.User?.phone || "-";
                const isCod = checkIsCod(ord);
                const items = ord.items || ord.OrderItems || [];
                const waUrl = formatWhatsAppUrl(recipientPhone, recipientName, job.order_id);
                const batch = job.deliveryBatch || job.DeliveryBatch || null;
                const isReadyToShip = ord.order_status === "ready_to_ship";
                const orderBadge = getOrderStatusBadge(ord.order_status, job.shipping_status);
                const paymentBadge = getPaymentBadge(ord, isCod);
                const canPickup = !actionLoading && isReadyToShip && courierStatus === "available";

                return (
                  <div key={job.id} className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px", gap: "8px", flexWrap: "wrap" }}>
                      <div>
                        <span style={{ fontWeight: 800, fontSize: "1.05rem", color: "var(--color-text-main)" }}>
                          Pesanan #{job.order_id}
                        </span>
                        <div style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 700 }}>
                          Rute #{job.route_order || 1}
                          {batch ? ` • Shift ${batch.batch_number} Kloter #${batch.wave_number}` : ""}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                        <span className="badge" style={orderBadge.style}>
                          {isReadyToShip ? <Package size={12} /> : <Clock size={12} />} {orderBadge.label}
                        </span>
                        <span className="badge" style={paymentBadge.style}>
                          <Banknote size={12} /> {paymentBadge.label}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "0.875rem", marginBottom: "16px" }}>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                        <MapPin size={17} color="var(--color-danger)" style={{ flexShrink: 0, marginTop: "2px" }} />
                        <div>
                          <strong>Alamat Antar:</strong>
                          <div style={{ color: "var(--color-text-muted)" }}>
                            {job.shipping_address || ord.shipping_address || "Alamat tercatat di pesanan"}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <Phone size={15} color="var(--color-primary)" />
                          <span>
                            <strong>{recipientName}</strong> ({recipientPhone})
                          </span>
                        </div>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: "0.78rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "4px" }}
                          >
                            Chat WA <ExternalLink size={11} />
                          </a>
                        )}
                      </div>

                      {items.length > 0 && (
                        <div style={{ background: "var(--color-bg)", padding: "8px 10px", borderRadius: "var(--radius-sm)", fontSize: "0.8rem" }}>
                          <strong>Paket Obat ({items.length} jenis):</strong>{" "}
                          {items.map((it) => `${it.quantity}x ${it.medicine_name || it.Medicine?.name || "Obat"}`).join(", ")}
                        </div>
                      )}

                      {job.distance > 0 && (
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--color-text-muted)" }}>
                          <Navigation size={15} /> Estimasi Jarak: {job.distance} KM
                        </div>
                      )}
                    </div>

                    <button
                      className={`btn btn-block ${canPickup ? "btn-primary" : "btn-secondary"}`}
                      disabled={!canPickup}
                      onClick={() => handlePickup(job.id)}
                    >
                      {!isReadyToShip ? (
                        <>
                          <Clock size={16} /> Menunggu Admin Siapkan Obat
                        </>
                      ) : courierStatus !== "available" ? (
                        <>
                          <Clock size={16} /> Aktifkan Standby di Apotek
                        </>
                      ) : (
                        <>
                          <Truck size={16} /> Ambil Tugas Pengantaran Ini
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : activeTab === "active" ? (
        /* TAB 2: SEDANG DIANTAR */
        <div>
          {activeDeliveries.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "48px 24px" }}>
              <Package size={40} color="var(--color-text-muted)" style={{ margin: "0 auto 12px" }} />
              <h3>Tidak Ada Paket yang Sedang Diantar</h3>
              <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", marginTop: "4px" }}>
                Buka tab &ldquo;Tugas Tersedia&rdquo; untuk mengambil pesanan yang siap dikirim.
              </p>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "16px" }}>
              {activeDeliveries.map((ship) => {
                const ord = ship.Order || {};
                const recipientName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
                const recipientPhone = ord.recipient_phone || ord.customer?.phone || ord.User?.phone || "-";
                const isCod = checkIsCod(ord);
                const waUrl = formatWhatsAppUrl(recipientPhone, recipientName, ship.order_id);
                const mapsUrl = buildGoogleMapsUrl(ship);
                const batch = ship.deliveryBatch || ship.DeliveryBatch || null;
                const items = ord.items || ord.OrderItems || [];
                const orderBadge = getOrderStatusBadge(ord.order_status, ship.shipping_status);
                const paymentBadge = getPaymentBadge(ord, isCod);

                return (
                  <div key={ship.id} className="card" style={{ borderColor: "var(--color-primary)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px", gap: "8px", flexWrap: "wrap" }}>
                      <div>
                        <span style={{ fontWeight: 800, fontSize: "1.05rem" }}>Pesanan #{ship.order_id}</span>
                        {(ship.route_order || batch) && (
                          <div style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 700 }}>
                            {ship.route_order ? `Urutan Antar Terdekat: Rute #${ship.route_order}` : ""}
                            {ship.route_order && ship.distance ? ` (${ship.distance} KM)` : ""}
                            {batch ? `${ship.route_order ? " • " : ""}Shift ${batch.batch_number} Kloter #${batch.wave_number}` : ""}
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                        <span className="badge" style={orderBadge.style}>
                          <Truck size={12} /> {orderBadge.label}
                        </span>
                        <span className="badge" style={paymentBadge.style}>
                          <Banknote size={12} /> {paymentBadge.label}
                        </span>
                      </div>
                    </div>

                    {isCod && ord.payment_status !== "paid" && (
                      <div className="alert alert-info" style={{ padding: "8px 12px", marginBottom: "12px", fontSize: "0.82rem" }}>
                        <Banknote size={16} />
                        <span>
                          <strong>Tagih Tunai COD:</strong> Rp {(ord.total_payment || 0).toLocaleString("id-ID")}
                        </span>
                      </div>
                    )}

                    <div style={{ fontSize: "0.875rem", marginBottom: "16px", display: "flex", flexDirection: "column", gap: "6px" }}>
                      <div>
                        <strong>Penerima:</strong> {recipientName} ({recipientPhone})
                      </div>
                      <div style={{ color: "var(--color-text-muted)" }}>
                        <MapPin size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
                        {ship.shipping_address || ord.shipping_address}
                      </div>
                      {items.length > 0 && (
                        <div style={{ background: "var(--color-bg)", padding: "8px 10px", borderRadius: "var(--radius-sm)", fontSize: "0.8rem" }}>
                          <strong>Paket Obat ({items.length} jenis):</strong>{" "}
                          {items.map((it) => `${it.quantity}x ${it.medicine_name || it.Medicine?.name || "Obat"}`).join(", ")}
                        </div>
                      )}
                    </div>

                    {/* Navigation & Contact Quick Actions */}
                    <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ flex: 1 }}
                      >
                        <Navigation size={14} /> Buka Google Maps
                        <ExternalLink size={12} />
                      </a>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-outline-primary btn-sm"
                          style={{ flex: 1 }}
                        >
                          <Phone size={14} /> Hubungi WA
                        </a>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        className="btn btn-sm btn-primary"
                        style={{ flex: 1 }}
                        onClick={() => openProofModal(ship, "delivered")}
                        disabled={actionLoading}
                      >
                        <CheckCircle2 size={15} /> {isCod && ord.payment_status !== "paid" ? "Terima COD & Selesai" : "Selesaikan Pengantaran"}
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() => openProofModal(ship, "failed")}
                        disabled={actionLoading}
                      >
                        <XCircle size={15} /> Gagal
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* TAB 3: RIWAYAT ANTAR */
        <div>
          {historyDeliveries.length === 0 ? (
            <div className="card" style={{ textAlign: "center", padding: "48px 24px" }}>
              <Package size={40} color="var(--color-text-muted)" style={{ margin: "0 auto 12px" }} />
              <h3>Belum Ada Riwayat Pengantaran Selesai</h3>
              <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", marginTop: "4px" }}>
                Paket yang sudah tiba di tangan pelanggan akan direkap secara otomatis di tab ini.
              </p>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px" }}>
              {historyDeliveries.map((ship) => {
                const isDelivered = ship.shipping_status === "delivered";
                const ord = ship.Order || {};
                const isCod = checkIsCod(ord);
                const recipientName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";
                const orderBadge = getOrderStatusBadge(ord.order_status, ship.shipping_status);
                const paymentBadge = getPaymentBadge(ord, isCod);

                return (
                  <div key={ship.id} className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "10px", gap: "8px", flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 700, fontSize: "1rem" }}>Pesanan #{ship.order_id}</span>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                        <span className="badge" style={orderBadge.style}>
                          {orderBadge.label}
                        </span>
                        <span className="badge" style={paymentBadge.style}>
                          {paymentBadge.label}
                        </span>
                      </div>
                    </div>

                    <div style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                      <div style={{ color: "var(--color-text-main)", fontWeight: 600, marginBottom: "4px" }}>
                        Penerima: {recipientName}
                      </div>
                      <div>{ship.shipping_address || ord.shipping_address}</div>
                      {ship.delivered_at && (
                        <div style={{ marginTop: "6px", fontSize: "0.75rem", color: "var(--color-success)", fontWeight: 600 }}>
                          Diselesaikan pada {new Date(ship.delivered_at).toLocaleString("id-ID")}
                          {ship.recipient_received_by ? ` • Penerima: ${ship.recipient_received_by}` : ""}
                        </div>
                      )}
                      {ship.failure_reason && !isDelivered && (
                        <div style={{ marginTop: "4px", fontSize: "0.75rem", color: "var(--color-danger)" }}>
                          Alasan: {ship.failure_reason} {ship.return_confirmed_at ? "• Sudah dikonfirmasi kembali Admin" : "• Menunggu konfirmasi Admin di apotek"}
                        </div>
                      )}
                      {ship.proof_photo && (
                        <div style={{ marginTop: "4px", fontSize: "0.75rem" }}>
                          <a href={ship.proof_photo} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-primary)", fontWeight: 600 }}>
                            Lihat Foto Bukti &rarr;
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL BUKTI SERAH TERIMA / GAGAL KIRIM (AD-K03) */}
      {proofModal.open && proofModal.ship && (
        <div className="modal-overlay" onClick={() => setProofModal((prev) => ({ ...prev, open: false }))}>
          <div className="modal-container" style={{ maxWidth: "480px" }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ fontSize: "1.05rem" }}>
                {proofModal.status === "delivered"
                  ? `Bukti Serah Terima Pesanan #${proofModal.ship.order_id}`
                  : `Laporan Gagal Antar Pesanan #${proofModal.ship.order_id}`}
              </h3>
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
                        className="form-input"
                        placeholder="Nama penerima di lokasi tujuan"
                        value={proofModal.recipient_received_by}
                        onChange={(e) =>
                          setProofModal((prev) => ({ ...prev, recipient_received_by: e.target.value }))
                        }
                      />
                    </div>
                    {checkIsCod(proofModal.ship.Order) && proofModal.ship.Order?.payment_status !== "paid" && (
                      <div className="alert alert-info" style={{ fontSize: "0.8rem", marginBottom: "12px" }}>
                        <Banknote size={16} />
                        <span>
                          Pastikan uang pas COD sebesar <strong>Rp {Number(proofModal.ship.Order?.total_payment || 0).toLocaleString("id-ID")}</strong> telah diterima. Nota dikirim ke WhatsApp pelanggan.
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
                        placeholder="Contoh: Pelanggan tidak berada di rumah / alamat tidak ditemukan"
                        value={proofModal.failure_reason}
                        onChange={(e) =>
                          setProofModal((prev) => ({ ...prev, failure_reason: e.target.value }))
                        }
                      />
                    </div>
                    <div className="alert alert-warning" style={{ fontSize: "0.8rem", marginBottom: "12px" }}>
                      <span>Paket gagal antar &amp; setoran COD wajib diserahkan kembali ke Admin di Apotek Hadinata untuk konfirmasi stok FEFO.</span>
                    </div>
                  </>
                )}

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {proofModal.status === "delivered" ? "Foto Bukti Serah Terima (Opsional)" : "Foto Lokasi Gagal Antar (Opsional)"}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    className="form-input"
                    disabled={proofModal.uploading}
                    onChange={handleUploadProofFile}
                  />
                  {proofModal.uploading && (
                    <div style={{ fontSize: "0.75rem", color: "var(--color-primary)", marginTop: "4px" }}>
                      Mengunggah foto...
                    </div>
                  )}
                  {proofModal.proof_photo && (
                    <div style={{ fontSize: "0.75rem", color: "var(--color-success)", marginTop: "4px" }}>
                      Foto terunggah: {proofModal.proof_photo}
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
                  disabled={actionLoading || proofModal.uploading}
                >
                  {actionLoading
                    ? "Menyimpan..."
                    : proofModal.status === "delivered"
                    ? "Konfirmasi Selesai"
                    : "Laporkan Gagal Antar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
