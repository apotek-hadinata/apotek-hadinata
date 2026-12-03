import React from "react";
import { MapPin } from "lucide-react";

export const PortalFooter = ({ variant = "portal" }) => {
  const isAuth = variant === "auth";

  return (
    <footer
      style={
        isAuth
          ? {
              width: "100%",
              maxWidth: "460px",
              marginTop: "20px",
              paddingTop: "14px",
              borderTop: "1px solid #e2e8f0",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "6px",
              fontSize: "12.5px",
              color: "#64748b",
              textAlign: "center",
            }
          : {
              marginTop: "auto",
              borderTop: "1px solid #e2e8f0",
              background: "#ffffff",
              padding: "16px 24px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "10px",
              fontSize: "13px",
              color: "#64748b",
            }
      }
    >
      <span>© 2026 Apotek Hadinata. Seluruh sediaan obat resmi terdaftar BPOM RI.</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", color: "#475569" }}>
        <MapPin size={14} color="#24aeb1" />
        Jl. Jenderal Sudirman No. 12, Sampit, Kotawaringin Timur
      </span>
    </footer>
  );
};
