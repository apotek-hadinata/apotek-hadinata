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
  ChevronUp,
  MessageSquare,
  MapPin,
} from "lucide-react";

export const CustomerStorefront = () => {
  const { isAuthenticated, role } = useAuth();
  const { currentPath, navigate } = useRouter();

  const [cartCount, setCartCount] = useState(0);
  const [headerSearch, setHeaderSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [searchTrigger, setSearchTrigger] = useState(0);
  const [chatDraftProduct, setChatDraftProduct] = useState(null);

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

  const handleAskAboutProduct = (product) => {
    if (!product) return;
    setChatDraftProduct(product);
    try {
      sessionStorage.setItem("apotek_chat_draft_product", JSON.stringify(product));
    } catch {
      // ignore storage quota errors
    }
    navigate(isAuthenticated ? "/chat" : "/login");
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
              onAskProduct={handleAskAboutProduct}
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
            <UserChatPage
              onBackToCatalog={() => navigate("/catalog")}
              initialProduct={chatDraftProduct}
              onClearInitialProduct={() => setChatDraftProduct(null)}
            />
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

      {/* Compact Bottom Copyright & Location Footer */}
      <footer className="ml-footer-light">
        <div className="ml-container">
          <div className="ml-footer-bottom" style={{ borderTop: "none" }}>
            <span>© 2026 Apotek Hadinata. Seluruh sediaan obat resmi terdaftar BPOM RI.</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", color: "#5e6a7c" }}>
              <MapPin size={14} color="#24aeb1" />
              Jl. Jenderal Sudirman No. 12, Sampit, Kotawaringin Timur
            </span>
          </div>
        </div>
      </footer>

      {/* Floating Chat Shortcut (Desktop only, hidden when already on /chat) & Back-To-Top Button */}
      {currentPath !== "/chat" && (
        <button
          type="button"
          className="ml-chat-fab"
          onClick={() => navigate(isAuthenticated ? "/chat" : "/login")}
          title="Konsultasi Obat"
        >
          <MessageSquare size={16} color="#24aeb1" />
          <span>Chat Apotek</span>
        </button>
      )}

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
