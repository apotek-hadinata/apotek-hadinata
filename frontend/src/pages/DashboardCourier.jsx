import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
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
  // 3 tabs matching PRD Modul 5: 'jobs' | 'active' | 'history'
  const [activeTab, setActiveTab] = useState("jobs");
  const [courierStatus, setCourierStatus] = useState(user?.courier_status || "available");
  const [waves, setWaves] = useState([]);
  const [availableJobs, setAvailableJobs] = useState([]);
  const [myShipments, setMyShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState("");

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

  const loadData = async () => {
    try {
      setLoading(true);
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
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleCourierStatus = async () => {
    const nextStatus = courierStatus === "available" ? "on_delivery" : "available";
    const label = nextStatus === "available" ? "Sudah di Apotek" : "Sedang di Jalan";
    try {
      setActionLoading(true);
      await api.updateCourierStatus(nextStatus);
      setCourierStatus(nextStatus);
      setMessage(`Status kehadiran diperbarui menjadi: ${label}`);
      await loadData();
      setTimeout(() => setMessage(""), 3500);
    } catch (err) {
      alert(err.message || "Gagal memperbarui status kehadiran kurir");
    } finally {
      setActionLoading(false);
    }
  };

  const handleClaimWave = async (batchId) => {
    if (!window.confirm("Ambil seluruh paket pada gelombang pengantaran ini dan mulai keberangkatan?")) return;
    try {
      setActionLoading(true);
      const res = await api.claimDeliveryWave(batchId);
      setMessage(res?.message || "Seluruh paket gelombang berhasil diambil! Status kurir menjadi Sedang di Jalan.");
      await loadData();
      switchTab("active");
      setTimeout(() => setMessage(""), 4000);
    } catch (err) {
      alert(err.message || "Gagal mengambil gelombang pengantaran");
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
      alert(err.message || "Gagal mengambil tugas pengiriman");
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateStatus = async (ship, status) => {
    const isCod = checkIsCod(ship.Order);
    let failureReason = undefined;
    if (status === "delivered") {
      const codNotice =
        isCod && ship.Order?.payment_status !== "paid"
          ? `\n\nPENTING (COD): Pastikan Anda telah menerima uang tunai sebesar Rp ${Number(
              ship.Order?.total_payment || 0
            ).toLocaleString("id-ID")} sebelum menandai selesai.`
          : "";
      if (!window.confirm(`Konfirmasi Pesanan #${ship.order_id} sudah tiba & diserahkan ke pelanggan?${codNotice}`)) {
        return;
      }
    } else {
      const reasonInput = window.prompt(
        `Masukkan alasan gagal antar untuk Pesanan #${ship.order_id} (stok akan otomatis direstok FEFO):`,
        "Pelanggan tidak berada di lokasi"
      );
      if (reasonInput === null) return;
      failureReason = reasonInput.trim() || "Gagal pengantaran";
    }

    try {
      setActionLoading(true);
      await api.updateShippingStatus(ship.id, status, failureReason);
      setMessage(
        status === "delivered"
          ? `Pengantaran #${ship.order_id} selesai!`
          : `Pengantaran #${ship.order_id} ditandai gagal & stok obat otomatis dikembalikan ke apotek.`
      );
      await loadData();
      if (status === "delivered" || status === "failed") {
        setActiveTab("history");
      }
      setTimeout(() => setMessage(""), 3500);
    } catch (err) {
      alert(err.message || "Gagal memperbarui status pengiriman");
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
          <button
            className={`btn btn-sm ${courierStatus === "available" ? "btn-primary" : "btn-secondary"}`}
            onClick={handleToggleCourierStatus}
            disabled={actionLoading}
            title="Ubah status kehadiran kurir antara Sudah di Apotek dan Sedang di Jalan"
          >
            <Truck size={14} />
            {courierStatus === "available" ? "Status: Sudah di Apotek" : "Status: Sedang di Jalan"}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={loadData} disabled={loading}>
            <RefreshCw size={14} /> Segarkan Tugas
          </button>
        </div>
      </div>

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
        /* TAB 1: TUGAS TERSEDIA (GELOMBANG SHIFT 1 / SHIFT 2 & URUTAN RUTE TERDEKAT) */
        <div>
          {waves.length > 0 && (
            <div style={{ marginBottom: "20px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))", gap: "12px" }}>
              {waves.map((wave) => {
                const waveStatusMap = {
                  collecting: { label: "Mengumpulkan Pesanan (Timer 30m)", cls: "badge-admin" },
                  ready: { label: "Siap Diantar Kurir", cls: "badge-user" },
                  waiting_courier: { label: "Menunggu Kurir Kembali", cls: "badge-danger" },
                  dispatching: { label: "Sedang Dikirim", cls: "badge-kurir" },
                };
                const st = waveStatusMap[wave.status] || { label: wave.status, cls: "badge-kurir" };

                return (
                  <div key={wave.id} className="card" style={{ borderLeft: "4px solid var(--color-primary)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", gap: "8px", flexWrap: "wrap" }}>
                      <strong>
                        Shift {wave.batch_number} ({wave.start_time}–{wave.end_time}) • Gelombang #{wave.wave_number}
                      </strong>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--color-text-muted)", marginBottom: "10px" }}>
                      Tanggal: {wave.delivery_date} • Paket: <strong>{wave.shippings?.length || 0}/{wave.capacity}</strong>
                      {wave.dispatch_trigger ? ` • Pemicu: ${wave.dispatch_trigger}` : ""}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={actionLoading || (wave.shippings?.length || 0) === 0}
                      onClick={() => handleClaimWave(wave.id)}
                    >
                      <Truck size={14} /> Ambil Semua Paket Gelombang Ini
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
                Pesanan online akan muncul di sini sesuai gelombang Shift 1/2 setelah disetujui (ACC) oleh Admin.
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
                const batch = job.DeliveryBatch || null;

                return (
                  <div key={job.id} className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", gap: "6px", flexWrap: "wrap" }}>
                      <div>
                        <span style={{ fontWeight: 800, fontSize: "1.05rem", color: "var(--color-text-main)" }}>
                          Pesanan #{job.order_id}
                        </span>
                        <div style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 700 }}>
                          Rute #{job.route_order || 1}
                          {batch ? ` • Shift ${batch.batch_number} Gelombang #${batch.wave_number}` : ""}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "6px" }}>
                        {isCod && ord.payment_status !== "paid" && (
                          <span className="badge badge-admin">
                            <Banknote size={12} /> COD Rp {(ord.total_payment || 0).toLocaleString("id-ID")}
                          </span>
                        )}
                        <span className="badge badge-kurir">Siap Pickup</span>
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
                      className="btn btn-primary btn-block"
                      disabled={actionLoading}
                      onClick={() => handlePickup(job.id)}
                    >
                      <Truck size={16} /> Ambil Tugas Pengantaran Ini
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

                return (
                  <div key={ship.id} className="card" style={{ borderColor: "var(--color-primary)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                      <div>
                        <span style={{ fontWeight: 800, fontSize: "1.05rem" }}>Pesanan #{ship.order_id}</span>
                        {ship.route_order && (
                          <div style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 700 }}>
                            Urutan Antar Terdekat: Rute #{ship.route_order}
                            {ship.distance ? ` (${ship.distance} KM)` : ""}
                          </div>
                        )}
                      </div>
                      <span className="badge badge-kurir">SEDANG DIANTAR</span>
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
                        onClick={() => handleUpdateStatus(ship, "delivered")}
                        disabled={actionLoading}
                      >
                        <CheckCircle2 size={15} /> {isCod && ord.payment_status !== "paid" ? "Terima COD & Selesai" : "Selesaikan Pengantaran"}
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() => handleUpdateStatus(ship, "failed")}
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
                const recipientName = ord.recipient_name || ord.customer?.name || ord.User?.name || "Pelanggan";

                return (
                  <div key={ship.id} className="card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                      <span style={{ fontWeight: 700, fontSize: "1rem" }}>Pesanan #{ship.order_id}</span>
                      <span className={`badge ${isDelivered ? "badge-user" : "badge-danger"}`}>
                        {isDelivered ? "TERKIRIM" : "GAGAL ANTAR"}
                      </span>
                    </div>

                    <div style={{ fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                      <div style={{ color: "var(--color-text-main)", fontWeight: 600, marginBottom: "4px" }}>
                        Penerima: {recipientName}
                      </div>
                      <div>{ship.shipping_address || ord.shipping_address}</div>
                      {ship.delivered_at && (
                        <div style={{ marginTop: "6px", fontSize: "0.75rem", color: "var(--color-success)", fontWeight: 600 }}>
                          Diselesaikan pada {new Date(ship.delivered_at).toLocaleString("id-ID")}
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
    </div>
  );
};
