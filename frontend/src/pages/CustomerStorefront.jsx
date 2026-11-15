import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { Navbar } from "../components/Navbar";
import { DashboardUser } from "./DashboardUser";
import { CartPage } from "./CartPage";
import { UserOrdersPage } from "./UserOrdersPage";
import { UserChatPage } from "./ChatView";
import { api } from "../services/api";
import { ShieldCheck, Truck, ArrowRight } from "lucide-react";

export const CustomerStorefront = () => {
  const { isAuthenticated, role } = useAuth();
  const { currentPath, navigate } = useRouter();

  const [cartCount, setCartCount] = useState(0);
  const [headerSearch, setHeaderSearch] = useState("");
  const [searchTrigger, setSearchTrigger] = useState(0);

  // Sync cart count for customers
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

  const handleHeaderSearchSubmit = (query) => {
    setHeaderSearch(query);
    setSearchTrigger((n) => n + 1);
    if (currentPath !== "/" && currentPath !== "/catalog") {
      navigate("/");
    }
  };

  // Convert tab string to path navigation
  const handleSelectTab = (tab) => {
    switch (tab) {
      case "catalog":
        navigate("/");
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

  // Map path to active tab name for Navbar highlighting
  const getTabNameFromPath = () => {
    if (currentPath === "/cart") return "cart";
    if (currentPath === "/orders") return "orders";
    if (currentPath === "/chat") return "chat";
    return "catalog";
  };

  return (
    <div className="storefront-layout">
      {/* Banner shortcut for Admin/Courier browsing the storefront */}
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

      {/* Main Customer Navbar */}
      <Navbar
        currentTab={getTabNameFromPath()}
        onSelectTab={handleSelectTab}
        cartCount={cartCount}
        searchValue={headerSearch}
        onSearchChange={setHeaderSearch}
        onSearchSubmit={handleHeaderSearchSubmit}
      />

      {/* Main Storefront Content */}
      <main className="main-content">
        {(currentPath === "/" || currentPath === "/catalog") && (
          <DashboardUser
            onAddToCart={refreshCart}
            onNavigate={(tab) => handleSelectTab(tab)}
            searchQuery={headerSearch}
            onSearchChange={setHeaderSearch}
            searchTrigger={searchTrigger}
          />
        )}

        {currentPath === "/cart" && (
          <CartPage
            onBackToCatalog={() => navigate("/")}
            onCartUpdated={refreshCart}
            onNavigateToOrders={() => navigate("/orders")}
          />
        )}

        {currentPath === "/orders" && (
          <UserOrdersPage onBackToCatalog={() => navigate("/")} />
        )}

        {currentPath === "/chat" && (
          <UserChatPage onBackToCatalog={() => navigate("/")} />
        )}
      </main>

      {/* Storefront Footer */}
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="k24-footer-grid">
            <div>
              <div style={{ fontFamily: "var(--font-display)", fontWeight: 900, fontSize: "1.15rem", color: "#ffffff", marginBottom: "8px" }}>
                APOTEK <span style={{ color: "var(--accent-citron)" }}>HADINATA</span>
              </div>
              <p style={{ lineHeight: 1.6, marginBottom: "10px" }}>
                Platform pembelian obat bebas, vitamin, dan kebutuhan kesehatan resmi dari gerai fisik Apotek Hadinata dengan pengawasan stok FEFO (First Expire First Out) di Sampit, Kotim.
              </p>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: "#ffffff" }}>
                No. SIPA: 446/SIPA-120/2024
              </div>
            </div>

            <div>
              <h4>Navigasi Cepat</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => {
                    navigate("/");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Katalog Obat & Vitamin
                </button>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => {
                    navigate(isAuthenticated ? "/chat" : "/login");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Konsultasi Apoteker Online
                </button>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => {
                    navigate(isAuthenticated ? "/orders" : "/login");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Lacak Status Pesanan
                </button>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => {
                    navigate(isAuthenticated ? "/cart" : "/login");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Troli Belanja
                </button>
              </div>
            </div>

            <div>
              <h4>Layanan Pengantaran</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span>Kurir Internal Apotek (Area Sampit)</span>
                <span>Shift 1: 07.00 – 11.00 WIB</span>
                <span>Shift 2: 13.00 – 16.00 WIB</span>
                <span>Jaminan Produk Non-Resep BPOM RI</span>
              </div>
            </div>

            <div>
              <h4>Akses Khusus Petugas</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => navigate("/login")}
                >
                  Login Admin & Petugas Apotek
                </button>
                <button
                  type="button"
                  className="footer-link-btn"
                  onClick={() => navigate("/login")}
                >
                  Portal Logistik Kurir Internal
                </button>
                <div className="k24-pay-pills" style={{ marginTop: "6px" }}>
                  <span className="k24-pay-pill">MIDTRANS NON-TUNAI</span>
                  <span className="k24-pay-pill">COD TUNAI KURIR</span>
                </div>
              </div>
            </div>
          </div>

          <div style={{ paddingTop: "16px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", fontSize: "0.74rem", color: "#8e9a91" }}>
            <span>© 2026 Apotek Hadinata. Seluruh sediaan obat resmi terdaftar BPOM RI.</span>
            <span>Gunakan obat sesuai petunjuk kemasan atau anjuran Apoteker.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

