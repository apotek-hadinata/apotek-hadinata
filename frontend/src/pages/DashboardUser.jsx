import React, { useState, useEffect, useMemo } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import {
  ShoppingBag,
  MessageSquare,
  Package,
  Search,
  CheckCircle2,
  ArrowRight,
  X,
  Plus,
  Minus,
  Eye,
  Pill,
  HeartPulse,
  ShieldCheck,
  Thermometer,
  Sparkles,
  Stethoscope,
  Droplets,
  Star,
  ChevronRight,
  LayoutGrid,
  List,
} from "lucide-react";

// Satuan kemasan (/ Strip, / Botol, / Tube)
const getPackagingUnit = (name = "", category = "") => {
  const text = `${name} ${category}`.toLowerCase();
  if (
    text.includes("sirup") ||
    text.includes("ml") ||
    text.includes("suspensi") ||
    text.includes("cair") ||
    text.includes("obh") ||
    text.includes("tetes") ||
    text.includes("botol")
  ) {
    return { unit: "/ Botol", form: "SIRUP / CAIR" };
  }
  if (text.includes("salep") || text.includes("krim") || text.includes("gel") || text.includes("tube")) {
    return { unit: "/ Tube", form: "KRIM / TOPIKAL" };
  }
  if (text.includes("kapsul")) {
    return { unit: "/ Strip", form: "KAPSUL" };
  }
  return { unit: "/ Strip", form: "TABLET / KAPLET" };
};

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

const CATEGORY_CIRCLE_PALETTES = [
  { bg: "#F4F5F7", iconColor: "#24AEB1", Icon: Pill },
  { bg: "#F7F5EE", iconColor: "#D97706", Icon: Thermometer },
  { bg: "#EEF8F4", iconColor: "#3DA627", Icon: HeartPulse },
  { bg: "#EEF7FA", iconColor: "#0284C7", Icon: Droplets },
  { bg: "#FDF2F8", iconColor: "#EB3A7B", Icon: Sparkles },
  { bg: "#F0FDF4", iconColor: "#16A34A", Icon: ShieldCheck },
  { bg: "#EFF6FF", iconColor: "#2563EB", Icon: Stethoscope },
];

const FEATURED_BRANDS = [
  { name: "Sanmol", sub: "Pereda Demam & Nyeri", color: "#24AEB1" },
  { name: "Panadol", sub: "Analgesik Harian", color: "#1D2A38" },
  { name: "Enervon-C", sub: "Multivitamin & B-Kompleks", color: "#D97706" },
  { name: "Promag", sub: "Kenyamanan Lambung", color: "#16A34A" },
  { name: "OBH Combi", sub: "Batuk & Tenggorokan", color: "#0284C7" },
  { name: "Betadine", sub: "Antiseptik & P3K", color: "#EB3A7B" },
  { name: "Imboost", sub: "Daya Tahan Tubuh", color: "#84BE52" },
  { name: "Insto", sub: "Kesehatan Mata", color: "#0F766E" },
];

export const DashboardUser = ({
  mode = "home",
  onAddToCart,
  onNavigate,
  searchQuery = "",
  onSearchChange,
  selectedCategory = "",
  onSelectCategory,
  onOpenCatalog,
  searchTrigger = 0,
}) => {
  const { isAuthenticated } = useAuth();
  const { showToast } = useDialog();
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [sortBy, setSortBy] = useState("stock");
  const [viewMode, setViewMode] = useState("grid");
  const [maxPrice, setMaxPrice] = useState(0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [activeModalMed, setActiveModalMed] = useState(null);
  const [modalQty, setModalQty] = useState(1);

  const loadCatalog = async (overrideSearch, overrideCat) => {
    try {
      setLoading(true);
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
      console.error("Gagal mengambil katalog obat:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, [mode, selectedCategory, searchTrigger]);

  const catalogMaxPrice = useMemo(() => {
    const highest = medicines.reduce((max, m) => Math.max(max, Number(m.price || 0)), 0);
    return Math.max(100000, Math.ceil(highest / 10000) * 10000);
  }, [medicines]);

  const effectiveMaxPrice = maxPrice > 0 ? maxPrice : catalogMaxPrice;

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

    if (mode === "catalog" && maxPrice > 0) {
      list = list.filter((m) => Number(m.price || 0) <= maxPrice);
    }

    list.sort((a, b) => {
      const stockA = getValidTotalStock(a.batches || []);
      const stockB = getValidTotalStock(b.batches || []);
      if (sortBy === "price_asc") return Number(a.price || 0) - Number(b.price || 0);
      if (sortBy === "price_desc") return Number(b.price || 0) - Number(a.price || 0);
      if (sortBy === "name_asc") return (a.name || "").localeCompare(b.name || "");
      return stockB - stockA;
    });

    return list;
  }, [medicines, mode, searchQuery, sortBy, maxPrice]);

  const featuredMedicines = useMemo(() => displayedMedicines.slice(0, 5), [displayedMedicines]);

  const wellnessMedicines = useMemo(() => {
    const matched = medicines.filter((m) => {
      const text = `${m.name || ""} ${m.Category?.name || ""}`.toLowerCase();
      return (
        text.includes("vitamin") ||
        text.includes("suplemen") ||
        text.includes("imun") ||
        text.includes("enervon") ||
        text.includes("imboost") ||
        text.includes("betadine") ||
        text.includes("insto")
      );
    });
    const list = matched.length >= 4 ? matched : medicines.slice(5, 10);
    return list.slice(0, 5);
  }, [medicines]);

  const goCatalog = (opts = {}) => {
    if (onOpenCatalog) {
      onOpenCatalog(opts);
    } else {
      onNavigate("catalog");
    }
  };

  const handleFilterByKeyword = (keyword) => {
    const cat = categories.find((c) => c.name?.toLowerCase().includes(keyword.toLowerCase()));
    if (cat) {
      goCatalog({ search: "", category: String(cat.id) });
    } else {
      goCatalog({ search: keyword, category: "" });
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
    const pkg = getPackagingUnit(med.name, med.Category?.name);
    const isShop = variant === "shop";

    const imageEl = med.image ? (
      <img src={med.image} alt={med.name} />
    ) : (
      <div className="k24-pack-box" style={{ maxWidth: "180px" }}>
        <div className="k24-pack-header">
          <span>{pkg.form}</span>
        </div>
        <div className="k24-pack-brand">{med.name}</div>
        <div className="k24-pack-footer">
          <span>APOTEK HADINATA</span>
        </div>
      </div>
    );

    const openDetail = () => {
      setActiveModalMed(med);
      setModalQty(1);
    };

    const detailsBlock = (
      <div style={{ flex: 1 }}>
        <div className="ml-product-cat">{med.Category?.name || "Obat & Kesehatan"}</div>

        <h3 className="ml-product-title" title={med.name} onClick={openDetail}>
          {med.name}
        </h3>

        <div className="ml-stars-row" aria-label="Rating 5 bintang">
          {[0, 1, 2, 3, 4].map((i) => (
            <Star key={i} size={12} fill="#FFB400" color="#FFB400" />
          ))}
        </div>

        <div className="ml-price-row">
          <span className="ml-price-val">Rp {Number(med.price || 0).toLocaleString("id-ID")}</span>
          <span className="ml-price-unit">{pkg.unit}</span>
        </div>
      </div>
    );

    const ctaButton = (
      <button
        type="button"
        className="ml-atc-pill"
        onClick={() => handleAdd(med, 1)}
        disabled={isOutOfStock}
      >
        <span className="ml-atc-circle">
          <ShoppingBag size={16} />
        </span>
        <span>{isOutOfStock ? "Stok Habis" : "Tambah ke Troli"}</span>
      </button>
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
              <span style={{ color: "#1d2a38", fontWeight: 700 }}>Katalog Obat</span>
            </div>

            <div className="ml-shop-layout">
              {/* LEFT SIDEBAR: KATEGORI + FILTER HARGA */}
              <aside className="ml-shop-sidebar">
                <div className="ml-sidebar-card">
                  <h2 className="ml-sidebar-title">Categories</h2>
                  <div className="ml-sidebar-cat-list">
                    <button
                      type="button"
                      className={`ml-sidebar-cat-btn ${selectedCategory === "" ? "active" : ""}`}
                      onClick={() => onSelectCategory && onSelectCategory("")}
                    >
                      <ChevronRight size={14} color="#7d879c" />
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

                <div className="ml-sidebar-card">
                  <h2 className="ml-sidebar-title">Filter</h2>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadCatalog();
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      border: "1px solid #eaeaea",
                      borderRadius: "6px",
                      padding: "6px 10px",
                      marginBottom: "16px",
                      background: "#f7f8fa",
                    }}
                  >
                    <input
                      type="text"
                      placeholder="Cari nama obat..."
                      value={searchQuery}
                      onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                      style={{
                        border: "none",
                        background: "transparent",
                        outline: "none",
                        fontSize: "13px",
                        flex: 1,
                        minWidth: 0,
                        color: "#1d2a38",
                      }}
                    />
                    <Search size={14} color="#7d879c" />
                  </form>

                  <label
                    htmlFor="price-range-slider"
                    style={{ fontSize: "13px", fontWeight: 600, color: "#1d2a38", display: "block" }}
                  >
                    Batas Maksimal Harga
                  </label>
                  <input
                    id="price-range-slider"
                    type="range"
                    min={5000}
                    max={catalogMaxPrice}
                    step={5000}
                    value={effectiveMaxPrice}
                    onChange={(e) => setMaxPrice(Number(e.target.value))}
                    className="ml-price-slider"
                  />
                  <div style={{ fontSize: "13px", color: "#7d879c" }}>
                    Harga: <strong style={{ color: "#1d2a38" }}>Rp 0 — Rp {effectiveMaxPrice.toLocaleString("id-ID")}</strong>
                  </div>

                  {(selectedCategory || searchQuery.trim() || maxPrice > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMaxPrice(0);
                        if (onSelectCategory) onSelectCategory("");
                        if (onSearchChange) onSearchChange("");
                        loadCatalog("", "");
                      }}
                      style={{
                        marginTop: "16px",
                        width: "100%",
                        padding: "8px 12px",
                        borderRadius: "6px",
                        border: "1px solid #dce2ea",
                        background: "#ffffff",
                        color: "#1d2a38",
                        fontSize: "13px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              </aside>

              {/* RIGHT MAIN CONTENT: TOOLBAR + 3-COLUMN WHITE CARDS */}
              <div>
                <div className="ml-shop-toolbar">
                  <div style={{ fontSize: "14px", color: "#7d879c" }}>
                    Menampilkan{" "}
                    <strong style={{ color: "#1d2a38" }}>
                      {displayedMedicines.length === 0 ? "0" : `1–${displayedMedicines.length}`}
                    </strong>{" "}
                    dari <strong style={{ color: "#1d2a38" }}>{displayedMedicines.length}</strong> produk
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <div className="ml-view-toggle">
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

                    <select
                      className="form-select"
                      style={{
                        width: "auto",
                        height: "38px",
                        background: "#ffffff",
                        borderRadius: "4px",
                        padding: "0 14px",
                        fontSize: "13.5px",
                        borderColor: "#eaeaea",
                        color: "#1d2a38",
                      }}
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      aria-label="Urutkan Produk"
                    >
                      <option value="stock">Urutan Default</option>
                      <option value="price_asc">Harga: Terendah - Tertinggi</option>
                      <option value="price_desc">Harga: Tertinggi - Terendah</option>
                      <option value="name_asc">Nama Produk: A - Z</option>
                    </select>
                  </div>
                </div>

                {loading ? (
                  <div className="card" style={{ padding: "56px 20px", textAlign: "center", background: "#ffffff" }}>
                    <div className="spinner" style={{ margin: "0 auto 12px" }}></div>
                    <p style={{ color: "#7d879c", fontSize: "0.9rem" }}>Memuat katalog obat...</p>
                  </div>
                ) : displayedMedicines.length === 0 ? (
                  <div className="card" style={{ padding: "52px 20px", textAlign: "center", background: "#ffffff" }}>
                    <h3 style={{ fontSize: "1.1rem", marginBottom: "6px" }}>Obat Tidak Ditemukan</h3>
                    <p style={{ color: "#7d879c", fontSize: "0.9rem", marginBottom: "18px" }}>
                      Tidak ada produk yang cocok dengan filter Anda.
                    </p>
                    <div style={{ display: "inline-flex", gap: "10px", flexWrap: "wrap", justifyContent: "center" }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setMaxPrice(0);
                          if (onSelectCategory) onSelectCategory("");
                          if (onSearchChange) onSearchChange("");
                          loadCatalog("", "");
                        }}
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
          {/* 1. HERO SECTION */}
          <section className="ml-hero">
            <div className="ml-container">
              <div className="ml-hero-center">
                <h1 className="ml-hero-title">Apa yang Sedang Anda Cari?</h1>
                <p className="ml-hero-sub">Apotek resmi yang siap mengantar langsung ke rumah Anda</p>

                <form className="ml-hero-search" onSubmit={handleHeroSearchSubmit}>
                  <select
                    className="ml-hero-cat-select"
                    value={selectedCategory}
                    onChange={(e) => onSelectCategory && onSelectCategory(e.target.value)}
                    aria-label="Pilih Kategori"
                  >
                    <option value="">Semua Kategori</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={String(cat.id)}>
                        {cat.name}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    className="ml-hero-search-input"
                    placeholder="Cari obat, vitamin, atau suplemen..."
                    value={searchQuery}
                    onChange={(e) => onSearchChange && onSearchChange(e.target.value)}
                  />

                  <button type="submit" className="ml-hero-search-btn" aria-label="Cari Obat">
                    <Search size={18} />
                  </button>
                </form>
              </div>
            </div>

            {/* 5-Column Quick Service Strip */}
            <div className="ml-service-strip">
              <div className="ml-container">
                <div className="ml-service-grid">
                  <button
                    type="button"
                    className="ml-service-item"
                    onClick={() => goCatalog({ search: "", category: "" })}
                  >
                    <span className="ml-service-circle" style={{ background: "#41CDCF" }}>
                      <Pill size={19} />
                    </span>
                    <span className="ml-service-name">Obat &amp; Terapi</span>
                    <span className="ml-service-desc">Produk resmi BPOM</span>
                  </button>

                  <button
                    type="button"
                    className="ml-service-item"
                    onClick={() => handleFilterByKeyword("Vitamin")}
                  >
                    <span className="ml-service-circle" style={{ background: "#F54F9A" }}>
                      <HeartPulse size={19} />
                    </span>
                    <span className="ml-service-name">Vitamin &amp; Imun</span>
                    <span className="ml-service-desc">Suplemen kesehatan</span>
                  </button>

                  <button
                    type="button"
                    className="ml-service-item"
                    onClick={() => handleQuickAction("chat")}
                  >
                    <span className="ml-service-circle" style={{ background: "#83C847" }}>
                      <MessageSquare size={19} />
                    </span>
                    <span className="ml-service-name">Konsultasi Obat</span>
                    <span className="ml-service-desc">Tanya dosis &amp; pakai</span>
                  </button>

                  <button
                    type="button"
                    className="ml-service-item"
                    onClick={() => handleQuickAction("orders")}
                  >
                    <span className="ml-service-circle" style={{ background: "#51ACF6" }}>
                      <Package size={19} />
                    </span>
                    <span className="ml-service-name">Lacak Pesanan</span>
                    <span className="ml-service-desc">Pantau status antar</span>
                  </button>

                  <button
                    type="button"
                    className="ml-service-item"
                    onClick={() => handleQuickAction("cart")}
                  >
                    <span className="ml-service-circle" style={{ background: "#FFB61B" }}>
                      <ShoppingBag size={19} />
                    </span>
                    <span className="ml-service-name">Troli Belanja</span>
                    <span className="ml-service-desc">Transfer, QRIS &amp; COD</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 2. 4-COLUMN PROMO BANNER STRIP */}
          <section className="ml-section-white" style={{ paddingBottom: "28px" }}>
            <div className="ml-container">
              <div className="ml-promo-grid">
                <div
                  className="ml-promo-card"
                  style={{ background: "linear-gradient(135deg, #00B4DB 0%, #38D3F0 100%)" }}
                  onClick={() => goCatalog({ search: "", category: "" })}
                >
                  <div>
                    <div className="ml-promo-eyebrow">KEBUTUHAN HARIAN</div>
                    <div className="ml-promo-title">Semua Obat di Satu Tempat</div>
                  </div>
                  <div className="ml-promo-cta">
                    <span className="ml-promo-cta-circle">
                      <ArrowRight size={15} />
                    </span>
                    <span>BELANJA</span>
                  </div>
                  <Pill size={96} className="ml-promo-deco" />
                </div>

                <div
                  className="ml-promo-card"
                  style={{ background: "linear-gradient(135deg, #3DA627 0%, #68C23B 100%)" }}
                  onClick={() => goCatalog({ search: "", category: "" })}
                >
                  <div>
                    <div className="ml-promo-eyebrow">GRATIS ONGKOS KIRIM</div>
                    <div className="ml-promo-title">Belanja Min. Rp 150.000</div>
                  </div>
                  <div className="ml-promo-cta">
                    <span className="ml-promo-cta-circle">
                      <ArrowRight size={15} />
                    </span>
                    <span>BELANJA</span>
                  </div>
                  <ShieldCheck size={96} className="ml-promo-deco" />
                </div>

                <div
                  className="ml-promo-card"
                  style={{ background: "linear-gradient(135deg, #C21E79 0%, #F15E7B 100%)" }}
                  onClick={() => handleFilterByKeyword("Vitamin")}
                >
                  <div>
                    <div className="ml-promo-eyebrow">PILIHAN KELUARGA</div>
                    <div className="ml-promo-title">Vitamin &amp; Daya Tahan</div>
                  </div>
                  <div className="ml-promo-cta">
                    <span className="ml-promo-cta-circle">
                      <ArrowRight size={15} />
                    </span>
                    <span>BELANJA</span>
                  </div>
                  <HeartPulse size={96} className="ml-promo-deco" />
                </div>

                <div
                  className="ml-promo-card"
                  style={{ background: "linear-gradient(135deg, #72BD2A 0%, #A1DA46 100%)" }}
                  onClick={() => handleQuickAction("chat")}
                >
                  <div>
                    <div className="ml-promo-eyebrow">LAYANAN KONSULTASI</div>
                    <div className="ml-promo-title">Tanya Admin Apotek Gratis</div>
                  </div>
                  <div className="ml-promo-cta">
                    <span className="ml-promo-cta-circle">
                      <ArrowRight size={15} />
                    </span>
                    <span>KONSULTASI</span>
                  </div>
                  <MessageSquare size={96} className="ml-promo-deco" />
                </div>
              </div>
            </div>
          </section>

          {/* 3. POPULAR CATEGORIES CIRCULAR ROW */}
          <section className="ml-section-white" style={{ paddingTop: "32px", paddingBottom: "64px" }}>
            <div className="ml-container">
              <h2 className="ml-section-heading">Kategori Populer</h2>

              <div className="ml-cat-scroll">
                <button
                  type="button"
                  className="ml-cat-item"
                  onClick={() => goCatalog({ search: "", category: "" })}
                >
                  <span className="ml-cat-circle" style={{ background: "#EEF7FA", color: "#24AEB1" }}>
                    <Stethoscope size={42} strokeWidth={1.6} />
                  </span>
                  <span className="ml-cat-label">Semua Produk</span>
                </button>

                {categories.slice(0, 6).map((cat, idx) => {
                  const pal = CATEGORY_CIRCLE_PALETTES[idx % CATEGORY_CIRCLE_PALETTES.length];
                  const Icon = pal.Icon;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className="ml-cat-item"
                      onClick={() => goCatalog({ search: "", category: String(cat.id) })}
                    >
                      <span
                        className="ml-cat-circle"
                        style={{ background: pal.bg, color: pal.iconColor }}
                      >
                        <Icon size={42} strokeWidth={1.6} />
                      </span>
                      <span className="ml-cat-label">{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 4. PRATINJAU PRODUK PILIHAN (1 BARIS RINGKAS + TOMBOL KE HALAMAN KATALOG) */}
          <section className="ml-section-ice">
            <div className="ml-container">
              <h2 className="ml-section-heading">Produk Obat Pilihan Harian</h2>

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

                  <div style={{ textAlign: "center", marginTop: "36px" }}>
                    <button
                      type="button"
                      className="ml-btn-pill-teal"
                      onClick={() => goCatalog({ search: "", category: "" })}
                    >
                      <span>Lihat Semua Obat ({medicines.length})</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* 5. FULL-WIDTH MID-PAGE GREEN BOKEH BANNER */}
          <section className="ml-mid-banner">
            <div className="ml-container">
              <div className="ml-mid-content">
                <div className="ml-mid-eyebrow">APOTEK HADINATA SAMPIT</div>
                <h2 className="ml-mid-title">Obat bebas &amp; vitamin resmi diantar kurir apotek</h2>
                <div className="ml-mid-offer">GRATIS ONGKOS KIRIM MIN. BELANJA RP 150.000</div>
                <button
                  type="button"
                  className="ml-btn-pill-white"
                  onClick={() => goCatalog({ search: "", category: "" })}
                >
                  <span>Belanja Sekarang</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </section>

          {/* 6. PRODUCT SHOWCASE #2 — DAILY WELL-BEING (ICE BLUE #EEF6FB) */}
          {wellnessMedicines.length > 0 && (
            <section className="ml-section-ice">
              <div className="ml-container">
                <h2 className="ml-section-heading">Vitamin &amp; Kesehatan Harian</h2>
                <div className="ml-product-grid">
                  {wellnessMedicines.map((med) => renderProductCard(med, "home"))}
                </div>

                <div style={{ textAlign: "center", marginTop: "36px" }}>
                  <button
                    type="button"
                    className="ml-btn-pill-teal"
                    onClick={() => handleFilterByKeyword("Vitamin")}
                  >
                    <span>Jelajahi Vitamin &amp; Suplemen</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 7. HEALTH ADVICE 2-COLUMN FEATURE CARDS (#F7F8FA) */}
          <section className="ml-section-soft" style={{ paddingBottom: "40px" }}>
            <div className="ml-container">
              <h2 className="ml-section-heading">Tips &amp; Edukasi Kesehatan</h2>

              <div className="ml-advice-grid">
                <div className="ml-advice-card">
                  <div>
                    <h3 className="ml-advice-title">Atasi Flu &amp; Alergi</h3>
                    <p className="ml-advice-desc">
                      Sediaan pereda flu, batuk, dan alergi resmi BPOM untuk membantu pemulihan lebih nyaman.
                    </p>
                    <button
                      type="button"
                      className="ml-btn-pill-teal"
                      onClick={() => handleFilterByKeyword("Batuk")}
                    >
                      <span>Obat Flu &amp; Batuk</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                  <img
                    src="/medilazar/advice-herbal.jpg"
                    alt="Perawatan Herbal & Alergi"
                    className="ml-advice-img"
                  />
                </div>

                <div className="ml-advice-card">
                  <div>
                    <h3 className="ml-advice-title">Jaga Imun Setiap Hari</h3>
                    <p className="ml-advice-desc">
                      Multivitamin &amp; suplemen harian terpercaya untuk menjaga stamina keluarga Anda setiap hari.
                    </p>
                    <button
                      type="button"
                      className="ml-btn-pill-teal"
                      onClick={() => handleFilterByKeyword("Vitamin")}
                    >
                      <span>Vitamin &amp; Suplemen</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                  <img
                    src="/medilazar/advice-vitamin.jpg"
                    alt="Vitamin dan Suplemen Harian"
                    className="ml-advice-img"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 8. ABOUT / RETAIL PHARMACY SPLIT SECTION (#F7F8FA) */}
          <section className="ml-section-soft" style={{ paddingTop: "40px", paddingBottom: "44px" }}>
            <div className="ml-container">
              <div className="ml-about-split">
                <div className="ml-about-photo-wrap">
                  <img
                    src="/medilazar/pharmacist-about.jpg"
                    alt="Apotek Hadinata Sampit"
                    className="ml-about-photo"
                  />
                </div>

                <div>
                  <div className="ml-about-eyebrow">SELAMAT DATANG DI APOTEK HADINATA</div>
                  <h2 className="ml-about-title">Apotek Terpercaya di Sampit</h2>
                  <p className="ml-about-copy">
                    Apotek Hadinata menghadirkan layanan pemesanan obat bebas, vitamin, dan kebutuhan P3K secara online langsung dari gerai fisik kami di Sampit dengan pengiriman cepat oleh kurir internal apotek.
                  </p>

                  <div className="ml-about-feature">
                    <div
                      className="ml-about-orb"
                      style={{
                        background: "radial-gradient(circle at 30% 30%, #ECFCCB, #D9F99D)",
                        color: "#4D7C0F",
                      }}
                    >
                      <ShieldCheck size={26} strokeWidth={1.8} />
                    </div>
                    <div>
                      <h4 style={{ fontSize: "17px", fontWeight: 700, marginBottom: "4px" }}>
                        Jaminan Produk Resmi BPOM
                      </h4>
                      <p style={{ fontSize: "14px", color: "#7d879c", lineHeight: 1.6 }}>
                        Seluruh obat dan suplemen berasal dari distributor resmi dengan pemeriksaan kualitas berkala.
                      </p>
                    </div>
                  </div>

                  <div className="ml-about-feature" style={{ marginBottom: "28px" }}>
                    <div
                      className="ml-about-orb"
                      style={{
                        background: "radial-gradient(circle at 30% 30%, #E0F2FE, #BAE6FD)",
                        color: "#0284C7",
                      }}
                    >
                      <MessageSquare size={24} strokeWidth={1.8} />
                    </div>
                    <div>
                      <h4 style={{ fontSize: "17px", fontWeight: 700, marginBottom: "4px" }}>
                        Konsultasi Obat Langsung
                      </h4>
                      <p style={{ fontSize: "14px", color: "#7d879c", lineHeight: 1.6 }}>
                        Tanyakan dosis, aturan pakai, maupun kecocokan obat non-resep melalui live chat apotek.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="ml-btn-pill-teal"
                    onClick={() => handleQuickAction("chat")}
                  >
                    <span>Konsultasi Sekarang</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 9. FEATURED BRANDS 4x2 GRID (#F7F8FA) */}
          <section className="ml-section-soft" style={{ paddingTop: "32px" }}>
            <div className="ml-container">
              <h2 className="ml-section-heading">Merek Farmasi Populer</h2>
              <div className="ml-brands-grid">
                {FEATURED_BRANDS.map((brand) => (
                  <button
                    key={brand.name}
                    type="button"
                    className="ml-brand-card"
                    onClick={() => handleFilterByKeyword(brand.name)}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: "22px",
                        fontWeight: 800,
                        color: brand.color,
                        letterSpacing: "-0.02em",
                      }}
                    >
                      {brand.name}
                    </span>
                    <span style={{ fontSize: "12px", color: "#7d879c" }}>{brand.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      {/* CLEAN PRODUCT DETAIL MODAL */}
      {activeModalMed && (
        <div className="modal-overlay" onClick={() => setActiveModalMed(null)}>
          <div className="modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ fontSize: "12px", color: "#7d879c", marginBottom: "4px" }}>
                  {activeModalMed.Category?.name || "Obat & Kesehatan"}
                </div>
                <h3 style={{ fontSize: "1.2rem" }}>{activeModalMed.name}</h3>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setActiveModalMed(null)}
                style={{ padding: "6px" }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <div
                style={{
                  background: "#f7f8fa",
                  border: "1px solid #eaeaea",
                  borderRadius: "8px",
                  padding: "14px 16px",
                  marginBottom: "18px",
                }}
              >
                <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "#1d2a38", marginBottom: "4px" }}>
                  Indikasi, Dosis &amp; Aturan Pakai
                </div>
                <p style={{ color: "#7d879c", fontSize: "0.88rem", lineHeight: 1.6 }}>
                  {activeModalMed.desc ||
                    "Gunakan obat ini sesuai aturan pakai pada kemasan atau konsultasikan dosis yang tepat melalui fitur Chat Apotek Hadinata."}
                </p>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                  padding: "12px 14px",
                  background: "#ffffff",
                  border: "1px solid #eaeaea",
                  borderRadius: "8px",
                  fontSize: "0.84rem",
                }}
              >
                <div>
                  <span style={{ color: "#7d879c", fontSize: "0.75rem", display: "block" }}>
                    Ketersediaan Stok
                  </span>
                  <strong
                    style={{
                      color:
                        getValidTotalStock(activeModalMed.batches || []) > 0
                          ? "#24aeb1"
                          : "var(--color-danger)",
                    }}
                  >
                    {getValidTotalStock(activeModalMed.batches || []) > 0
                      ? `${getValidTotalStock(activeModalMed.batches || [])} unit siap kirim`
                      : "Stok habis"}
                  </strong>
                </div>
                <div>
                  <span style={{ color: "#7d879c", fontSize: "0.75rem", display: "block" }}>
                    Kemasan / Satuan
                  </span>
                  <strong>
                    {getPackagingUnit(activeModalMed.name, activeModalMed.Category?.name).form} (
                    {getPackagingUnit(activeModalMed.name, activeModalMed.Category?.name).unit.replace("/ ", "Per ")})
                  </strong>
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: "0.74rem", color: "#7d879c" }}>
                  Harga ({modalQty}{" "}
                  {getPackagingUnit(activeModalMed.name, activeModalMed.Category?.name).unit.replace("/ ", "")})
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "1.22rem",
                    fontWeight: 800,
                    color: "#eb3a7b",
                  }}
                >
                  Rp {((activeModalMed.price || 0) * modalQty).toLocaleString("id-ID")}
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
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
                      setModalQty(
                        Math.min(10, Math.max(1, getValidTotalStock(activeModalMed.batches || [])), modalQty + 1)
                      )
                    }
                    disabled={modalQty >= Math.min(10, getValidTotalStock(activeModalMed.batches || []))}
                  >
                    <Plus size={13} />
                  </button>
                </div>

                <button
                  type="button"
                  className="ml-btn-pill-teal"
                  style={{ height: "42px", padding: "0 22px" }}
                  onClick={() => handleAdd(activeModalMed, modalQty)}
                  disabled={getValidTotalStock(activeModalMed.batches || []) <= 0}
                >
                  <ShoppingBag size={15} />
                  <span>Tambah ke Troli</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
