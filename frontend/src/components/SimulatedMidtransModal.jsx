import React, { useState, useEffect } from "react";
import {
  X,
  QrCode,
  Building2,
  Wallet,
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  Clock,
  AlertCircle,
} from "lucide-react";
import { api } from "../services/api";

const CHANNELS = [
  { id: "QRIS", label: "QRIS", desc: "Scan semua e-wallet & m-banking", icon: QrCode },
  { id: "VA_BCA", label: "BCA Virtual Account", desc: "Transfer otomatis via BCA", icon: Building2 },
  { id: "VA_BRI", label: "BRI Virtual Account", desc: "Transfer otomatis via BRIVA", icon: Building2 },
  { id: "GOPAY", label: "GoPay / E-Wallet", desc: "Pembayaran instan aplikasi", icon: Wallet },
];

export const SimulatedMidtransModal = ({
  isOpen,
  onClose,
  orderId,
  amount,
  paymentDeadline,
  onSuccess,
}) => {
  const [channel, setChannel] = useState("QRIS");
  const [paying, setPaying] = useState(false);
  const [paidSuccess, setPaidSuccess] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      setChannel("QRIS");
      setPaying(false);
      setPaidSuccess(false);
      setCopied(false);
      setErrorMsg("");
    }
  }, [isOpen, orderId]);

  if (!isOpen || !orderId) return null;

  const vaNumber = `80777000${String(orderId).padStart(6, "0")}`;
  const qrisRef = `QRIS-HADINATA-${orderId}`;

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleConfirmPayment = async () => {
    try {
      setPaying(true);
      setErrorMsg("");
      const res = await api.verifyOrderPayment(orderId, true);
      if (res?.payment_status === "paid") {
        setPaidSuccess(true);
        if (onSuccess) {
          await onSuccess(res);
        }
      } else {
        setErrorMsg(res?.message || "Pembayaran belum terkonfirmasi.");
      }
    } catch (err) {
      setErrorMsg(err.message || "Gagal memproses simulasi pembayaran.");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-container"
        style={{ maxWidth: "480px", overflow: "hidden" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Midtrans Snap Style */}
        <div
          style={{
            background: "linear-gradient(135deg, #0b2e4d 0%, #0d5c46 100%)",
            color: "#ffffff",
            padding: "16px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "1.02rem", letterSpacing: "0.01em" }}>
                Pembayaran Online
              </strong>
              <span
                style={{
                  background: "#facc15",
                  color: "#422006",
                  fontSize: "0.66rem",
                  fontWeight: 800,
                  padding: "2px 8px",
                  borderRadius: "999px",
                  letterSpacing: "0.04em",
                }}
              >
                MODE SIMULASI
              </span>
            </div>
            <div style={{ fontSize: "0.75rem", opacity: 0.85, marginTop: "3px" }}>
              Apotek Hadinata • Order ID #{orderId}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            style={{
              background: "rgba(255,255,255,0.14)",
              border: "none",
              borderRadius: "6px",
              color: "#ffffff",
              cursor: "pointer",
              width: "30px",
              height: "30px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ padding: "18px 20px" }}>
          {/* Ringkasan Tagihan */}
          <div
            style={{
              background: "var(--color-bg)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-sm)",
              padding: "12px 14px",
              marginBottom: "14px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div>
              <div style={{ fontSize: "0.74rem", color: "var(--color-text-muted)" }}>
                Total Pembayaran
              </div>
              <div
                style={{
                  fontSize: "1.25rem",
                  fontWeight: 800,
                  fontFamily: "var(--font-display)",
                  color: "var(--color-primary)",
                }}
              >
                Rp {Number(amount || 0).toLocaleString("id-ID")}
              </div>
            </div>
            {paymentDeadline && !paidSuccess && (
              <div style={{ textAlign: "right", fontSize: "0.73rem", color: "var(--color-warning)", fontWeight: 600 }}>
                <Clock size={12} style={{ display: "inline", verticalAlign: "middle", marginRight: "4px" }} />
                Batas{" "}
                {new Date(paymentDeadline).toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                WIB
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="alert alert-danger" style={{ marginBottom: "12px", fontSize: "0.82rem" }}>
              <AlertCircle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          {paidSuccess ? (
            <div
              style={{
                textAlign: "center",
                padding: "20px 14px",
                background: "var(--color-primary-light)",
                border: "1px solid var(--color-primary-border)",
                borderRadius: "var(--radius-md)",
              }}
            >
              <CheckCircle2 size={42} color="var(--color-primary)" style={{ margin: "0 auto 10px" }} />
              <h4 style={{ fontSize: "1.08rem", marginBottom: "6px", color: "var(--color-text-main)" }}>
                Pembayaran Lunas!
              </h4>
              <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)", marginBottom: "16px" }}>
                Pembayaran otomatis terverifikasi LUNAS! Pesanan #{orderId} kini tinggal menunggu ACC dari Admin Apotek.
              </p>
              <button type="button" className="btn btn-primary btn-block" onClick={onClose}>
                Selesai &amp; Tutup
              </button>
            </div>
          ) : (
            <>
              {/* Pilihan Kanal Pembayaran */}
              <div style={{ marginBottom: "14px" }}>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, marginBottom: "8px", color: "var(--color-text-main)" }}>
                  Pilih Metode Pembayaran
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                  {CHANNELS.map((ch) => {
                    const Icon = ch.icon;
                    const active = channel === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setChannel(ch.id)}
                        style={{
                          textAlign: "left",
                          padding: "9px 10px",
                          borderRadius: "var(--radius-sm)",
                          border: active
                            ? "1.5px solid var(--color-primary)"
                            : "1px solid var(--color-border)",
                          background: active ? "var(--color-primary-light)" : "#ffffff",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <Icon
                          size={16}
                          color={active ? "var(--color-primary)" : "var(--color-text-muted)"}
                          style={{ flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-main)" }}>
                            {ch.label}
                          </div>
                          <div style={{ fontSize: "0.68rem", color: "var(--color-text-muted)" }}>
                            {ch.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detail Instruksi Kanal */}
              <div
                style={{
                  border: "1px dashed var(--color-border-strong)",
                  borderRadius: "var(--radius-sm)",
                  padding: "14px",
                  background: "#fafcfb",
                  marginBottom: "14px",
                  textAlign: "center",
                }}
              >
                {channel === "QRIS" && (
                  <>
                    <div
                      style={{
                        width: "120px",
                        height: "120px",
                        margin: "0 auto 10px",
                        background: "#ffffff",
                        border: "1px solid var(--color-border)",
                        borderRadius: "8px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <QrCode size={88} strokeWidth={1.6} color="#0f172a" />
                    </div>
                    <div style={{ fontSize: "0.8rem", fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                      {qrisRef}
                    </div>
                    <div style={{ fontSize: "0.73rem", color: "var(--color-text-muted)", marginTop: "3px" }}>
                      Mode Simulasi Lokal (Rp 0) — tekan tombol di bawah untuk menyelesaikan pembayaran.
                    </div>
                  </>
                )}

                {(channel === "VA_BCA" || channel === "VA_BRI") && (
                  <>
                    <div style={{ fontSize: "0.74rem", color: "var(--color-text-muted)", marginBottom: "4px" }}>
                      Nomor {channel === "VA_BCA" ? "BCA Virtual Account" : "BRI Virtual Account (BRIVA)"}
                    </div>
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "8px",
                        background: "#ffffff",
                        border: "1px solid var(--color-border)",
                        padding: "8px 12px",
                        borderRadius: "6px",
                        marginBottom: "6px",
                      }}
                    >
                      <span style={{ fontFamily: "var(--font-mono)", fontWeight: 800, fontSize: "1rem", letterSpacing: "0.06em" }}>
                        {vaNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(vaNumber)}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: "3px 8px", fontSize: "0.72rem" }}
                      >
                        {copied ? <Check size={12} /> : <Copy size={12} />}
                        {copied ? "Tersalin" : "Salin"}
                      </button>
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)" }}>
                      Transfer simulasi otomatis terverifikasi saat tombol konfirmasi ditekan.
                    </div>
                  </>
                )}

                {channel === "GOPAY" && (
                  <>
                    <Wallet size={34} color="var(--color-primary)" style={{ margin: "0 auto 6px" }} />
                    <div style={{ fontSize: "0.84rem", fontWeight: 700 }}>
                      Pembayaran Instan GoPay / E-Wallet
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "var(--color-text-muted)", marginTop: "4px" }}>
                      Tagihan Rp {Number(amount || 0).toLocaleString("id-ID")} siap dikonfirmasi secara instan (Mode Simulasi Lokal).
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={paying}
                onClick={handleConfirmPayment}
                style={{ padding: "12px", fontSize: "0.95rem" }}
              >
                <ShieldCheck size={17} />
                {paying ? "Memverifikasi Pembayaran..." : "Konfirmasi & Bayar Sekarang"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
