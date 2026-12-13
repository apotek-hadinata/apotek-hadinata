import React, { useState, useEffect, useRef } from "react";
import { User, LogOut, ChevronDown } from "lucide-react";

const getInitials = (name = "") => {
  const parts = String(name || "A")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "A";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const AccountMenu = ({
  name,
  email,
  subtitle,
  onOpenProfile,
  onLogout,
  profileLabel = "Profil & Kata Sandi",
  className = "",
  isOverlay = false,
}) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const displayName = String(name || "Akun").trim();
  const displaySub = String(subtitle || email || "").trim();
  const initials = getInitials(displayName);

  return (
    <div className={`admin-account-menu ${isOverlay ? "is-overlay" : ""} ${className}`} ref={menuRef}>
      <button
        type="button"
        className={`admin-account-trigger ${open ? "is-open" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Menu Akun"
      >
        <span className="admin-account-avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="admin-account-info">
          <span className="admin-account-name">{displayName}</span>
          {displaySub && <span className="admin-account-email">{displaySub}</span>}
        </span>
        <ChevronDown
          size={15}
          strokeWidth={1.7}
          className={`admin-account-chevron ${open ? "is-open" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="admin-account-dropdown" role="menu">
          <div className="admin-account-dropdown-head">
            <div className="admin-account-dropdown-name">{displayName}</div>
            {email && <div className="admin-account-dropdown-email">{email}</div>}
          </div>
          <div className="admin-account-dropdown-sep" />
          <button
            type="button"
            role="menuitem"
            className="admin-account-dropdown-item"
            onClick={() => {
              setOpen(false);
              onOpenProfile?.();
            }}
          >
            <User size={15} strokeWidth={1.7} />
            <span>{profileLabel}</span>
          </button>
          <div className="admin-account-dropdown-sep" />
          <button
            type="button"
            role="menuitem"
            className="admin-account-dropdown-item is-danger"
            onClick={() => {
              setOpen(false);
              onLogout?.();
            }}
          >
            <LogOut size={15} strokeWidth={1.7} />
            <span>Keluar</span>
          </button>
        </div>
      )}
    </div>
  );
};
