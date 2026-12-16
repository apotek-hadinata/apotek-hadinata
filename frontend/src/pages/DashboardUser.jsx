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
  ArrowRight,
  X,
  Plus,
  Minus,
  Eye,
  MapPin,
  Clock,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  SlidersHorizontal,
  Check,
  Pill,
  Milk,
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

// Mapping ikon & warna kategori agar seragam antara daftar kategori dan placeholder produk
const getCategoryIconMeta = (name = "") => {
  const n = String(name || "").toLowerCase();
  if (n.includes("susu") || n.includes("nutrisi")) {
    return { Icon: Milk, tone: "is-susu" };
  }
  if (n.includes("vitamin") || n.includes("suplemen") || n.includes("imun")) {
    return { Icon: ShieldPlus, tone: "is-vitamin" };
  }
  if (n.includes("ibu") || n.includes("bayi") || n.includes("anak")) {
    return { Icon: Baby, tone: "is-baby" };
  }
  if (n.includes("p3k") || n.includes("kulit") || n.includes("antiseptik")) {
    return { Icon: BriefcaseMedical, tone: "is-p3k" };
  }
  if (n.includes("alat") || n.includes("kesehatan") || n.includes("alkes")) {
    return { Icon: Stethoscope, tone: "is-alkes" };
  }
  return { Icon: Pill, tone: "is-obat" };
};

// Placeholder produk bersih tanpa kotak pembungkus, mengikuti ikon & warna kategori
const MedicinePackVisual = ({ category = "" }) => {
  const { Icon, tone } = getCategoryIconMeta(category);
  return (
    <div className={`ml-pack-art ${tone}`} aria-hidden="true">
      <Icon size={36} strokeWidth={1.65} className="ml-pack-icon" />
    </div>
  );
};

// Ikon kategori bersih dengan pewarnaan hidup per kategori
const CategoryIllustration = ({ name = "" }) => {
  const { Icon, tone } = getCategoryIconMeta(name);
  return (
    <span className={`ml-cat-tile ${tone}`} aria-hidden="true">
      <Icon size={26} strokeWidth={1.85} />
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
  const { isAuthenticated, role } = useAuth();
  const isStaff = isAuthenticated && role !== "user";
  const { showToast } = useDialog();
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [sortBy, setSortBy] = useState("sold_desc");
  const [viewMode, setViewMode] = useState("grid");
  const [stockOnly, setStockOnly] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const cartToastTimerRef = useRef(null);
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
  const drawerFilterCount = (selectedCategory ? 1 : 0) + (stockOnly ? 1 : 0);

  // Tutup panel filter dengan tombol Escape & kunci scroll latar saat terbuka
  useEffect(() => {
    if (!filterDrawerOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") setFilterDrawerOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [filterDrawerOpen]);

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

    if (isStaff) {
      showToast("Mode pratinjau staf: hanya akun Pelanggan yang dapat menambah obat ke keranjang.", "warning");
      return;
    }

    const totalStock = getValidTotalStock(med.batches || []);
    if (totalStock <= 0) {
      showToast("Stok obat saat ini sedang habis.", "warning");
      return;
    }

    try {
      await api.addToCart(med.id, qty);
      setMessage(`${qty}× ${med.name} ditambahkan`);
      if (onAddToCart) onAddToCart();
      if (activeModalMed) setActiveModalMed(null);
      if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
      cartToastTimerRef.current = setTimeout(() => setMessage(""), 3200);
    } catch (err) {
      showToast(err.message || "Gagal menambahkan obat ke keranjang.", "error");
    }
  };

  const handleQuickAction = (targetTab) => {
    if (!isAuthenticated) {
      onNavigate("login");
    } else if (isStaff && ["cart", "orders", "chat"].includes(targetTab)) {
      showToast("Mode pratinjau staf: fitur ini hanya tersedia untuk akun Pelanggan.", "warning");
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
      <MedicinePackVisual category={med.Category?.name} />
    );

    const openDetail = () => {
      setActiveModalMed(med);
      setModalQty(1);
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

        <div className="ml-card-bottom-row">
          <div className="ml-price-row">
            <span className="ml-price-val">Rp {Number(med.price || 0).toLocaleString("id-ID")}</span>
            <span className="ml-price-unit">{pkg.unit}</span>
            {Number(med.sold_count) > 0 && (
              <span className="ml-price-sold">
                Terjual {Number(med.sold_count).toLocaleString("id-ID")}
              </span>
            )}
          </div>

          {!isStaff && (
            <button
              type="button"
              className="ml-atc-icon-btn"
              onClick={() => handleAdd(med, 1)}
              disabled={isOutOfStock}
              title={isOutOfStock ? "Stok habis" : "Tambah ke keranjang"}
              aria-label={isOutOfStock ? `${med.name} stok habis` : `Tambah ${med.name} ke keranjang`}
            >
              <ShoppingBag size={16} strokeWidth={1.8} />
            </button>
          )}
        </div>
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
      </div>
    );
  };

  return (
    <div className="animate-fade-in">
      {/* Toast Notification */}
      {message && (
        <div className="ml-cart-pill-toast" role="status" aria-live="polite">
          <span className="ml-cart-pill-check" aria-hidden="true">
            <Check size={13} strokeWidth={2.6} />
          </span>
          <span className="ml-cart-pill-text">{message}</span>
          <span className="ml-cart-pill-divider" aria-hidden="true" />
          <button
            type="button"
            className="ml-cart-pill-action"
            onClick={() => {
              setMessage("");
              onNavigate("cart");
            }}
          >
            <span>Keranjang</span>
            <ArrowRight size={13} strokeWidth={2.2} />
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
              <div>
                {/* COMPACT UNIFIED FILTER & SEARCH BAR (DESKTOP + MOBILE) */}
                <div className="ml-shop-filter-bar">
                  <div className="ml-shop-top-row">
                    <form
                      className="ml-catalog-search"
                      onSubmit={(e) => {
                        e.preventDefault();
                        loadCatalog();
                      }}
                    >
                      <Search size={17} color="#64748b" style={{ flexShrink: 0 }} />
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

                    <div className="ml-shop-top-controls">
                      <button
                        type="button"
                        className={`ml-filter-trigger-btn ${drawerFilterCount > 0 ? "is-active" : ""}`}
                        onClick={() => setFilterDrawerOpen(true)}
                        aria-haspopup="dialog"
                        aria-expanded={filterDrawerOpen}
                      >
                        <SlidersHorizontal size={15} />
                        <span>Filter</span>
                        {drawerFilterCount > 0 && (
                          <span className="ml-filter-badge">{drawerFilterCount}</span>
                        )}
                      </button>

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
                    </div>
                  </div>
                </div>

                {/* Baris Info Ringkas (Jumlah Produk + Filter Aktif) */}
                <div className="ml-shop-meta-row">
                  <div className="ml-shop-meta-count">
                    Menampilkan{" "}
                    <strong style={{ color: "#1d2a38" }}>{displayedMedicines.length}</strong> produk
                    {activeCategoryName ? (
                      <>
                        {" "}di <strong style={{ color: "#0f766e" }}>{activeCategoryName}</strong>
                      </>
                    ) : null}
                    {searchQuery.trim() ? (
                      <>
                        {" "}untuk &ldquo;<strong>{searchQuery.trim()}</strong>&rdquo;
                      </>
                    ) : null}
                  </div>

                  {hasActiveFilters && (
                    <div className="ml-shop-active-tags">
                      {activeCategoryName && (
                        <button
                          type="button"
                          className="ml-shop-active-tag"
                          onClick={() => onSelectCategory && onSelectCategory("")}
                        >
                          {activeCategoryName} <X size={12} />
                        </button>
                      )}
                      {stockOnly && (
                        <button
                          type="button"
                          className="ml-shop-active-tag"
                          onClick={() => setStockOnly(false)}
                        >
                          Stok tersedia <X size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="ml-shop-reset-link"
                        onClick={resetAllFilters}
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                {/* SLIDE-OVER FILTER DRAWER (DESKTOP) / BOTTOM SHEET (MOBILE) */}
                {filterDrawerOpen && (
                  <div
                    className="ml-filter-drawer-backdrop"
                    onClick={() => setFilterDrawerOpen(false)}
                  >
                    <div
                      className="ml-filter-drawer"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Filter Produk"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="ml-filter-drawer-handle" aria-hidden="true" />
                      <div className="ml-filter-drawer-head">
                        <h3>Filter Produk</h3>
                        <button
                          type="button"
                          className="ml-filter-drawer-close"
                          onClick={() => setFilterDrawerOpen(false)}
                          aria-label="Tutup filter"
                        >
                          <X size={18} />
                        </button>
                      </div>

                      <div className="ml-filter-drawer-body">
                        <div className="ml-filter-section">
                          <div className="ml-filter-section-label">Kategori</div>
                          <div className="ml-filter-cat-list">
                            <button
                              type="button"
                              className={`ml-filter-cat-item ${selectedCategory === "" ? "is-active" : ""}`}
                              onClick={() => onSelectCategory && onSelectCategory("")}
                            >
                              <span>Semua Produk</span>
                              {selectedCategory === "" && <Check size={15} />}
                            </button>
                            {categories.map((cat) => {
                              const active = String(selectedCategory) === String(cat.id);
                              return (
                                <button
                                  key={cat.id}
                                  type="button"
                                  className={`ml-filter-cat-item ${active ? "is-active" : ""}`}
                                  onClick={() => onSelectCategory && onSelectCategory(String(cat.id))}
                                >
                                  <span>{cat.name}</span>
                                  {active && <Check size={15} />}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="ml-filter-section">
                          <div className="ml-filter-section-label">Ketersediaan</div>
                          <label className="ml-filter-switch-row">
                            <span className="ml-filter-switch-text">
                              <strong>Hanya stok tersedia</strong>
                              <small>Sembunyikan produk yang sedang habis</small>
                            </span>
                            <span className={`ml-switch ${stockOnly ? "is-on" : ""}`}>
                              <input
                                type="checkbox"
                                checked={stockOnly}
                                onChange={(e) => setStockOnly(e.target.checked)}
                              />
                              <span className="ml-switch-thumb" />
                            </span>
                          </label>
                        </div>
                      </div>

                      <div className="ml-filter-drawer-foot">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={drawerFilterCount === 0}
                          onClick={() => {
                            setStockOnly(false);
                            if (onSelectCategory) onSelectCategory("");
                          }}
                        >
                          Reset
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setFilterDrawerOpen(false)}
                        >
                          Lihat {displayedMedicines.length} Produk
                        </button>
                      </div>
                    </div>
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

          {/* 3. CARI BERDASARKAN KATEGORI */}
          <section className="ml-section-white" style={{ paddingTop: "40px", paddingBottom: "44px" }}>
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
                    <span className="ml-cat-tile is-all" aria-hidden="true">
                      <LayoutGrid size={24} strokeWidth={1.85} />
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

          {/* 5. INFO GERAI & NAVIGASI RINGKAS (GAYA MEDILAZAR, DISESUAIKAN DENGAN LAYANAN APOTEK HADINATA) */}
          <section className="ml-store-info-band">
            <div className="ml-store-info-top">
              <div className="ml-container">
                <div className="ml-store-highlights">
                  <div className="ml-store-highlight-item">
                    <span className="ml-store-circle-icon" aria-hidden="true">
                      <MapPin size={22} strokeWidth={1.75} />
                    </span>
                    <strong className="ml-store-highlight-label">ALAMAT GERAI</strong>
                    <p className="ml-store-highlight-text">
                      Jalan Kopi Selatan, Mentawa Baru Hilir, Kec. Mentawa Baru Ketapang, Kab. Kotawaringin Timur, Kalimantan Tengah 74321
                    </p>
                    <a
                      href="https://maps.app.goo.gl/aqNa24CB3Lg9ogBi9"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-store-inline-link"
                    >
                      <span>Lihat Lokasi</span>
                      <ArrowRight size={14} />
                    </a>
                  </div>

                  <div className="ml-store-highlight-item">
                    <span className="ml-store-circle-icon" aria-hidden="true">
                      <Clock size={22} strokeWidth={1.75} />
                    </span>
                    <strong className="ml-store-highlight-label">JAM OPERASIONAL</strong>
                    <div className="ml-store-highlight-accent">07.00 – 21.00 WIB</div>
                    <p className="ml-store-highlight-text">
                      Buka setiap hari · Pengantaran kurir 07.00–11.00 &amp; 13.00–16.30 WIB
                    </p>
                  </div>

                  <div className="ml-store-highlight-item">
                    <span className="ml-store-circle-icon" aria-hidden="true">
                      <MessageSquare size={22} strokeWidth={1.75} />
                    </span>
                    <strong className="ml-store-highlight-label">KONSULTASI APOTEKER</strong>
                    <p className="ml-store-highlight-text">
                      Tanya aturan minum, ketersediaan stok, atau rekomendasi obat langsung ke apoteker.
                    </p>
                    <button
                      type="button"
                      className="ml-store-inline-link"
                      onClick={() => handleQuickAction("chat")}
                    >
                      <span>Konsultasi Sekarang</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="ml-store-links-band">
              <div className="ml-container">
                <div className="ml-store-links-grid">
                  <div className="ml-store-brand-col">
                    <div className="ml-store-brand-title">Apotek Hadinata</div>
                    <div className="ml-store-brand-sub">Apotek Online · Sampit</div>
                    <p className="ml-store-brand-desc">
                      Obat resmi BPOM RI, vitamin, susu, dan alat kesehatan langsung dari gerai kami di Sampit.
                    </p>
                  </div>

                  <div className="ml-store-link-col">
                    <h3 className="ml-store-col-heading">Layanan</h3>
                    <ul className="ml-store-col-list">
                      <li>
                        <button type="button" onClick={() => onNavigate("home")}>Beranda</button>
                      </li>
                      <li>
                        <button type="button" onClick={() => onNavigate("catalog")}>Katalog Produk</button>
                      </li>
                      <li>
                        <button type="button" onClick={() => handleQuickAction("orders")}>Pesanan Saya</button>
                      </li>
                      <li>
                        <button type="button" onClick={() => handleQuickAction("chat")}>Konsultasi Apoteker</button>
                      </li>
                    </ul>
                  </div>

                  <div className="ml-store-link-col">
                    <h3 className="ml-store-col-heading">Kategori</h3>
                    <ul className="ml-store-col-list">
                      {categories.slice(0, 5).map((cat) => (
                        <li key={cat.id}>
                          <button
                            type="button"
                            onClick={() => goCatalog({ search: "", category: String(cat.id) })}
                          >
                            {cat.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="ml-store-link-col">
                    <h3 className="ml-store-col-heading">Pembayaran &amp; Bantuan</h3>
                    <ul className="ml-store-col-list">
                      <li><span>QRIS &amp; Transfer Bank</span></li>
                      <li><span>Bayar di Tempat (COD)</span></li>
                      <li><span>Kurir Internal Sampit</span></li>
                      <li>
                        <button type="button" onClick={() => onNavigate("faq")}>FAQ &amp; Bantuan</button>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* MODAL SEMUA KATEGORI */}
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
                {!isStaff && (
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
                )}
              </div>

              <div className="modal-footer ml-detail-footer">
                <div>
                  <div style={{ fontSize: "0.73rem", color: "#6b7280" }}>
                    {isStaff
                      ? `Harga (${modalPkg.unit.replace("/ ", "")})`
                      : `Harga (${modalQty} ${modalPkg.unit.replace("/ ", "")})`}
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
                    Rp {((activeModalMed.price || 0) * (isStaff ? 1 : modalQty)).toLocaleString("id-ID")}
                  </div>
                </div>

                {!isStaff && (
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
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
