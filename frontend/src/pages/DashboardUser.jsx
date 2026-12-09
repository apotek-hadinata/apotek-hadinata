import React, { useState, useEffect, useMemo, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { SelectDropdown } from "../components/SelectDropdown";
import { api } from "../services/api";
import { getPackagingUnit } from "../utils/packagingUnit";
import promoOngkirImg from "../assets/promo/promo-ongkir.jpg";
import promoVitaminImg from "../assets/promo/promo-vitamin.jpg";
import promoSusuImg from "../assets/promo/promo-susu.jpg";
import {
  ShoppingBag,
  MessageSquare,
  Search,
  CheckCircle2,
  ArrowRight,
  X,
  Plus,
  Minus,
  Eye,
  MapPin,
  Clock,
  CreditCard,
  Truck,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Pill,
  FlaskConical,
  Droplets,
  Milk,
  Thermometer,
  ShieldPlus,
  Baby,
  BriefcaseMedical,
  Stethoscope,
} from "lucide-react";

const getValidActiveBatches = (batches = []) => {
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() + 30);
  return [...batches]
    .filter((b) => {
      const exp = new Date(b.expiry_date);
      exp.setHours(0, 0, 0, 0);
      return (b.stock || 0) > 0 && !Number.isNaN(exp.getTime()) && exp > cutoff;
    })
    .sort((a, b) => new Date(a.expiry_date) - new Date(b.expiry_date));
};

const getValidTotalStock = (batches = []) =>
  getValidActiveBatches(batches).reduce((sum, b) => sum + (b.stock || 0), 0);

// 3 Poster Iklan Promo Beranda (Carousel Gaya K24Klik / Tokopedia)
const PROMO_POSTERS = [
  {
    id: "gratis-ongkir",
    badge: "Gratis Ongkir Sampit",
    title: "Gratis ongkir min. belanja Rp 150.000",
    desc: "Diantar langsung kurir apotek, kemasan tersegel resmi BPOM",
    cta: "Belanja Sekarang",
    image: promoOngkirImg,
    theme: "teal",
    categoryKeyword: "",
  },
  {
    id: "vitamin-imun",
    badge: "Daya Tahan Tubuh",
    title: "Vitamin & Suplemen Harian Keluarga",
    desc: "Vitamin C, D3, dan suplemen resmi untuk jaga daya tahan tubuh",
    cta: "Lihat Vitamin",
    image: promoVitaminImg,
    theme: "warm",
    categoryKeyword: "vitamin",
  },
  {
    id: "susu-nutrisi",
    badge: "Susu & Nutrisi",
    title: "Lengkapi Kebutuhan Susu & Gizi Keluarga",
    desc: "Susu steril dan nutrisi dewasa siap antar ke rumah",
    cta: "Lihat Susu & Nutrisi",
    image: promoSusuImg,
    theme: "sky",
    categoryKeyword: "susu",
  },
];

// Placeholder produk bersih berbasis ikon Lucide (saat produk belum memiliki foto)
const MedicinePackVisual = ({ form = "", category = "" }) => {
  const cat = String(category || "").toLowerCase();
  const f = String(form || "").toLowerCase();

  let Icon = Pill;
  let variant = "is-strip";
  if (f.includes("sirup") || f.includes("cair")) {
    Icon = FlaskConical;
    variant = "is-syrup";
  } else if (f.includes("krim") || f.includes("topikal")) {
    Icon = Droplets;
    variant = "is-cream";
  } else if (f.includes("susu") || f.includes("nutrisi") || cat.includes("susu")) {
    Icon = Milk;
    variant = "is-milk";
  } else if (f.includes("alat") || cat.includes("alat kesehatan")) {
    Icon = Thermometer;
    variant = "is-device";
  } else if (cat.includes("vitamin") || cat.includes("imun") || cat.includes("suplemen")) {
    Icon = ShieldPlus;
    variant = "is-vitamin";
  }

  return (
    <div className={`ml-pack-art ${variant}`} aria-hidden="true">
      <span className="ml-pack-icon-badge">
        <Icon size={28} strokeWidth={1.65} />
      </span>
    </div>
  );
};

// Ikon kategori modern berbasis Lucide dengan tile warna lembut
const CategoryIllustration = ({ name = "" }) => {
  const n = String(name || "").toLowerCase();

  let Icon = Pill;
  let tone = "is-teal";
  if (n.includes("susu") || n.includes("nutrisi")) {
    Icon = Milk;
    tone = "is-sky";
  } else if (n.includes("vitamin") || n.includes("suplemen")) {
    Icon = ShieldPlus;
    tone = "is-amber";
  } else if (n.includes("ibu") || n.includes("bayi") || n.includes("anak")) {
    Icon = Baby;
    tone = "is-rose";
  } else if (n.includes("p3k") || n.includes("kulit") || n.includes("antiseptik")) {
    Icon = BriefcaseMedical;
    tone = "is-emerald";
  } else if (n.includes("alat") || n.includes("kesehatan") || n.includes("alkes")) {
    Icon = Stethoscope;
    tone = "is-cyan";
  }

  return (
    <span className={`ml-cat-tile ${tone}`} aria-hidden="true">
      <Icon size={22} strokeWidth={1.75} />
    </span>
  );
};

export const DashboardUser = ({
  mode = "home",
  onAddToCart,
  onNavigate,
  searchQuery = "",
  onSearchChange,
  selectedCategory = "",
  onSelectCategory,
  onOpenCatalog,
  onAskProduct,
  searchTrigger = 0,
}) => {
  const { isAuthenticated } = useAuth();
  const { showToast } = useDialog();
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [sortBy, setSortBy] = useState("sold_desc");
  const [viewMode, setViewMode] = useState("grid");
  const [stockOnly, setStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [activeModalMed, setActiveModalMed] = useState(null);
  const [modalQty, setModalQty] = useState(1);
  const [showAllCategoriesModal, setShowAllCategoriesModal] = useState(false);
  const [promoIndex, setPromoIndex] = useState(0);
  const [promoPaused, setPromoPaused] = useState(false);
  const promoTouchStartX = useRef(null);

  // Auto-slide carousel poster promo tiap 5 detik (pause saat diarahkan kursor)
  useEffect(() => {
    if (mode !== "home" || promoPaused) return undefined;
    const timer = setInterval(() => {
      setPromoIndex((prev) => (prev + 1) % PROMO_POSTERS.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [mode, promoPaused]);

  const loadCatalog = async (overrideSearch, overrideCat, silent = false) => {
    try {
      if (!silent) setLoading(true);
      const q = overrideSearch !== undefined ? overrideSearch : searchQuery;
      const cat = overrideCat !== undefined ? overrideCat : selectedCategory;
      const params = {};
      if (mode === "catalog") {
        if (q && q.trim()) params.search = q.trim();
        if (cat) params.category_id = cat;
      }

      const [medRes, catRes] = await Promise.allSettled([
        api.getMedicines(params),
        api.getCategories(),
      ]);

      if (medRes.status === "fulfilled" && medRes.value?.data) {
        setMedicines(medRes.value.data);
      }
      if (catRes.status === "fulfilled" && catRes.value?.data) {
        setCategories(catRes.value.data);
      }
    } catch (err) {
      console.error("Gagal mengambil katalog produk:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, [mode, selectedCategory, searchTrigger]);

  // Sinkronisasi produk otomatis saat Admin memperbarui katalog / stok di tab lain atau saat kembali ke tab
  useEffect(() => {
    const syncSilent = () => loadCatalog(undefined, undefined, true);
    const onFocus = () => syncSilent();
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncSilent();
    };
    const onStorage = (e) => {
      if (e.key === "apotek:catalog-sync") syncSilent();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    window.addEventListener("apotek:catalog-updated", syncSilent);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("apotek:catalog-updated", syncSilent);
    };
  }, [mode, selectedCategory, searchQuery]);

  const displayedMedicines = useMemo(() => {
    let list = [...medicines];
    if (mode === "catalog" && searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (m) =>
          m.name?.toLowerCase().includes(q) ||
          m.desc?.toLowerCase().includes(q) ||
          m.Category?.name?.toLowerCase().includes(q)
      );
    }

    if (mode === "catalog" && stockOnly) {
      list = list.filter((m) => getValidTotalStock(m.batches || []) > 0 && m.status !== "out of stock");
    }

    list.sort((a, b) => {
      const stockA = getValidTotalStock(a.batches || []);
      const stockB = getValidTotalStock(b.batches || []);
      if (sortBy === "sold_desc") {
        return Number(b.sold_count || 0) - Number(a.sold_count || 0) || stockB - stockA;
      }
      if (sortBy === "price_asc") return Number(a.price || 0) - Number(b.price || 0);
      if (sortBy === "price_desc") return Number(b.price || 0) - Number(a.price || 0);
      if (sortBy === "name_asc") return (a.name || "").localeCompare(b.name || "");
      return stockB - stockA;
    });

    return list;
  }, [medicines, mode, searchQuery, sortBy, stockOnly]);

  const featuredMedicines = useMemo(() => displayedMedicines.slice(0, 5), [displayedMedicines]);

  const activeCategoryName = useMemo(() => {
    if (!selectedCategory) return "";
    return categories.find((c) => String(c.id) === String(selectedCategory))?.name || "";
  }, [categories, selectedCategory]);

  const hasActiveFilters = Boolean(selectedCategory || searchQuery.trim() || stockOnly);

  const resetAllFilters = () => {
    setStockOnly(false);
    if (onSelectCategory) onSelectCategory("");
    if (onSearchChange) onSearchChange("");
    loadCatalog("", "");
  };

  const goCatalog = (opts = {}) => {
    if (onOpenCatalog) {
      onOpenCatalog(opts);
    } else {
      onNavigate("catalog");
    }
  };

  const handleHeroSearchSubmit = (e) => {
    e.preventDefault();
    goCatalog({ search: searchQuery, category: selectedCategory });
  };

  const handleAdd = async (med, qty = 1) => {
    if (!isAuthenticated) {
      onNavigate("login");
      return;
    }

    const totalStock = getValidTotalStock(med.batches || []);
    if (totalStock <= 0) {
      showToast("Stok obat saat ini sedang habis.", "warning");
      return;
    }

    try {
      await api.addToCart(med.id, qty);
      setMessage(`${qty}x ${med.name} masuk ke troli.`);
      if (onAddToCart) onAddToCart();
      if (activeModalMed) setActiveModalMed(null);
      setTimeout(() => setMessage(""), 3200);
    } catch (err) {
      showToast(err.message || "Gagal menambahkan obat ke keranjang.", "error");
    }
  };

  const handleQuickAction = (targetTab) => {
    if (!isAuthenticated) {
      onNavigate("login");
    } else {
      onNavigate(targetTab);
    }
  };

  const renderProductCard = (med, variant = "home") => {
    const totalStock = getValidTotalStock(med.batches || []);
    const isOutOfStock = totalStock <= 0 || med.status === "out of stock";
    const pkg = getPackagingUnit(med.name, med.Category?.name, med.desc);
    const isShop = variant === "shop";

    const imageEl = med.image ? (
      <img src={med.image} alt={med.name} className="ml-product-photo" />
    ) : (
      <MedicinePackVisual form={pkg.form} category={med.Category?.name} />
    );

    const openDetail = () => {
      setActiveModalMed(med);
      setModalQty(1);
    };

    const askThisMedicine = () => {
      const payload = {
        id: med.id,
        name: med.name,
        price: med.price,
        image: med.image || "",
        category: med.Category?.name || "Obat & Kesehatan",
        stock: totalStock,
        unit: pkg.unit,
      };
      setActiveModalMed(null);
      if (onAskProduct) {
        onAskProduct(payload);
      } else {
        onNavigate(isAuthenticated ? "chat" : "login");
      }
    };

    const detailsBlock = (
      <div className="ml-card-details">
        <div className="ml-card-meta-row">
          <span className="ml-product-cat">{med.Category?.name || "Obat"}</span>
          <span className={`ml-stock-chip ${isOutOfStock ? "is-empty" : ""}`}>
            <span className={`ml-stock-dot ${isOutOfStock ? "is-empty" : ""}`} aria-hidden="true" />
            {isOutOfStock ? "Habis" : `${totalStock}`}
          </span>
        </div>

        <h3 className="ml-product-title" title={med.name} onClick={openDetail}>
          {med.name}
        </h3>

        <div className="ml-price-row">
          <span className="ml-price-val">Rp {Number(med.price || 0).toLocaleString("id-ID")}</span>
          <span className="ml-price-unit">{pkg.unit}</span>
          {Number(med.sold_count) > 0 && (
            <span className="ml-price-sold">
              Terjual {Number(med.sold_count).toLocaleString("id-ID")}
            </span>
          )}
        </div>
      </div>
    );

    const ctaButton = (
      <div className="ml-card-cta-row">
        <button
          type="button"
          className="ml-atc-pill"
          onClick={() => handleAdd(med, 1)}
          disabled={isOutOfStock}
        >
          <ShoppingBag size={15} strokeWidth={1.5} />
          <span>{isOutOfStock ? "Stok habis" : "Tambah"}</span>
        </button>
        <button
          type="button"
          className="ml-card-ask-btn"
          onClick={askThisMedicine}
          title="Tanya apoteker"
          aria-label={`Tanya tentang ${med.name}`}
        >
          <MessageSquare size={15} strokeWidth={1.6} />
        </button>
      </div>
    );

    if (isShop) {
      return (
        <div key={med.id} className="ml-shop-card">
          <div className="ml-shop-imgwrap" onClick={openDetail}>
            <button
              type="button"
              className="ml-quickview-btn"
              title="Lihat detail produk"
              onClick={(e) => {
                e.stopPropagation();
                openDetail();
              }}
            >
              <Eye size={15} />
            </button>
            {imageEl}
          </div>

          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
            {detailsBlock}
            {ctaButton}
          </div>
        </div>
      );
    }

    return (
      <div key={med.id} className="ml-product-card">
        <div>
          <div className="ml-product-imgbox" onClick={openDetail}>
            <button
              type="button"
              className="ml-quickview-btn"
              title="Lihat detail produk"
              onClick={(e) => {
                e.stopPropagation();
                openDetail();
              }}
            >
              <Eye size={15} />
            </button>
            {imageEl}
          </div>
          {detailsBlock}
        </div>
        {ctaButton}
      </div>
    );
  };

  return (
    <div className="animate-fade-in">
      {/* Toast Notification */}
      {message && (
        <div
          className="card"
          style={{
            position: "fixed",
            bottom: "80px",
            right: "22px",
            zIndex: 9999,
            padding: "12px 16px",
            boxShadow: "var(--shadow-lg)",
            borderLeft: "4px solid #24aeb1",
            display: "flex",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <CheckCircle2 color="#24aeb1" size={18} />
          <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#1d2a38" }}>{message}</span>
          <button className="btn btn-primary btn-sm" onClick={() => onNavigate("cart")}>
            Lihat Troli
          </button>
        </div>
      )}

      {mode === "catalog" ? (
        /* =========================================================
           HALAMAN KHUSUS KATALOG OBAT (/catalog — MEDILAZAR SHOP LAYOUT)
           ========================================================= */
        <section className="ml-shop-page">
          <div className="ml-container">
            <div className="ml-shop-breadcrumb">
              <button
                type="button"
                onClick={() => onNavigate("home")}
                style={{
                  background: "none",
                  border: "none",
                  color: "#7d879c",
                  cursor: "pointer",
                  padding: 0,
                  fontWeight: 600,
                }}
              >
                Beranda
              </button>
              <span>/</span>
              <span style={{ color: "#1d2a38", fontWeight: 700 }}>Produk</span>
            </div>

            <div className="ml-shop-layout">
              {/* LEFT SIDEBAR: 1 PANEL FILTER TERPADU (KATEGORI + KETERSEDIAAN + KEMASAN + HARGA) */}
              <aside className="ml-shop-sidebar">
                <div className="ml-sidebar-card">
                  <div className="ml-sidebar-head-row">
                    <h2 className="ml-sidebar-title" style={{ margin: 0 }}>
                      Filter
                    </h2>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#0f766e",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          cursor: "pointer",
                          padding: 0,
                          flexShrink: 0,
                        }}
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  {/* Filter Kategori */}
                  <div style={{ marginBottom: "18px", paddingBottom: "16px", borderBottom: "1px solid #f1f5f9" }}>
                    <span style={{ fontSize: "12.5px", fontWeight: 700, color: "#1d2a38", display: "block", marginBottom: "8px" }}>
                      Kategori
                    </span>
                    <div className="ml-sidebar-cat-list">
                      <button
                        type="button"
                        className={`ml-sidebar-cat-btn ${selectedCategory === "" ? "active" : ""}`}
                        onClick={() => onSelectCategory && onSelectCategory("")}
                      >
                        <ChevronRight size={14} color={selectedCategory === "" ? "#24aeb1" : "#7d879c"} />
                        <span>Semua Produk</span>
                      </button>

                      {categories.map((cat) => {
                        const active = String(selectedCategory) === String(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            className={`ml-sidebar-cat-btn ${active ? "active" : ""}`}
                            onClick={() => onSelectCategory && onSelectCategory(String(cat.id))}
                          >
                            <ChevronRight size={14} color={active ? "#24aeb1" : "#7d879c"} />
                            <span>{cat.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Filter Stok Tersedia (1 baris ringkas) */}
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#334155",
                      cursor: "pointer",
                      userSelect: "none",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={stockOnly}
                      onChange={(e) => setStockOnly(e.target.checked)}
                      style={{ accentColor: "#0f766e", width: "15px", height: "15px", cursor: "pointer" }}
                    />
                    <span>Hanya stok tersedia</span>
                  </label>
                </div>
              </aside>

              {/* RIGHT MAIN CONTENT: SEARCH BAR UTAMA + TOOLBAR + 3-COLUMN WHITE CARDS */}
              <div>
                <form
                  className="ml-catalog-search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadCatalog();
                  }}
                >
                  <Search size={18} color="#64748b" style={{ flexShrink: 0 }} />
                  <input
                    type="text"
                    className="ml-catalog-search-input"
                    aria-label="Cari produk di katalog"
                    placeholder="Cari produk..."
                    value={searchQuery}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      if (onSearchChange) onSearchChange(nextVal);
                      if (nextVal.trim() === "") loadCatalog("", selectedCategory);
                    }}
                  />
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      className="ml-catalog-search-clear"
                      aria-label="Hapus pencarian"
                      onClick={() => {
                        if (onSearchChange) onSearchChange("");
                        loadCatalog("", selectedCategory);
                      }}
                    >
                      <X size={14} />
                    </button>
                  )}
                  <button type="submit" className="ml-catalog-search-btn">
                    <Search size={14} />
                    <span>Cari</span>
                  </button>
                </form>

                <div className="ml-shop-toolbar">
                  <div className="ml-shop-toolbar-meta">
                    <div style={{ fontSize: "13.5px", color: "#7d879c" }}>
                      Menampilkan{" "}
                      <strong style={{ color: "#1d2a38" }}>{displayedMedicines.length}</strong> produk
                      {activeCategoryName ? (
                        <>
                          {" "}di <strong style={{ color: "#0f766e" }}>{activeCategoryName}</strong>
                        </>
                      ) : null}
                    </div>

                    <div className="ml-view-toggle ml-view-toggle-mobile">
                      <button
                        type="button"
                        className={`ml-view-btn ${viewMode === "grid" ? "active" : ""}`}
                        onClick={() => setViewMode("grid")}
                        aria-label="Tampilan Grid"
                        title="Tampilan Grid"
                      >
                        <LayoutGrid size={15} />
                      </button>
                      <button
                        type="button"
                        className={`ml-view-btn ${viewMode === "list" ? "active" : ""}`}
                        onClick={() => setViewMode("list")}
                        aria-label="Tampilan List"
                        title="Tampilan List"
                      >
                        <List size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="ml-shop-toolbar-controls">
                    <div className="ml-view-toggle ml-view-toggle-desktop">
                      <button
                        type="button"
                        className={`ml-view-btn ${viewMode === "grid" ? "active" : ""}`}
                        onClick={() => setViewMode("grid")}
                        aria-label="Tampilan Grid"
                        title="Tampilan Grid"
                      >
                        <LayoutGrid size={16} />
                      </button>
                      <button
                        type="button"
                        className={`ml-view-btn ${viewMode === "list" ? "active" : ""}`}
                        onClick={() => setViewMode("list")}
                        aria-label="Tampilan List"
                        title="Tampilan List"
                      >
                        <List size={16} />
                      </button>
                    </div>

                    <SelectDropdown
                      className="form-select ml-mobile-cat-select"
                      value={selectedCategory}
                      onChange={(e) => onSelectCategory && onSelectCategory(e.target.value)}
                      aria-label="Pilih Kategori Produk"
                    >
                      <option value="">Semua Kategori</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={String(cat.id)}>
                          {cat.name}
                        </option>
                      ))}
                    </SelectDropdown>

                    <SelectDropdown
                      className="form-select ml-shop-sort-select"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      aria-label="Urutkan Produk"
                    >
                      <option value="sold_desc">Urutkan: Terlaris</option>
                      <option value="price_asc">Harga Terendah</option>
                      <option value="price_desc">Harga Tertinggi</option>
                      <option value="name_asc">Nama A – Z</option>
                      <option value="stock">Stok Terbanyak</option>
                    </SelectDropdown>
                  </div>
                </div>

                {hasActiveFilters && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "16px",
                    }}
                  >
                    {activeCategoryName && (
                      <button
                        type="button"
                        onClick={() => onSelectCategory && onSelectCategory("")}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "4px 10px",
                          borderRadius: "999px",
                          fontSize: "12px",
                          fontWeight: 600,
                          border: "1px solid #99f6e4",
                          background: "#f0fdfa",
                          color: "#0f766e",
                          cursor: "pointer",
                        }}
                      >
                        Kategori: {activeCategoryName} <X size={12} />
                      </button>
                    )}
                    {searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onSearchChange) onSearchChange("");
                          loadCatalog("", selectedCategory);
                        }}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "4px 10px",
                          borderRadius: "999px",
                          fontSize: "12px",
                          fontWeight: 600,
                          border: "1px solid #99f6e4",
                          background: "#f0fdfa",
                          color: "#0f766e",
                          cursor: "pointer",
                        }}
                      >
                        Cari: &ldquo;{searchQuery.trim()}&rdquo; <X size={12} />
                      </button>
                    )}
                    {stockOnly && (
                      <button
                        type="button"
                        onClick={() => setStockOnly(false)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "4px 10px",
                          borderRadius: "999px",
                          fontSize: "12px",
                          fontWeight: 600,
                          border: "1px solid #99f6e4",
                          background: "#f0fdfa",
                          color: "#0f766e",
                          cursor: "pointer",
                        }}
                      >
                        Stok Tersedia <X size={12} />
                      </button>
                    )}
                  </div>
                )}

                {loading ? (
                  <div className="card" style={{ padding: "56px 20px", textAlign: "center", background: "#ffffff" }}>
                    <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
                    <p style={{ color: "#7d879c", fontSize: "0.9rem" }}>Memuat produk...</p>
                  </div>
                ) : displayedMedicines.length === 0 ? (
                  <div className="card" style={{ padding: "52px 20px", textAlign: "center", background: "#ffffff" }}>
                    <h3 style={{ fontSize: "1.1rem", marginBottom: "6px" }}>Produk Tidak Ditemukan</h3>
                    <p style={{ color: "#7d879c", fontSize: "0.9rem", marginBottom: "18px" }}>
                      Coba kata kunci atau kategori lain.
                    </p>
                    <div style={{ display: "inline-flex", gap: "10px", flexWrap: "wrap", justifyContent: "center" }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={resetAllFilters}
                      >
                        Tampilkan Semua Obat
                      </button>
                      <button
                        type="button"
                        className="ml-btn-pill-teal"
                        style={{ height: "40px", padding: "0 20px" }}
                        onClick={() => handleQuickAction("chat")}
                      >
                        Konsultasi Obat
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className={`ml-shop-grid ${viewMode === "list" ? "is-list" : ""}`}>
                    {displayedMedicines.map((med) => renderProductCard(med, "shop"))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* =========================================================
           BERANDA UTAMA (MEDILAZAR HOME 9 — TANPA TESTIMONI & PRATINJAU RINGKAS)
           ========================================================= */
        <>
          {/* 1. COMPACT HERO SEARCH SECTION */}
          <section className="ml-hero ml-hero--compact">
            <div className="ml-container">
              <div className="ml-hero-center">
                <h1 className="ml-hero-title">Apa yang Sedang Anda Cari?</h1>

                <form className="ml-hero-search" onSubmit={handleHeroSearchSubmit}>
                  <input
                    type="text"
                    className="ml-hero-search-input"
                    placeholder="Cari obat atau vitamin..."
                    value={searchQuery}
                    onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                  />

                  <button type="submit" className="ml-hero-search-btn" aria-label="Cari Produk">
                    <Search size={18} />
                  </button>
                </form>
              </div>
            </div>
          </section>

          {/* 2. PROMO POSTER CAROUSEL (GAYA K24KLIK / TOKOPEDIA) */}
          <section className="ml-promo-carousel-section">
            <div className="ml-container">
              <div
                className="ml-promo-carousel"
                onMouseEnter={() => setPromoPaused(true)}
                onMouseLeave={() => setPromoPaused(false)}
                onTouchStart={(e) => {
                  promoTouchStartX.current = e.touches?.[0]?.clientX ?? null;
                }}
                onTouchEnd={(e) => {
                  const startX = promoTouchStartX.current;
                  const endX = e.changedTouches?.[0]?.clientX ?? null;
                  promoTouchStartX.current = null;
                  if (startX === null || endX === null) return;
                  const delta = startX - endX;
                  if (Math.abs(delta) < 40) return;
                  if (delta > 0) {
                    setPromoIndex((prev) => (prev + 1) % PROMO_POSTERS.length);
                  } else {
                    setPromoIndex((prev) => (prev - 1 + PROMO_POSTERS.length) % PROMO_POSTERS.length);
                  }
                }}
              >
                {PROMO_POSTERS.map((poster, idx) => {
                  const isActive = idx === promoIndex;
                  const handlePosterClick = () => {
                    if (poster.categoryKeyword) {
                      const matchedCat = categories.find((c) =>
                        String(c.name || "").toLowerCase().includes(poster.categoryKeyword)
                      );
                      if (matchedCat) {
                        goCatalog({ search: "", category: String(matchedCat.id) });
                        return;
                      }
                    }
                    goCatalog({ search: "", category: "" });
                  };

                  return (
                    <div
                      key={poster.id}
                      className={`ml-promo-slide is-${poster.theme} ${isActive ? "is-active" : ""}`}
                      aria-hidden={!isActive}
                      onClick={handlePosterClick}
                      style={{ cursor: "pointer" }}
                    >
                      <img
                        src={poster.image}
                        alt={poster.title}
                        className="ml-promo-slide-img"
                      />
                      <div className="ml-promo-slide-scrim" />
                      <div className="ml-promo-slide-content">
                        <span className="ml-promo-badge">{poster.badge}</span>
                        <h2 className="ml-promo-title">{poster.title}</h2>
                        <p className="ml-promo-desc">{poster.desc}</p>
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  className="ml-promo-nav is-prev"
                  onClick={() =>
                    setPromoIndex((prev) => (prev - 1 + PROMO_POSTERS.length) % PROMO_POSTERS.length)
                  }
                  aria-label="Poster sebelumnya"
                >
                  <ChevronLeft size={20} />
                </button>
                <button
                  type="button"
                  className="ml-promo-nav is-next"
                  onClick={() => setPromoIndex((prev) => (prev + 1) % PROMO_POSTERS.length)}
                  aria-label="Poster berikutnya"
                >
                  <ChevronRight size={20} />
                </button>

                <div className="ml-promo-dots" role="tablist" aria-label="Pilih poster promo">
                  {PROMO_POSTERS.map((poster, idx) => (
                    <button
                      key={poster.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === promoIndex}
                      aria-label={poster.title}
                      className={`ml-promo-dot ${idx === promoIndex ? "is-active" : ""}`}
                      onClick={() => setPromoIndex(idx)}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 3. CARI BERDASARKAN KATEGORI (GAYA K24KLIK — IKON ATAS, TEKS RINGKAS DI BAWAH) */}
          <section className="ml-section-white" style={{ paddingTop: "48px", paddingBottom: "56px" }}>
            <div className="ml-container">
              <h2 className="ml-section-heading">Cari Berdasarkan Kategori</h2>

              <div className="ml-cat-cards-grid">
                {categories.slice(0, 6).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="ml-cat-card"
                    onClick={() => goCatalog({ search: "", category: String(cat.id) })}
                  >
                    <div className="ml-cat-illus">
                      <CategoryIllustration name={cat.name} />
                    </div>
                    <span className="ml-cat-card-name">{cat.name}</span>
                  </button>
                ))}

                <button
                  type="button"
                  className="ml-cat-card"
                  onClick={() => setShowAllCategoriesModal(true)}
                >
                  <div className="ml-cat-illus">
                    <span className="ml-cat-tile is-neutral" aria-hidden="true">
                      <LayoutGrid size={21} strokeWidth={1.75} />
                    </span>
                  </div>
                  <span className="ml-cat-card-name">Lihat Semua</span>
                </button>
              </div>
            </div>
          </section>

          {/* 4. PRATINJAU PRODUK PILIHAN (1 BARIS RINGKAS + TOMBOL KE HALAMAN KATALOG) */}
          <section className="ml-section-ice">
            <div className="ml-container">
              <h2 className="ml-section-heading">Produk Pilihan Harian</h2>

              {loading ? (
                <div className="card" style={{ padding: "44px 20px", textAlign: "center" }}>
                  <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
                  <p style={{ color: "#7d879c", fontSize: "0.9rem" }}>Memuat produk pilihan...</p>
                </div>
              ) : (
                <>
                  <div className="ml-product-grid">
                    {featuredMedicines.map((med) => renderProductCard(med, "home"))}
                  </div>

                  <div style={{ textAlign: "center", marginTop: "32px" }}>
                    <button
                      type="button"
                      className="ml-btn-outline-modern"
                      onClick={() => goCatalog({ search: "", category: "" })}
                    >
                      <span>Lihat Semua Produk</span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 5. PROFIL GERAI APOTEK HADINATA SAMPIT */}
          <section className="ml-about-section">
            <div className="ml-container">
              <div className="ml-about-card">
                <div className="ml-about-media">
                  <img
                    src="/medilazar/pharmacist-about.jpg"
                    alt="Apotek Hadinata Sampit"
                    className="ml-about-photo-clean"
                  />
                </div>

                <div className="ml-about-body">
                  <span className="ml-about-eyebrow">Tentang Apotek</span>
                  <h2 className="ml-about-title">Apotek Hadinata Sampit</h2>
                  <p className="ml-about-copy">
                    Obat resmi BPOM RI, vitamin, susu, dan alat kesehatan langsung dari gerai Sampit.
                  </p>

                  <div className="ml-about-info-grid">
                    <div className="ml-about-info-item">
                      <span className="ml-about-info-icon-box">
                        <Clock size={16} />
                      </span>
                      <div>
                        <strong>Jam Gerai</strong>
                        <span>Setiap hari, 07.00 – 21.00 WIB</span>
                      </div>
                    </div>

                    <div className="ml-about-info-item">
                      <span className="ml-about-info-icon-box">
                        <Truck size={16} />
                      </span>
                      <div>
                        <strong>Jam Pengantaran</strong>
                        <span>07.00–11.00 &amp; 13.00–16.30 WIB</span>
                      </div>
                    </div>

                    <div className="ml-about-info-item">
                      <span className="ml-about-info-icon-box">
                        <MapPin size={16} />
                      </span>
                      <div>
                        <strong>Alamat Gerai</strong>
                        <span>Gg. Kopi 1B, Mentawa Baru Hilir, Kec. Mentawa Baru Ketapang, Kabupaten Kotawaringin Timur, Kalimantan Tengah 74321</span>
                      </div>
                    </div>

                    <div className="ml-about-info-item">
                      <span className="ml-about-info-icon-box">
                        <CreditCard size={16} />
                      </span>
                      <div>
                        <strong>Metode Pembayaran</strong>
                        <span>QRIS, Transfer Bank &amp; COD</span>
                      </div>
                    </div>
                  </div>

                  <div className="ml-about-actions">
                    <button
                      type="button"
                      className="ml-about-btn-primary"
                      onClick={() => handleQuickAction("chat")}
                    >
                      <span>Konsultasi Sekarang</span>
                      <ArrowRight size={15} />
                    </button>
                    <a
                      href="https://www.google.com/maps/search/?api=1&query=-2.5364,112.9496"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-about-btn-secondary"
                    >
                      <MapPin size={15} />
                      <span>Lihat Lokasi</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* MODAL SEMUA KATEGORI (GAYA GRID K24KLIK) */}
      {showAllCategoriesModal && (
        <div className="modal-overlay" onClick={() => setShowAllCategoriesModal(false)}>
          <div
            className="modal-container ml-allcat-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: "1.15rem", margin: 0 }}>Semua Kategori</h3>
                <p style={{ fontSize: "0.82rem", color: "#64748b", margin: "4px 0 0" }}>
                  Pilih kategori untuk melihat daftar produk
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAllCategoriesModal(false)}
                style={{ padding: "6px" }}
                aria-label="Tutup"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <div className="ml-allcat-grid">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="ml-allcat-tile"
                    onClick={() => {
                      setShowAllCategoriesModal(false);
                      goCatalog({ search: "", category: String(cat.id) });
                    }}
                  >
                    <div className="ml-allcat-box">
                      <CategoryIllustration name={cat.name} />
                    </div>
                    <span className="ml-allcat-label">{cat.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CLEAN PRODUCT DETAIL MODAL */}
      {activeModalMed && (() => {
        const modalStock = getValidTotalStock(activeModalMed.batches || []);
        const modalPkg = getPackagingUnit(activeModalMed.name, activeModalMed.Category?.name, activeModalMed.desc);
        const isObatCapped = /\bobat\b/i.test(activeModalMed.Category?.name || "");
        const modalMaxQty = isObatCapped ? Math.min(10, Math.max(1, modalStock)) : Math.max(1, modalStock);
        return (
          <div className="modal-overlay" onClick={() => setActiveModalMed(null)}>
            <div className="modal-container" style={{ maxWidth: "540px" }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.75rem", color: "#6b7280", marginBottom: "2px" }}>
                    {activeModalMed.Category?.name || "Obat & Kesehatan"}
                  </div>
                  <h3>{activeModalMed.name}</h3>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveModalMed(null)}
                  aria-label="Tutup"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                {/* Compact Meta Strip */}
                <div className="ml-detail-meta-strip">
                  <span className={`ml-detail-pill ${modalStock > 0 ? "is-stock" : "is-empty"}`}>
                    {modalStock > 0 ? `Stok ${modalStock} ${modalPkg.unitLabel}` : "Stok habis"}
                  </span>
                  <span className="ml-detail-pill">
                    {modalPkg.form} ({modalPkg.unit.replace("/ ", "Per ")})
                  </span>
                  {Number(activeModalMed.sold_count) > 0 && (
                    <span className="ml-detail-pill">
                      Terjual {Number(activeModalMed.sold_count).toLocaleString("id-ID")}
                    </span>
                  )}
                </div>

                {/* Description */}
                <div className="ml-detail-desc-box">
                  <div className="ml-detail-desc-title">Aturan Pakai &amp; Keterangan Produk</div>
                  <p className="ml-detail-desc-text">
                    {activeModalMed.desc || "Gunakan sesuai petunjuk pada kemasan."}
                  </p>
                </div>

                {/* Compact 1-line Ask Row */}
                <div className="ml-detail-ask-row">
                  <span>Butuh info aturan pakai?</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const med = activeModalMed;
                      const payload = {
                        id: med.id,
                        name: med.name,
                        price: med.price,
                        image: med.image || "",
                        category: med.Category?.name || "Obat & Kesehatan",
                        stock: modalStock,
                        unit: modalPkg.unit,
                      };
                      setActiveModalMed(null);
                      if (onAskProduct) onAskProduct(payload);
                      else onNavigate(isAuthenticated ? "chat" : "login");
                    }}
                  >
                    <MessageSquare size={14} strokeWidth={1.7} /> Tanya Apoteker
                  </button>
                </div>
              </div>

              <div className="modal-footer ml-detail-footer">
                <div>
                  <div style={{ fontSize: "0.73rem", color: "#6b7280" }}>
                    Harga ({modalQty} {modalPkg.unit.replace("/ ", "")})
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: "1.15rem",
                      fontWeight: 600,
                      fontVariantNumeric: "tabular-nums",
                      color: "#111827",
                    }}
                  >
                    Rp {((activeModalMed.price || 0) * modalQty).toLocaleString("id-ID")}
                  </div>
                </div>

                <div className="ml-detail-footer-actions">
                  <div className="qty-control-pill">
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => setModalQty(Math.max(1, modalQty - 1))}
                    >
                      <Minus size={13} />
                    </button>
                    <span className="qty-value">{modalQty}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() =>
                        setModalQty(Math.min(modalMaxQty, modalQty + 1))
                      }
                      disabled={modalQty >= modalMaxQty}
                      title={isObatCapped ? "Maks. 10 unit untuk produk obat" : "Tambah kuantitas"}
                    >
                      <Plus size={13} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="ml-btn-pill-teal"
                    style={{ height: "40px", padding: "0 20px" }}
                    onClick={() => handleAdd(activeModalMed, modalQty)}
                    disabled={modalStock <= 0}
                  >
                    <ShoppingBag size={15} />
                    <span>Tambah ke Keranjang</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
