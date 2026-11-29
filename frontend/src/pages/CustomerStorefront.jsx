import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { Navbar } from "../components/Navbar";
import { DashboardUser } from "./DashboardUser";
import { CartPage } from "./CartPage";
import { UserOrdersPage } from "./UserOrdersPage";
import { UserChatPage } from "./ChatView";
import { NotificationsPage } from "./NotificationsPage";
import { api } from "../services/api";
import {
  ShieldCheck,
  Truck,
  ArrowRight,
  RotateCcw,
  Headphones,
  Lock,
  Phone,
  Mail,
  ChevronUp,
  MessageSquare,
} from "lucide-react";

export const CustomerStorefront = () => {
  const { isAuthenticated, role } = useAuth();
  const { currentPath, navigate } = useRouter();

  const [cartCount, setCartCount] = useState(0);
  const [headerSearch, setHeaderSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [searchTrigger, setSearchTrigger] = useState(0);

  const isHome = currentPath === "/";
  const isCatalog = currentPath === "/catalog";

  const refreshCart = async () => {
    if (isAuthenticated && role === "user") {
      try {
        const res = await api.getCart();
        if (res?.data && Array.isArray(res.data)) {
          const totalQty = res.data.reduce((sum, item) => sum + (item.quantity || 1), 0);
          setCartCount(totalQty);
        } else {
          setCartCount(0);
        }
      } catch {
        setCartCount(0);
      }
    } else {
      setCartCount(0);
    }
  };

  useEffect(() => {
    refreshCart();
  }, [isAuthenticated, role]);

  const handleOpenCatalog = ({ search, category } = {}) => {
    if (search !== undefined) setHeaderSearch(search);
    if (category !== undefined) setSelectedCategory(category);
    setSearchTrigger((n) => n + 1);
    if (currentPath !== "/catalog") {
      navigate("/catalog");
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleHeaderSearchSubmit = (query) => {
    handleOpenCatalog({ search: query });
  };

  const handleSelectTab = (tab) => {
    switch (tab) {
      case "home":
        setHeaderSearch("");
        setSelectedCategory("");
        navigate("/");
        break;
      case "catalog":
        navigate("/catalog");
        break;
      case "cart":
        navigate("/cart");
        break;
      case "orders":
        navigate("/orders");
        break;
      case "chat":
        navigate("/chat");
        break;
      case "notifications":
        navigate("/notifications");
        break;
      case "auth":
      case "login":
        navigate("/login");
        break;
      case "register":
        navigate("/register");
        break;
      case "admin_dashboard":
      case "admin_medicines":
      case "admin_orders":
      case "admin_chats":
      case "admin_settings":
        navigate("/admin");
        break;
      case "courier_jobs":
      case "courier_active":
      case "courier_history":
        navigate("/kurir");
        break;
      default:
        navigate("/");
        break;
    }
  };

  const getTabNameFromPath = () => {
    if (currentPath === "/catalog") return "catalog";
    if (currentPath === "/cart") return "cart";
    if (currentPath === "/orders") return "orders";
    if (currentPath === "/chat") return "chat";
    if (currentPath === "/notifications") return "notifications";
    return "home";
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="storefront-layout">
      {/* Staff preview banners */}
      {isAuthenticated && role === "admin" && (
        <div className="staff-preview-banner admin-banner">
          <div className="staff-banner-inner">
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <ShieldCheck size={16} />
              <span>Sesi Administrator Aktif: Anda sedang melihat etalase publik pelanggan.</span>
            </div>
            <button
              type="button"
              className="btn btn-xs btn-primary"
              onClick={() => navigate("/admin")}
            >
              Buka Panel Admin <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}

      {isAuthenticated && role === "kurir" && (
        <div className="staff-preview-banner kurir-banner">
          <div className="staff-banner-inner">
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Truck size={16} />
              <span>Sesi Kurir Aktif: Anda sedang melihat etalase publik pelanggan.</span>
            </div>
            <button
              type="button"
              className="btn btn-xs btn-primary"
              onClick={() => navigate("/kurir")}
            >
              Buka Portal Kurir <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Medilazar Storefront Stage: Header + Main Content */}
      <div className="ml-storefront-stage">
        <Navbar
          currentTab={getTabNameFromPath()}
          onSelectTab={handleSelectTab}
          cartCount={cartCount}
          searchValue={headerSearch}
          onSearchChange={setHeaderSearch}
          onSearchSubmit={handleHeaderSearchSubmit}
          isHomeOverlay={isHome}
        />

        {/* Full-bleed for Home & Catalog, Padded Container for Sub-Pages */}
        <main className={isHome || isCatalog ? "main-content-fullbleed" : "main-content"}>
          {(isHome || isCatalog) && (
            <DashboardUser
              mode={isHome ? "home" : "catalog"}
              onAddToCart={refreshCart}
              onNavigate={(tab) => handleSelectTab(tab)}
              searchQuery={headerSearch}
              onSearchChange={setHeaderSearch}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              onOpenCatalog={handleOpenCatalog}
              searchTrigger={searchTrigger}
            />
          )}

          {currentPath === "/cart" && (
            <CartPage
              onBackToCatalog={() => navigate("/catalog")}
              onCartUpdated={refreshCart}
              onNavigateToOrders={() => navigate("/orders")}
            />
          )}

          {currentPath === "/orders" && (
            <UserOrdersPage onBackToCatalog={() => navigate("/catalog")} />
          )}

          {currentPath === "/chat" && (
            <UserChatPage onBackToCatalog={() => navigate("/catalog")} />
          )}

          {currentPath === "/notifications" && (
            <NotificationsPage
              role="user"
              onBack={() => navigate("/")}
              onNavigateTarget={(n) => {
                if (n.type === "chat") navigate("/chat");
                else navigate("/orders");
              }}
            />
          )}
        </main>
      </div>

      {/* Medilazar Pure White Light Footer */}
      <footer className="ml-footer-light">
        <div className="ml-container">
          {/* 4-Column Trust Bar */}
          <div className="ml-footer-trust">
            <div className="ml-trust-item">
              <RotateCcw size={26} strokeWidth={1.6} color="#24aeb1" />
              <div style={{ fontWeight: 700, fontSize: "15px", color: "#1d2a38", marginTop: "4px" }}>
                100% Obat Asli BPOM
              </div>
              <div style={{ fontSize: "13px", color: "#7d879c" }}>Terdaftar resmi Kemenkes RI</div>
            </div>

            <div className="ml-trust-item">
              <Truck size={26} strokeWidth={1.6} color="#24aeb1" />
              <div style={{ fontWeight: 700, fontSize: "15px", color: "#1d2a38", marginTop: "4px" }}>
                Gratis Ongkos Kirim
              </div>
              <div style={{ fontSize: "13px", color: "#7d879c" }}>Transaksi di atas Rp 150.000</div>
            </div>

            <div className="ml-trust-item">
              <Headphones size={26} strokeWidth={1.6} color="#24aeb1" />
              <div style={{ fontWeight: 700, fontSize: "15px", color: "#1d2a38", marginTop: "4px" }}>
                Konsultasi Cepat
              </div>
              <div style={{ fontSize: "13px", color: "#7d879c" }}>Tanya dosis via Live Chat</div>
            </div>

            <div className="ml-trust-item">
              <Lock size={26} strokeWidth={1.6} color="#24aeb1" />
              <div style={{ fontWeight: 700, fontSize: "15px", color: "#1d2a38", marginTop: "4px" }}>
                Pembayaran Aman
              </div>
              <div style={{ fontSize: "13px", color: "#7d879c" }}>QRIS, Virtual Account, &amp; COD</div>
            </div>
          </div>

          {/* 5-Column Footer Links */}
          <div className="ml-footer-cols">
            <div>
              <div className="ml-brand-mark" style={{ justifyContent: "flex-start", marginBottom: "14px" }}>
                <img
                  src="/logo-apotek.png"
                  alt="Logo Apotek Hadinata"
                  className="ml-brand-logo"
                  style={{ width: "30px", height: "30px" }}
                />
                <span>Apotek Hadinata</span>
              </div>
              <p style={{ fontSize: "13.5px", lineHeight: 1.75, marginBottom: "10px" }}>
                Apotek Hadinata menyediakan pembelian obat bebas, vitamin, suplemen, dan produk kesehatan resmi di Kota Sampit dengan layanan antar kurir internal.
              </p>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: "12px", color: "#1d2a38" }}>
                No. SIPA: 446/SIPA-120/2024
              </div>
            </div>

            <div>
              <h4 className="ml-footer-col-title">Informasi</h4>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button type="button" className="ml-footer-link" onClick={() => navigate("/")}>
                  Beranda
                </button>
                <button type="button" className="ml-footer-link" onClick={() => navigate("/catalog")}>
                  Katalog Obat
                </button>
                <button
                  type="button"
                  className="ml-footer-link"
                  onClick={() => navigate(isAuthenticated ? "/chat" : "/login")}
                >
                  Konsultasi Obat
                </button>
                <button
                  type="button"
                  className="ml-footer-link"
                  onClick={() => navigate(isAuthenticated ? "/orders" : "/login")}
                >
                  Lacak Pesanan
                </button>
                <button
                  type="button"
                  className="ml-footer-link"
                  onClick={() => navigate(isAuthenticated ? "/cart" : "/login")}
                >
                  Troli Belanja
                </button>
              </div>
            </div>

            <div>
              <h4 className="ml-footer-col-title">Layanan Antar</h4>
              <div style={{ display: "flex", flexDirection: "column", fontSize: "14px", lineHeight: 2.1 }}>
                <span>Area Kota Sampit</span>
                <span>Shift 1: 07.00 – 11.00 WIB</span>
                <span>Shift 2: 13.00 – 16.30 WIB</span>
                <span>Order: 07.00 – 16.00 WIB</span>
              </div>
            </div>

            <div>
              <h4 className="ml-footer-col-title">Akses Petugas</h4>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button type="button" className="ml-footer-link" onClick={() => navigate("/admin/login")}>
                  Portal Admin Apotek
                </button>
                <button type="button" className="ml-footer-link" onClick={() => navigate("/kurir/login")}>
                  Portal Kurir Internal
                </button>
              </div>
            </div>

            <div>
              <h4 className="ml-footer-col-title">Kontak Kami</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13.5px", lineHeight: 1.6 }}>
                <span>Jl. Jenderal Sudirman No. 12, Sampit, Kotawaringin Timur</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", color: "#1d2a38", fontWeight: 600 }}>
                  <Phone size={14} color="#24aeb1" /> +62 812-7878-5387
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", textDecoration: "underline" }}>
                  <Mail size={14} color="#24aeb1" /> cs@apotekhadinata.com
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Copyright & Payment Row */}
          <div className="ml-footer-bottom">
            <span>© 2026 Apotek Hadinata. Seluruh sediaan obat resmi terdaftar BPOM RI.</span>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              {["QRIS", "BCA VA", "BRI VA", "GoPay", "COD"].map((badge) => (
                <span
                  key={badge}
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "4px 10px",
                    borderRadius: "4px",
                    border: "1px solid #eaeaea",
                    background: "#f7f8fa",
                    color: "#1d2a38",
                  }}
                >
                  {badge}
                </span>
              ))}
            </div>
          </div>
        </div>
      </footer>

      {/* Floating Chat Shortcut & Back-To-Top Button */}
      <button
        type="button"
        onClick={() => navigate(isAuthenticated ? "/chat" : "/login")}
        title="Konsultasi Obat"
        style={{
          position: "fixed",
          right: "78px",
          bottom: "22px",
          height: "46px",
          padding: "0 18px",
          borderRadius: "30px",
          border: "1px solid #eaeaea",
          background: "#ffffff",
          color: "#1d2a38",
          fontWeight: 700,
          fontSize: "13px",
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          boxShadow: "0 6px 20px rgba(29, 42, 56, 0.12)",
          cursor: "pointer",
          zIndex: 95,
        }}
      >
        <MessageSquare size={16} color="#24aeb1" />
        <span>Chat Apotek</span>
      </button>

      <button
        type="button"
        className="ml-backtop-fab"
        onClick={scrollToTop}
        aria-label="Kembali ke atas"
        title="Kembali ke atas"
      >
        <ChevronUp size={20} />
      </button>
    </div>
  );
};
