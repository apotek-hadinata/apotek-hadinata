import React from "react";
import { MapPin } from "lucide-react";

export const PortalFooter = ({ variant = "portal" }) => {
  const isAuth = variant === "auth";

  return (
    <footer className={`portal-footer ${isAuth ? "is-auth" : ""}`}>
      <span>© 2026 Apotek Hadinata · BPOM RI</span>
      <span className="portal-footer-addr">
        <MapPin size={12} color="#0f766e" style={{ flexShrink: 0 }} />
        <span>Jalan Kopi Selatan, Mentawa Baru Hilir, Kec. Mentawa Baru Ketapang, Kabupaten Kotawaringin Timur, Kalimantan Tengah 74321</span>
      </span>
    </footer>
  );
};
