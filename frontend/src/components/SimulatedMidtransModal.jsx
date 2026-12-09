import React, { useState, useEffect } from "react";
import {
  X,
  QrCode,
  Building2,
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  Clock,
  AlertCircle,
} from "lucide-react";
import { api } from "../services/api";

const CHANNEL_META = {
  QRIS: { label: "QRIS", desc: "Scan lewat e-wallet atau mobile banking", isQris: true },
  VA_BRI: { label: "Bank BRI (BRIVA)", desc: "BRI Virtual Account", prefix: "880800" },
  VA_BNI: { label: "Bank BNI", desc: "BNI Virtual Account", prefix: "824100" },
  VA_BCA: { label: "Bank BCA", desc: "BCA Virtual Account", prefix: "390100" },
  VA_MANDIRI: { label: "Bank Mandiri", desc: "Mandiri Bill Payment", prefix: "700120" },
  VA_PERMATA: { label: "Bank Permata", desc: "Permata Virtual Account", prefix: "852800" },
};

export const SimulatedMidtransModal = ({
  isOpen,
  onClose,
  orderId,
  amount,
  paymentDeadline,
  initialChannel = "VA_BRI",
  onSuccess,
}) => {
  const [paying, setPaying] = useState(false);
  const [paidSuccess, setPaidSuccess] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const activeChannel = CHANNEL_META[initialChannel] ? initialChannel : "VA_BRI";
  const meta = CHANNEL_META[activeChannel];

  useEffect(() => {
    if (isOpen) {
      setPaying(false);
      setPaidSuccess(false);
      setCopied(false);
      setErrorMsg("");
    }
  }, [isOpen, orderId, initialChannel]);

  if (!isOpen || !orderId) return null;

  const vaNumber = `${meta.prefix || "807770"}${String(orderId).padStart(8, "0")}`;
  const qrisRef = `QRIS-HADINATA-${String(orderId).padStart(4, "0")}`;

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
      const res = await api.verifyOrderPayment(orderId, true, activeChannel);
      if (res?.payment_status === "paid") {
        setPaidSuccess(true);
        if (onSuccess) {
          await onSuccess(res);
        }
      } else {
        setErrorMsg(res?.message || "Pembayaran belum terkonfirmasi.");
      }
    } catch (err) {
      setErrorMsg(err.message || "Gagal memproses pembayaran.");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-container"
        style={{ maxWidth: "440px" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid rgba(15, 23, 42, 0.08)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            background: "#ffffff",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#f0fdfa",
                color: "#0f766e",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {meta.isQris ? <QrCode size={18} /> : <Building2 size={18} />}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "0.95rem", fontWeight: 600, color: "#0f172a", lineHeight: 1.3 }}>
                {meta.label}
              </div>
              <div style={{ fontSize: "0.74rem", color: "#64748b", marginTop: "2px" }}>
                Apotek Hadinata · Pembayaran
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            style={{
              background: "#f8fafc",
              border: "1px solid rgba(15, 23, 42, 0.08)",
              borderRadius: "999px",
              color: "#64748b",
              cursor: "pointer",
              width: "32px",
              height: "32px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ padding: "18px 20px 20px" }}>
          {/* Ringkasan Tagihan */}
          <div
            style={{
              background: "#f8faf9",
              border: "1px solid rgba(15, 23, 42, 0.07)",
              borderRadius: "12px",
              padding: "12px 14px",
              marginBottom: "16px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <div>
              <div style={{ fontSize: "0.74rem", color: "#64748b" }}>Total Pembayaran</div>
              <div
                style={{
                  fontSize: "1.22rem",
                  fontWeight: 700,
                  color: "#0f172a",
                  fontVariantNumeric: "tabular-nums",
                  marginTop: "2px",
                }}
              >
                Rp {Number(amount || 0).toLocaleString("id-ID")}
              </div>
            </div>
            {paymentDeadline && !paidSuccess && (
              <div
                style={{
                  textAlign: "right",
                  fontSize: "0.74rem",
                  color: "#b45309",
                  fontWeight: 600,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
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
            <div className="alert alert-danger" style={{ marginBottom: "14px", fontSize: "0.82rem" }}>
              <AlertCircle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          {paidSuccess ? (
            <div
              style={{
                textAlign: "center",
                padding: "20px 14px",
                background: "#f0fdfa",
                border: "1px solid rgba(15, 118, 110, 0.2)",
                borderRadius: "12px",
              }}
            >
              <CheckCircle2 size={40} color="#0f766e" style={{ margin: "0 auto 10px" }} />
              <h4 style={{ fontSize: "1.04rem", marginBottom: "6px", color: "#0f172a" }}>
                Pembayaran Lunas
              </h4>
              <p style={{ fontSize: "0.84rem", color: "#475569", marginBottom: "16px" }}>
                Pembayaran diterima. Pesanan segera diproses apotek.
              </p>
              <button type="button" className="btn btn-primary btn-block" onClick={onClose}>
                Selesai
              </button>
            </div>
          ) : (
            <>
              {/* Instruksi Kanal Terpilih */}
              <div
                style={{
                  border: "1px dashed rgba(15, 23, 42, 0.16)",
                  borderRadius: "12px",
                  padding: "18px 14px",
                  background: "#fafcfb",
                  marginBottom: "16px",
                  textAlign: "center",
                }}
              >
                {meta.isQris ? (
                  <>
                    <div
                      style={{
                        width: "132px",
                        height: "132px",
                        margin: "0 auto 10px",
                        background: "#ffffff",
                        border: "1px solid rgba(15, 23, 42, 0.08)",
                        borderRadius: "10px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <QrCode size={96} strokeWidth={1.5} color="#0f172a" />
                    </div>
                    <div style={{ fontSize: "0.8rem", fontWeight: 600, fontFamily: "var(--font-mono)", color: "#0f172a" }}>
                      {qrisRef}
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "#64748b", marginTop: "4px" }}>
                      Scan kode QR atau klik tombol di bawah untuk bayar.
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: "0.76rem", color: "#64748b", marginBottom: "8px" }}>
                      Nomor {meta.desc}
                    </div>
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "10px",
                        background: "#ffffff",
                        border: "1px solid rgba(15, 23, 42, 0.1)",
                        padding: "9px 14px",
                        borderRadius: "8px",
                        marginBottom: "8px",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontWeight: 700,
                          fontSize: "1.02rem",
                          letterSpacing: "0.06em",
                          color: "#0f172a",
                        }}
                      >
                        {vaNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(vaNumber)}
                        className="btn btn-secondary btn-sm"
                        style={{ padding: "4px 9px", fontSize: "0.72rem" }}
                      >
                        {copied ? <Check size={12} /> : <Copy size={12} />}
                        {copied ? "Tersalin" : "Salin"}
                      </button>
                    </div>
                    <div style={{ fontSize: "0.74rem", color: "#64748b" }}>
                      Salin nomor Virtual Account lalu klik konfirmasi di bawah.
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={paying}
                onClick={handleConfirmPayment}
                style={{ padding: "12px", fontSize: "0.94rem" }}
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
