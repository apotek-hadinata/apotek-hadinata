import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import { SimulatedMidtransModal } from "../components/SimulatedMidtransModal";
import { DeliveryMapPicker } from "../components/DeliveryMapPicker";
import { TRANSFER_BANK_OPTIONS, formatTransferBankLabel } from "../utils/paymentLabel";
import { sanitizePersonName, sanitizePhone } from "../utils/inputSanitizers";
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Phone,
  User,
  Truck,
  CreditCard,
  AlertCircle,
  ExternalLink,
  ReceiptText,
  Banknote,
  Building2,
  QrCode,
  Clock,
  ChevronRight,
  X,
  Check,
} from "lucide-react";

const parseTimeMins = (str, fallbackMins) => {
  const parts = String(str || "").split(":");
  if (parts.length !== 2) return fallbackMins;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : fallbackMins;
};

const formatLocalDateISO = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const getShiftOptions = (cfg, availability = null) => {
  const now = new Date();
  const todayISO = formatLocalDateISO(now);

  const s1Start = cfg.shift_1_start || "07:00";
  const s1End = cfg.shift_1_end || "11:00";
  const s2Start = cfg.shift_2_start || "13:00";
  const s2End = cfg.shift_2_end || "16:30";
  const cutoff = cfg.order_cutoff_time || "16:00";

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const s1StartMins = parseTimeMins(s1Start, 7 * 60);
  const s1EndMins = parseTimeMins(s1End, 11 * 60);
  const cutoffMins = parseTimeMins(cutoff, 16 * 60);

  const isBeforeOpen = nowMins < s1StartMins;
  const isAfterCutoff = nowMins >= cutoffMins;
  const isOutsideHours = isBeforeOpen || isAfterCutoff;

  const s1Avail = availability?.shift_1;
  const s2Avail = availability?.shift_2;

  const shift1Enabled = cfg.shift_1_enabled !== "false" && (s1Avail ? s1Avail.enabled !== false : true);
  const shift2Enabled = cfg.shift_2_enabled !== "false" && (s2Avail ? s2Avail.enabled !== false : true);

  const shift1Full = Boolean(s1Avail?.is_full);
  const shift2Full = Boolean(s2Avail?.is_full);

  const shift1Disabled = isOutsideHours || nowMins >= s1EndMins || !shift1Enabled || shift1Full;
  const shift2Disabled = isOutsideHours || !shift2Enabled || shift2Full;
  const allUnavailable = shift1Disabled && shift2Disabled;
  const isQuotaFull = !isOutsideHours && allUnavailable && (shift1Full || shift2Full);

  return {
    isOutsideHours,
    isQuotaFull,
    orderingWindow: `${s1Start.replace(":", ".")} – ${cutoff.replace(":", ".")} WIB`,
    options: [
      {
        shift: 1,
        timeRange: `${s1Start.replace(":", ".")} – ${s1End.replace(":", ".")} WIB`,
        dateISO: todayISO,
        disabled: shift1Disabled,
        recommended: !shift1Disabled,
      },
      {
        shift: 2,
        timeRange: `${s2Start.replace(":", ".")} – ${s2End.replace(":", ".")} WIB`,
        dateISO: todayISO,
        disabled: shift2Disabled,
        recommended: !shift2Disabled && shift1Disabled,
      },
    ],
  };
};

const APOTEK_COORDS = { lat: -2.5566608, lng: 112.9564639 }; // Sampit, Kalimantan Tengah

const getValidStockFromBatches = (batches) => {
  if (!Array.isArray(batches)) return null;
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() + 30);
  return batches.reduce((sum, b) => {
    const exp = new Date(b.expiry_date);
    exp.setHours(0, 0, 0, 0);
    const isSafe = !Number.isNaN(exp.getTime()) && exp > cutoff;
    return isSafe && (b.stock || 0) > 0 ? sum + Number(b.stock) : sum;
  }, 0);
};

const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(0.5, Number((R * c).toFixed(1)));
};

export const CartPage = ({ onBackToCatalog, onCartUpdated, onNavigateToOrders }) => {
  const { user } = useAuth();
  const { confirm, showToast } = useDialog();
  const [cartItems, setCartItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  // Dynamic Pharmacy Operational Settings & Saved Address Book
  const [storeSettings, setStoreSettings] = useState({
    shipping_cost_default: 8000,
    shipping_base_fee: 8000,
    shipping_base_distance_km: 3,
    shipping_per_km_fee: 2500,
    max_delivery_distance_km: 25,
    free_shipping_min_order: 150000,
    apotek_latitude: APOTEK_COORDS.lat,
    apotek_longitude: APOTEK_COORDS.lng,
    shift_1_start: "07:00",
    shift_1_end: "11:00",
    shift_2_start: "13:00",
    shift_2_end: "16:30",
    order_cutoff_time: "16:00",
    shift_1_enabled: "true",
    shift_2_enabled: "true",
  });
  const [shippingQuote, setShippingQuote] = useState(null);
  const [estimatingRoute, setEstimatingRoute] = useState(false);
  const [shiftAvailability, setShiftAvailability] = useState(null);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [addressMode, setAddressMode] = useState(null); // null | 'saved' | 'custom'
  const [addressConfirmed, setAddressConfirmed] = useState(false);
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [showSavedMap, setShowSavedMap] = useState(false);
  const manualAddressEditRef = useRef(false);

  // Checkout flow state: 'cart' | 'checkout' | 'success'
  const [step, setStep] = useState("cart");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [lastOrder, setLastOrder] = useState(null);

  // Modal Simulasi Midtrans Lokal (saat backend memakai URL simulated-order-*)
  const [showSimMidtrans, setShowSimMidtrans] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    recipient_name: user?.name || "",
    recipient_phone: user?.phone || "",
    shipping_address: user?.address || "",
    delivery_notes: "",
    payment_method: "MIDTRANS", // 'MIDTRANS' | 'QRIS' | 'COD'
    payment_bank: "BRI", // 'BRI' | 'BNI' | 'BCA' | 'MANDIRI' | 'PERMATA'
    preferred_shift: null, // 1 | 2
  });

  useEffect(() => {
    if (user) {
      setFormData((prev) => ({
        ...prev,
        recipient_name: prev.recipient_name || user.name || "",
        recipient_phone: prev.recipient_phone || user.phone || "",
        shipping_address: prev.shipping_address || user.address || "",
      }));
    }
  }, [user]);

  // Live GPS Coordinates State for Internal Courier Routing
  const [gpsState, setGpsState] = useState({
    latitude: null,
    longitude: null,
    distance: 0,
    detected: false,
    detecting: false,
    info: "",
    label: "",
  });

  const requestRoadShippingEstimate = async (lat, lng) => {
    try {
      setEstimatingRoute(true);
      const res = await api.estimateShipping({
        latitude: lat,
        longitude: lng,
        subtotal: 0,
      });
      if (res?.data) {
        const q = res.data;
        setShippingQuote(q);
        setAddressConfirmed(true);
        setGpsState((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          distance: q.distance_km,
          detected: true,
          detecting: false,
          info: `Jarak ${q.distance_km} km dari apotek`,
        }));
      }
    } catch {
      setAddressConfirmed(true);
    } finally {
      setEstimatingRoute(false);
    }
  };

  const handleMapLocationSelected = ({ latitude, longitude, address, fromSearch, fromMapClick, addressOnly }) => {
    if (!addressOnly) {
      manualAddressEditRef.current = false;
    }
    if (address && (!addressOnly || !manualAddressEditRef.current)) {
      setFormData((prev) => ({
        ...prev,
        shipping_address: address,
      }));
    }
    if (addressOnly) return;

    const dist = calculateDistanceKm(
      storeSettings.apotek_latitude,
      storeSettings.apotek_longitude,
      latitude,
      longitude
    );
    if (fromMapClick || fromSearch) {
      setSelectedAddressId(null);
      setAddressMode("custom");
    }
    setAddressConfirmed(true);
    setGpsState({
      latitude,
      longitude,
      distance: dist,
      detected: true,
      detecting: false,
      label: fromSearch ? "Hasil Pencarian" : fromMapClick ? "Pin Peta" : "Lokasi",
      info: "Menghitung jarak & ongkir...",
    });
    requestRoadShippingEstimate(
      latitude,
      longitude,
      fromSearch ? "Lokasi Pencarian" : "Titik Pin Peta"
    );
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGpsState((prev) => ({
        ...prev,
        info: "Browser tidak mendukung deteksi lokasi.",
      }));
      return;
    }

    setGpsState((prev) => ({ ...prev, detecting: true, info: "" }));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const dist = calculateDistanceKm(
          storeSettings.apotek_latitude,
          storeSettings.apotek_longitude,
          lat,
          lng
        );
        setSelectedAddressId(null);
        setAddressMode("custom");
        setAddressConfirmed(true);
        setGpsState({
          latitude: lat,
          longitude: lng,
          distance: dist,
          detected: true,
          detecting: false,
          label: "GPS",
          info: "Membaca alamat & menghitung ongkir...",
        });
        requestRoadShippingEstimate(lat, lng, `Titik GPS (${lat}, ${lng})`);
        api
          .reverseGeocode(lat, lng)
          .then((r) => {
            if (r?.data?.address) {
              setFormData((prev) => ({
                ...prev,
                shipping_address: r.data.address,
              }));
            }
          })
          .catch(() => { });
      },
      () => {
        setGpsState((prev) => ({
          ...prev,
          detecting: false,
          info: "Lokasi tidak dapat diakses. Cari jalan atau ketuk peta.",
        }));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSelectSavedAddress = async (addr, originLatOverride = null, originLngOverride = null) => {
    const originLat = originLatOverride ?? storeSettings.apotek_latitude;
    const originLng = originLngOverride ?? storeSettings.apotek_longitude;
    setAddressMode("saved");
    setSelectedAddressId(addr.id);
    setShowAddressModal(false);
    setErrorMsg("");
    setFormData((prev) => ({
      ...prev,
      recipient_name: addr.recipient_name || prev.recipient_name,
      recipient_phone: addr.recipient_phone || prev.recipient_phone,
      shipping_address: addr.address || prev.shipping_address,
    }));

    if (addr.latitude && addr.longitude) {
      const dist = calculateDistanceKm(originLat, originLng, addr.latitude, addr.longitude);
      setAddressConfirmed(true);
      setShowSavedMap(false);
      setGpsState({
        latitude: addr.latitude,
        longitude: addr.longitude,
        distance: dist,
        detected: true,
        detecting: false,
        label: addr.label,
        info: `Menghitung ongkir untuk ${addr.label}...`,
      });
      requestRoadShippingEstimate(addr.latitude, addr.longitude, `Buku Alamat (${addr.label})`);
      return;
    }

    // Jika alamat tersimpan belum punya titik GPS, cari koordinat otomatis dari teks alamat
    setShippingQuote(null);
    setAddressConfirmed(false);
    setGpsState({
      latitude: null,
      longitude: null,
      distance: 0,
      detected: false,
      detecting: true,
      label: addr.label,
      info: `Mencari titik lokasi ${addr.label}...`,
    });

    try {
      const geoRes = await api.geocodeAddress(addr.address || "");
      const first = Array.isArray(geoRes?.data) && geoRes.data[0];
      if (first) {
        setAddressConfirmed(true);
        setShowSavedMap(false);
        setGpsState({
          latitude: first.latitude,
          longitude: first.longitude,
          distance: calculateDistanceKm(originLat, originLng, first.latitude, first.longitude),
          detected: true,
          detecting: false,
          label: addr.label,
          info: `Menghitung ongkir untuk ${addr.label}...`,
        });
        requestRoadShippingEstimate(first.latitude, first.longitude, `Buku Alamat (${addr.label})`);
      } else {
        setShowSavedMap(true);
        setGpsState({
          latitude: null,
          longitude: null,
          distance: 0,
          detected: false,
          detecting: false,
          label: addr.label,
          info: "Titik peta belum diatur. Ketuk peta atau pakai GPS.",
        });
      }
    } catch {
      setShowSavedMap(true);
      setGpsState((prev) => ({
        ...prev,
        detecting: false,
        info: "Ketuk peta atau pakai GPS untuk hitung ongkir.",
      }));
    }
  };

  const loadInitialData = async () => {
    try {
      setLoading(true);
      setErrorMsg("");
      const [cartRes, settingsRes, addrRes] = await Promise.allSettled([
        api.getCart(),
        api.getPublicSettings(),
        api.getMyAddresses(),
      ]);

      if (cartRes.status === "fulfilled" && cartRes.value?.data) {
        setCartItems(cartRes.value.data);
      } else {
        setCartItems([]);
      }

      let resolvedApotekLat = APOTEK_COORDS.lat;
      let resolvedApotekLng = APOTEK_COORDS.lng;

      if (settingsRes.status === "fulfilled" && settingsRes.value?.data) {
        const s = settingsRes.value.data;
        const parseNum = (v, fb) => (v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : fb);
        const sBaseFee = parseNum(s.shipping_base_fee ?? s.shipping_cost_default, 8000);
        const sBaseDist = parseNum(s.shipping_base_distance_km, 3);
        const sPerKm = parseNum(s.shipping_per_km_fee, 2500);
        const sMaxDist = parseNum(s.max_delivery_distance_km, 25);
        const sFreeMin = parseNum(s.free_shipping_min_order, 150000);
        const sLat = parseNum(s.apotek_latitude, APOTEK_COORDS.lat);
        const sLng = parseNum(s.apotek_longitude, APOTEK_COORDS.lng);
        resolvedApotekLat = sLat;
        resolvedApotekLng = sLng;
        setStoreSettings({
          shipping_cost_default: sBaseFee,
          shipping_base_fee: sBaseFee,
          shipping_base_distance_km: sBaseDist,
          shipping_per_km_fee: sPerKm,
          max_delivery_distance_km: sMaxDist,
          free_shipping_min_order: sFreeMin,
          apotek_latitude: sLat,
          apotek_longitude: sLng,
          shift_1_start: s.shift_1_start || "07:00",
          shift_1_end: s.shift_1_end || "11:00",
          shift_2_start: s.shift_2_start || "13:00",
          shift_2_end: s.shift_2_end || "16:30",
          order_cutoff_time: s.order_cutoff_time || "16:00",
          shift_1_enabled: s.shift_1_enabled || "true",
          shift_2_enabled: s.shift_2_enabled || "true",
        });
        setShiftAvailability(settingsRes.value.shift_availability || null);
      }

      if (addrRes.status === "fulfilled" && addrRes.value?.data && Array.isArray(addrRes.value.data)) {
        const addrs = addrRes.value.data;
        setSavedAddresses(addrs);
        if (addrs.length > 0) {
          // Otomatis pilih alamat Utama (atau alamat pertama) agar tidak menumpuk di checkout
          const defaultAddr = addrs.find((a) => a.is_default) || addrs[0];
          handleSelectSavedAddress(defaultAddr, resolvedApotekLat, resolvedApotekLng);
        } else {
          setAddressMode("custom");
        }
      } else {
        setAddressMode("custom");
      }
    } catch (err) {
      setErrorMsg(err.message || "Gagal memuat isi keranjang belanja");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  const handleChooseCustomAddress = () => {
    setAddressMode("custom");
    setSelectedAddressId(null);
    setShowAddressModal(false);
    setShowSavedMap(true);
    setShippingQuote(null);
    setAddressConfirmed(false);
    setErrorMsg("");
    setFormData((prev) => ({
      ...prev,
      shipping_address: "",
    }));
    setGpsState({
      latitude: null,
      longitude: null,
      distance: 0,
      detected: false,
      detecting: false,
      label: "Alamat Baru",
      info: "Tentukan titik pengantaran di peta untuk hitung ongkir.",
    });
  };

  // Update quantity handler (+ or -)
  const handleUpdateQty = async (cartItemId, currentQty, delta, maxStock = null, isMedicineCapped = false) => {
    const newQty = currentQty + delta;
    if (newQty < 1) {
      handleRemoveItem(cartItemId);
      return;
    }

    if (isMedicineCapped && newQty > 10) {
      setErrorMsg("Batas maksimal pembelian adalah 10 unit untuk produk kategori obat.");
      return;
    }

    if (delta > 0 && maxStock !== null && newQty > maxStock) {
      setErrorMsg(`Kuantitas tidak dapat melebihi sisa stok aktif (${maxStock} unit tersedia).`);
      return;
    }

    try {
      setUpdatingId(cartItemId);
      setErrorMsg("");
      await api.updateCart(cartItemId, newQty);
      setCartItems((prev) =>
        prev.map((item) => (item.id === cartItemId ? { ...item, quantity: newQty } : item))
      );
      if (onCartUpdated) onCartUpdated();
    } catch (err) {
      setErrorMsg(err.message || "Gagal memperbarui kuantitas");
    } finally {
      setUpdatingId(null);
    }
  };

  // Remove single item
  const handleRemoveItem = async (cartItemId) => {
    try {
      setUpdatingId(cartItemId);
      await api.removeFromCart(cartItemId);
      setCartItems((prev) => prev.filter((item) => item.id !== cartItemId));
      if (onCartUpdated) onCartUpdated();
    } catch (err) {
      showToast(err.message || "Gagal menghapus item dari keranjang", "error");
    } finally {
      setUpdatingId(null);
    }
  };

  // Empty entire cart
  const handleClearCart = async () => {
    const ok = await confirm({
      title: "Kosongkan Keranjang?",
      message: "Semua produk di keranjang akan dihapus.",
      confirmText: "Ya, Kosongkan",
      variant: "danger",
    });
    if (!ok) return;
    try {
      setLoading(true);
      await api.clearCart();
      setCartItems([]);
      if (onCartUpdated) onCartUpdated();
    } catch (err) {
      showToast(err.message || "Gagal mengosongkan keranjang", "error");
    } finally {
      setLoading(false);
    }
  };

  // Calculations
  const subtotal = cartItems.reduce((sum, item) => {
    const price = item.Medicine?.price || 0;
    return sum + price * (item.quantity || 1);
  }, 0);

  // Dynamic road-distance shipping calculation (OSRM road route + Base Fee + Per KM)
  const effectiveDistanceKm = shippingQuote?.distance_km ?? gpsState.distance ?? 1;
  const maxDeliveryKm = shippingQuote?.max_distance_km ?? storeSettings.max_delivery_distance_km ?? 25;
  const baseFee = shippingQuote?.base_fee ?? storeSettings.shipping_base_fee ?? 8000;
  const baseDistKm = shippingQuote?.base_distance_km ?? storeSettings.shipping_base_distance_km ?? 3;
  const perKmFee = shippingQuote?.per_km_fee ?? storeSettings.shipping_per_km_fee ?? 2500;
  const extraKm =
    shippingQuote?.extra_km ??
    (effectiveDistanceKm > baseDistKm ? Math.ceil(effectiveDistanceKm - baseDistKm) : 0);
  const rawRoadShippingCost = shippingQuote?.raw_shipping_cost ?? baseFee + extraKm * perKmFee;

  const isFreeShipping = subtotal >= storeSettings.free_shipping_min_order;
  const hasCalculatedShipping = addressConfirmed && gpsState.detected;
  const shippingCost =
    cartItems.length === 0 ? 0 : isFreeShipping ? 0 : hasCalculatedShipping ? rawRoadShippingCost : 0;
  const totalPayment = subtotal + shippingCost;
  const isCodEligible = totalPayment <= 200000;
  const isDistanceValid = !hasCalculatedShipping
    ? true
    : shippingQuote !== null
      ? shippingQuote.is_within_range !== false
      : effectiveDistanceKm <= maxDeliveryKm;
  const shiftMeta = getShiftOptions(storeSettings, shiftAvailability);
  const shiftOptions = shiftMeta.options;
  const isOutsideOrderingHours = shiftMeta.isOutsideHours;
  const isQuotaFull = shiftMeta.isQuotaFull;
  const orderingWindowLabel = shiftMeta.orderingWindow;
  const allShiftsUnavailable = isOutsideOrderingHours || shiftOptions.every((o) => o.disabled);
  const unavailableSummaryLabel = isQuotaFull ? "Kuota Penuh" : "Tutup";
  const unavailableButtonLabel = isQuotaFull ? "Kuota Pengantaran Penuh" : "Pemesanan Tutup";
  const unavailableBannerText = isOutsideOrderingHours
    ? `Pemesanan tutup di luar jam layanan (${orderingWindowLabel}). Silakan pesan kembali saat apotek buka.`
    : isQuotaFull
    ? "Kuota pengantaran hari ini sudah penuh."
    : "Pemesanan sedang ditutup sementara oleh Admin Apotek.";
  const preferredShiftOpt = shiftOptions.find(
    (o) => o.shift === formData.preferred_shift && !o.disabled
  );
  const selectedShiftObj =
    preferredShiftOpt ||
    shiftOptions.find((o) => o.recommended && !o.disabled) ||
    shiftOptions.find((o) => !o.disabled) ||
    shiftOptions[0];

  useEffect(() => {
    if (!isCodEligible && formData.payment_method === "COD") {
      setFormData((prev) => ({ ...prev, payment_method: "MIDTRANS" }));
    }
  }, [isCodEligible, formData.payment_method]);

  // Auto-verifikasi status pembayaran Midtrans nyata saat pelanggan kembali dari tab pembayaran / polling ringan
  useEffect(() => {
    if (
      step !== "success" ||
      !lastOrder?.order_id ||
      lastOrder.payment_method === "COD" ||
      lastOrder.paid ||
      lastOrder.payment_failed_msg ||
      !lastOrder.redirect_url ||
      lastOrder.redirect_url.includes("simulated-order-")
    ) {
      return undefined;
    }

    let active = true;
    const checkPayment = async () => {
      try {
        const res = await api.verifyOrderPayment(lastOrder.order_id, false);
        if (!active) return;
        if (res?.payment_status === "paid") {
          setLastOrder((prev) => (prev ? { ...prev, paid: true } : prev));
        } else if (res?.payment_status === "expired" || res?.payment_status === "failed") {
          setLastOrder((prev) =>
            prev ? { ...prev, payment_failed_msg: res?.message || "Pembayaran gagal atau kedaluwarsa." } : prev
          );
        }
      } catch {
        // silent retry on next tick/focus
      }
    };

    const interval = setInterval(checkPayment, 4000);
    const onFocus = () => checkPayment();
    const onVisibility = () => {
      if (document.visibilityState === "visible") checkPayment();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [step, lastOrder]);

  // Submit Checkout
  const handleProcessCheckout = async (e) => {
    e.preventDefault();
    if (!addressConfirmed || !gpsState.detected) {
      showToast("Pilih alamat pengantaran atau tentukan titik lokasi di peta terlebih dahulu untuk menghitung ongkir.", "warning");
      return;
    }
    if (!formData.recipient_name || !formData.recipient_phone || !formData.shipping_address) {
      showToast("Mohon lengkapi nama penerima, nomor WhatsApp, dan alamat pengiriman.", "warning");
      return;
    }
    if (!isDistanceValid) {
      setErrorMsg(`Jarak pengantaran (${effectiveDistanceKm} km) melebihi batas maksimal ${maxDeliveryKm} km dari Apotek Hadinata Sampit.`);
      return;
    }
    if (allShiftsUnavailable) {
      setErrorMsg(unavailableBannerText);
      return;
    }

    try {
      setSubmittingOrder(true);
      setErrorMsg("");

      const payload = {
        items: cartItems.map((item) => ({
          medicine_id: item.medicine_id,
          quantity: item.quantity,
        })),
        recipient_name: formData.recipient_name,
        recipient_phone: formData.recipient_phone,
        payment_method: formData.payment_method,
        ...(formData.payment_method === "MIDTRANS" ? { payment_bank: formData.payment_bank } : {}),
        shipping_cost: shippingCost,
        shipping_address: `${formData.shipping_address}${formData.delivery_notes ? ` (Catatan: ${formData.delivery_notes})` : ""
          }`,
        latitude: gpsState.latitude,
        longitude: gpsState.longitude,
        distance: effectiveDistanceKm,
        preferred_shift: selectedShiftObj.shift,
        preferred_delivery_date: selectedShiftObj.dateISO,
      };

      const res = await api.checkoutOnline(payload);

      if (savedAddresses.length === 0) {
        api
          .createAddress({
            label: "Utama",
            recipient_name: formData.recipient_name,
            recipient_phone: formData.recipient_phone,
            address: formData.shipping_address,
            latitude: gpsState.latitude,
            longitude: gpsState.longitude,
            is_default: true,
          })
          .catch(() => { });
      }

      // Clean the cart after checkout
      await api.clearCart();
      if (onCartUpdated) onCartUpdated();

      const isSimUrl = Boolean(res.redirect_url && res.redirect_url.includes("simulated-order-"));

      setLastOrder({
        order_id: res.order_id,
        redirect_url: res.redirect_url,
        payment_method: formData.payment_method,
        payment_bank: formData.payment_method === "MIDTRANS" ? formData.payment_bank : null,
        payment_deadline: res.payment_deadline,
        warning: res.warning,
        total: res.total_payment ?? totalPayment,
        itemsCount: cartItems.length,
        recipient: formData.recipient_name,
        address: formData.shipping_address,
        shiftSummary: selectedShiftObj.timeRange,
        paid: false,
        payment_failed_msg: "",
      });

      setStep("success");
      if (formData.payment_method !== "COD" && isSimUrl) {
        setShowSimMidtrans(true);
      }
    } catch (err) {
      setErrorMsg(err.message || "Gagal memproses pemesanan. Pastikan stok obat mencukupi.");
    } finally {
      setSubmittingOrder(false);
    }
  };

  if (loading) {
    return (
      <div className="card" style={{ padding: "60px 20px", textAlign: "center" }}>
        <div className="spinner" style={{ margin: "0 auto 16px" }}></div>
        <p style={{ color: "var(--color-text-muted)", fontWeight: 600 }}>Memuat keranjang...</p>
      </div>
    );
  }

  // SUCCESS STEP VIEW
  if (step === "success" && lastOrder) {
    const isSimulatedMidtrans = Boolean(
      lastOrder.redirect_url && lastOrder.redirect_url.includes("simulated-order-")
    );

    return (
      <>
        <div
          className="card animate-fade-in"
          style={{
            maxWidth: "520px",
            margin: "12px auto",
            padding: "32px 28px",
            textAlign: "center",
            borderRadius: "16px",
          }}
        >
          <div
            style={{
              width: "54px",
              height: "54px",
              borderRadius: "50%",
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 16px",
              color: "#0f766e",
            }}
          >
            <CheckCircle2 size={26} />
          </div>

          <h2 style={{ fontSize: "1.38rem", fontWeight: 700, marginBottom: "6px", color: "#0f172a", letterSpacing: "-0.02em" }}>
            {lastOrder.paid
              ? "Pembayaran Berhasil"
              : lastOrder.payment_method === "COD"
                ? "Pesanan Berhasil Dibuat"
                : "Menunggu Pembayaran"}
          </h2>
          <p style={{ color: "#64748b", marginBottom: "22px", fontSize: "0.88rem", lineHeight: 1.5 }}>
            {lastOrder.paid
              ? "Pesanan lunas dan segera disiapkan."
              : lastOrder.payment_method === "COD"
                ? "Pesanan diproses. Siapkan uang tunai saat kurir tiba."
                : "Bayar sebelum batas waktu berakhir."}
          </p>

          <div
            style={{
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "12px",
              padding: "16px 18px",
              textAlign: "left",
              marginBottom: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              fontSize: "0.86rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
              <span style={{ color: "#64748b" }}>Status</span>
              {lastOrder.paid ? (
                <span className="badge badge-user" style={{ fontWeight: 700 }}>
                  Lunas
                </span>
              ) : lastOrder.payment_method === "COD" ? (
                <span className="badge badge-warning" style={{ fontWeight: 600 }}>
                  Bayar di Tempat
                </span>
              ) : (
                <span className="badge badge-warning" style={{ fontWeight: 600 }}>
                  Menunggu Pembayaran
                </span>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px" }}>
              <span style={{ color: "#64748b", flexShrink: 0 }}>Penerima</span>
              <span style={{ fontWeight: 600, color: "#0f172a", textAlign: "right" }}>{lastOrder.recipient}</span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px" }}>
              <span style={{ color: "#64748b", flexShrink: 0 }}>Alamat</span>
              <span style={{ fontWeight: 500, color: "#334155", textAlign: "right", lineHeight: 1.45 }}>
                {lastOrder.address}
              </span>
            </div>

            {lastOrder.shiftSummary && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px" }}>
                <span style={{ color: "#64748b", flexShrink: 0 }}>Pengantaran</span>
                <span style={{ fontWeight: 600, color: "#0f766e", textAlign: "right" }}>
                  {lastOrder.shiftSummary}
                </span>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
              <span style={{ color: "#64748b" }}>Pembayaran</span>
              <span style={{ fontWeight: 600, color: "#0f172a" }}>
                {lastOrder.payment_method === "COD"
                  ? "COD (Bayar di Tempat)"
                  : lastOrder.payment_method === "QRIS"
                    ? "QRIS"
                    : formatTransferBankLabel(lastOrder.payment_bank)}
              </span>
            </div>

            {!lastOrder.paid && lastOrder.payment_deadline && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
                <span style={{ color: "#64748b" }}>Bayar Sebelum</span>
                <span style={{ fontWeight: 700, color: "#d97706" }}>
                  {new Date(lastOrder.payment_deadline).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  WIB
                </span>
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                paddingTop: "12px",
                marginTop: "4px",
                borderTop: "1px solid #e2e8f0",
              }}
            >
              <span style={{ fontWeight: 600, color: "#0f172a" }}>Total</span>
              <span
                style={{
                  fontWeight: 700,
                  color: "#0f172a",
                  fontSize: "1.12rem",
                  fontFamily: "var(--font-mono)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                Rp {lastOrder.total.toLocaleString("id-ID")}
              </span>
            </div>
          </div>

          {lastOrder.warning && (
            <div className="alert alert-warning" style={{ textAlign: "left", marginBottom: "14px", fontSize: "0.82rem" }}>
              <AlertCircle size={16} />
              <span>{lastOrder.warning}</span>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {lastOrder.payment_failed_msg && !lastOrder.paid && (
              <div className="alert alert-danger" style={{ textAlign: "left", marginBottom: "4px", fontSize: "0.82rem" }}>
                <AlertCircle size={16} />
                <span>{lastOrder.payment_failed_msg}</span>
              </div>
            )}

            {!lastOrder.paid &&
              lastOrder.redirect_url &&
              (isSimulatedMidtrans ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: "100%", padding: "12px", fontSize: "0.94rem" }}
                  onClick={() => setShowSimMidtrans(true)}
                >
                  <CreditCard size={17} />
                  Bayar Sekarang
                </button>
              ) : (
                <a
                  href={lastOrder.redirect_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                  style={{ width: "100%", padding: "12px", fontSize: "0.94rem" }}
                >
                  <CreditCard size={17} />
                  Lanjutkan Pembayaran
                  <ExternalLink size={15} />
                </a>
              ))}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: "100%" }}
                onClick={onBackToCatalog}
              >
                Belanja Lagi
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%" }}
                onClick={onNavigateToOrders}
              >
                <ReceiptText size={16} />
                Lihat Pesanan
              </button>
            </div>
          </div>
        </div>

        <SimulatedMidtransModal
          isOpen={showSimMidtrans}
          onClose={() => setShowSimMidtrans(false)}
          orderId={lastOrder.order_id}
          amount={lastOrder.total}
          paymentDeadline={lastOrder.payment_deadline}
          initialChannel={
            lastOrder.payment_method === "QRIS"
              ? "QRIS"
              : `VA_${lastOrder.payment_bank || "BRI"}`
          }
          onSuccess={() => {
            setLastOrder((prev) => (prev ? { ...prev, paid: true } : prev));
          }}
        />
      </>
    );
  }

  // EMPTY CART STATE VIEW
  if (cartItems.length === 0 && step === "cart") {
    return (
      <div className="card animate-fade-in" style={{ padding: "52px 24px", textAlign: "center", maxWidth: "560px", margin: "0 auto" }}>
        <div style={{
          width: "48px",
          height: "48px",
          borderRadius: "var(--radius-md)",
          background: "var(--color-bg)",
          border: "1px solid var(--color-border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          margin: "0 auto 16px",
          color: "var(--color-text-muted)"
        }}>
          <ShoppingBag size={22} />
        </div>
        <h2 style={{ fontSize: "1.35rem", marginBottom: "8px" }}>Keranjang Belanja Kosong</h2>
        <p style={{ color: "var(--color-text-muted)", marginBottom: "24px", fontSize: "0.9rem" }}>
          Keranjang masih kosong. Mulai pilih obat atau vitamin.
        </p>
        <button className="btn btn-primary" onClick={onBackToCatalog}>
          Lihat Produk
          <ArrowRight size={16} />
        </button>
      </div>
    );
  }

  const totalQtyCount = cartItems.reduce((acc, c) => acc + (c.quantity || 1), 0);

  return (
    <div className="animate-fade-in cart-page-wrap" style={{ maxWidth: "1120px", margin: "0 auto" }}>
      {/* Shopee-style Centered Top Bar for Mobile Checkout */}
      {step === "checkout" && (
        <div className="co-mobile-topbar">
          <button
            type="button"
            className="co-mobile-back-btn"
            onClick={() => setStep("cart")}
            aria-label="Kembali ke troli"
          >
            <ArrowLeft size={19} strokeWidth={1.8} />
          </button>
          <span className="co-mobile-topbar-title">Checkout</span>
          <span className="co-mobile-topbar-spacer" aria-hidden="true" />
        </div>
      )}

      {/* Top Header + Clean 2-Step Checkout Indicator */}
      <div className={`cart-page-header ${step === "checkout" ? "is-checkout-step" : ""}`}>
        <div>
          <button
            type="button"
            className={`btn-back-link is-icon-only ${step === "cart" ? "cart-back-desktop-only" : ""}`}
            onClick={step === "checkout" ? () => setStep("cart") : onBackToCatalog}
            aria-label={step === "checkout" ? "Kembali ke troli" : "Kembali ke Produk"}
            title={step === "checkout" ? "Kembali ke troli" : "Kembali ke Produk"}
            style={{ marginBottom: "6px" }}
          >
            <ArrowLeft size={17} strokeWidth={1.8} />
          </button>
          <h1 className="cart-page-title">
            {step === "cart" ? "Keranjang" : "Checkout"}
          </h1>
        </div>

        <div className="cart-header-right">
          <div className="cart-step-indicator" aria-label="Tahap pemesanan">
            <span className={`cart-step-pill ${step === "cart" ? "is-active" : "is-done"}`}>
              <span className="cart-step-num">1</span> Keranjang
            </span>
            <span className="cart-step-sep" aria-hidden="true">/</span>
            <span className={`cart-step-pill ${step === "checkout" ? "is-active" : ""}`}>
              <span className="cart-step-num">2</span> Alamat &amp; bayar
            </span>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="alert alert-danger cart-banner-alert">
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Grid: Cart Items / Checkout Form on Left, Order Summary on Right */}
      <div className="cart-layout-grid">
        {/* LEFT COLUMN */}
        <div className="cart-left-col">
          {step === "cart" ? (
            /* LIST OF CART ITEMS */
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {cartItems.map((item) => {
                const med = item.Medicine || {};
                const itemTotal = (med.price || 0) * (item.quantity || 1);
                const isUpdating = updatingId === item.id;
                const availableStock = getValidStockFromBatches(med.batches);
                const isMedicineCapped = /\bobat\b/i.test(med.Category?.name || "");
                const maxAllowedQty = isMedicineCapped
                  ? availableStock !== null
                    ? Math.min(10, availableStock)
                    : 10
                  : availableStock !== null
                  ? availableStock
                  : 9999;
                const isAtMaxStock = item.quantity >= maxAllowedQty;

                return (
                  <div key={item.id} className="card cart-item-card" style={{ opacity: isUpdating ? 0.6 : 1 }}>
                    {/* Medicine Image / Placeholder */}
                    <div className="cart-item-img-wrap">
                      {med.image ? (
                        <img src={med.image} alt={med.name} className="cart-item-img" />
                      ) : (
                        <div className="cart-item-placeholder">
                          <ShoppingBag size={24} color="var(--color-primary)" />
                        </div>
                      )}
                    </div>

                    {/* Details */}
                    <div className="cart-item-info">
                      <h3 className="cart-item-name">{med.name}</h3>
                      {isMedicineCapped && isAtMaxStock && (
                        <div className="cart-item-cap-note">
                          Maks. 10 unit per produk obat
                        </div>
                      )}
                      <p className="cart-item-unit-price">
                        Rp {(med.price || 0).toLocaleString("id-ID")}
                        <span> / item</span>
                      </p>
                    </div>

                    {/* Quantity, Subtotal & Delete */}
                    <div className="cart-item-actions-row">
                      <div className="qty-control-pill">
                        <button
                          className="qty-btn"
                          onClick={() => handleUpdateQty(item.id, item.quantity, -1, availableStock, isMedicineCapped)}
                          disabled={isUpdating}
                          title="Kurangi kuantitas"
                        >
                          <Minus size={14} />
                        </button>
                        <span className="qty-value">{item.quantity}</span>
                        <button
                          className="qty-btn"
                          onClick={() => handleUpdateQty(item.id, item.quantity, 1, availableStock, isMedicineCapped)}
                          disabled={isUpdating || isAtMaxStock}
                          title={
                            isAtMaxStock
                              ? `Batas maksimum pembelian (${maxAllowedQty} unit)`
                              : isMedicineCapped
                              ? "Tambah kuantitas (maks. 10 unit untuk obat)"
                              : "Tambah kuantitas"
                          }
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      <div className="cart-item-price-del">
                        <div className="cart-item-subtotal-col">
                          <span className="cart-item-subtotal-label">Subtotal</span>
                          <span className="cart-item-subtotal-val">
                            Rp {itemTotal.toLocaleString("id-ID")}
                          </span>
                        </div>
                        <button
                          onClick={() => handleRemoveItem(item.id)}
                          disabled={isUpdating}
                          className="btn-icon-danger"
                          title="Hapus produk ini"
                          aria-label={`Hapus ${med.name}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {cartItems.length > 1 && (
                <div className="cart-clear-row">
                  <button
                    type="button"
                    className="cart-clear-link"
                    onClick={handleClearCart}
                  >
                    <Trash2 size={13} strokeWidth={1.6} />
                    <span>Hapus semua</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* CHECKOUT FORM — SHOPEE-INSPIRED CLEAN MODULAR SECTIONS */
            <form id="checkout-form" onSubmit={handleProcessCheckout} className="co-form-stack">
              {/* 1. ALAMAT PENGANTARAN (COMPACT CLICKABLE ROW ALA SHOPEE) */}
              <div className="co-section">
                {addressMode === "saved" && (() => {
                  const activeAddr =
                    savedAddresses.find((a) => a.id === selectedAddressId) ||
                    savedAddresses.find((a) => a.is_default) ||
                    savedAddresses[0];
                  if (!activeAddr) return null;
                  return (
                    <>
                      <button
                        type="button"
                        className="co-addr-row"
                        onClick={() => setShowAddressModal(true)}
                      >
                        <MapPin size={17} className="co-addr-pin" />
                        <div className="co-addr-body">
                          <div className="co-addr-title">
                            <strong>{activeAddr.recipient_name}</strong>
                            <span>{activeAddr.recipient_phone}</span>
                          </div>
                          <div className="co-addr-text">{activeAddr.address}</div>
                        </div>
                        <ChevronRight size={16} className="co-addr-chevron" />
                      </button>
                      <div className="co-addr-subbar">
                        <span className="co-addr-meta">
                          {activeAddr.label}
                          {gpsState.info ? ` · ${gpsState.info}` : ""}
                        </span>
                        <div className="co-addr-links">
                          <button
                            type="button"
                            className="co-text-link"
                            onClick={() => setShowSavedMap((prev) => !prev)}
                          >
                            {showSavedMap ? "Tutup Peta" : "Titik Peta"}
                          </button>
                          <button
                            type="button"
                            className="co-text-link"
                            onClick={handleChooseCustomAddress}
                          >
                            + Alamat Baru
                          </button>
                        </div>
                      </div>
                    </>
                  );
                })()}

                {addressMode !== "saved" && (
                  <div className="co-section-head">
                    <span className="co-section-title">
                      <MapPin size={16} color="#0f766e" /> Alamat Baru
                    </span>
                    {savedAddresses.length > 0 && (
                      <button
                        type="button"
                        className="co-text-link"
                        onClick={() => setShowAddressModal(true)}
                      >
                        Pilih Buku Alamat
                      </button>
                    )}
                  </div>
                )}

                {(addressMode === "custom" || showSavedMap) && (
                  <div className="co-map-box">
                    <DeliveryMapPicker
                      originLat={storeSettings.apotek_latitude}
                      originLng={storeSettings.apotek_longitude}
                      destLat={gpsState.latitude}
                      destLng={gpsState.longitude}
                      routeGeometry={shippingQuote?.route_geometry || null}
                      routeSource={shippingQuote?.source || "osrm"}
                      onSelectLocation={handleMapLocationSelected}
                      onDetectGps={handleDetectGps}
                      detectingGps={gpsState.detecting}
                    />
                    {gpsState.info && addressMode === "custom" && (
                      <div className="co-gps-note">{gpsState.info}</div>
                    )}
                  </div>
                )}

                {addressMode !== "saved" && (
                  <div className="co-custom-fields">
                    <div className="cart-grid-2">
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">
                          <User size={13} style={{ marginRight: "4px" }} />
                          Nama Penerima *
                        </label>
                        <input
                          type="text"
                          className="form-input"
                          required
                          minLength={2}
                          maxLength={80}
                          placeholder="Nama penerima"
                          value={formData.recipient_name}
                          onChange={(e) =>
                            setFormData({ ...formData, recipient_name: sanitizePersonName(e.target.value) })
                          }
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">
                          <Phone size={13} style={{ marginRight: "4px" }} />
                          Nomor HP / WhatsApp *
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          className="form-input"
                          required
                          minLength={9}
                          maxLength={18}
                          placeholder="08xxxxxxxxxx"
                          value={formData.recipient_phone}
                          onChange={(e) =>
                            setFormData({ ...formData, recipient_phone: sanitizePhone(e.target.value) })
                          }
                        />
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Alamat Lengkap *</label>
                      <textarea
                        className="form-input"
                        required
                        minLength={10}
                        maxLength={300}
                        rows={2}
                        placeholder="Nama jalan, no. rumah, patokan"
                        value={formData.shipping_address}
                        onChange={(e) => {
                          manualAddressEditRef.current = true;
                          setFormData({ ...formData, shipping_address: e.target.value });
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 2. RINGKASAN PRODUK + CATATAN KURIR (ALA SHOPEE) */}
              <div className="co-section">
                <div className="co-prod-list">
                  {cartItems.map((item) => {
                    const med = item.Medicine || {};
                    return (
                      <div key={item.id} className="co-prod-row">
                        <div className="co-prod-thumb">
                          {med.image ? (
                            <img src={med.image} alt={med.name} />
                          ) : (
                            <ShoppingBag size={18} color="#0f766e" />
                          )}
                        </div>
                        <div className="co-prod-info">
                          <div className="co-prod-name">{med.name}</div>
                          <div className="co-prod-price-line">
                            <span>Rp {(med.price || 0).toLocaleString("id-ID")}</span>
                            <span className="co-prod-qty">x{item.quantity}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="co-inline-row">
                  <label htmlFor="co-delivery-notes" className="co-inline-label">
                    Catatan Kurir
                  </label>
                  <input
                    id="co-delivery-notes"
                    type="text"
                    maxLength={200}
                    className="co-inline-input"
                    placeholder="Catatan untuk kurir (opsional)"
                    value={formData.delivery_notes}
                    onChange={(e) => setFormData({ ...formData, delivery_notes: e.target.value })}
                  />
                </div>

                <div className="co-subtotal-row">
                  <span>Total {totalQtyCount} Produk</span>
                  <strong>Rp {subtotal.toLocaleString("id-ID")}</strong>
                </div>
              </div>

              {/* 3. OPSI PENGANTARAN (KARTU PILIHAN ALA SHOPEE) */}
              <div className="co-section">
                <div className="co-section-head">
                  <span className="co-section-title">Opsi Pengantaran</span>
                  <span className="co-section-hint">Kurir Apotek</span>
                </div>

                <div className="co-ship-list">
                  {shiftOptions.map((opt) => {
                    const isSelected = !opt.disabled && selectedShiftObj.shift === opt.shift;
                    return (
                      <label
                        key={opt.shift}
                        className={`co-ship-opt ${isSelected ? "is-selected" : ""} ${opt.disabled ? "is-disabled" : ""}`}
                        onClick={() => {
                          if (!opt.disabled) {
                            setFormData((prev) => ({ ...prev, preferred_shift: opt.shift }));
                          }
                        }}
                      >
                        <input
                          type="radio"
                          name="preferred_shift"
                          value={opt.shift}
                          disabled={opt.disabled}
                          checked={isSelected}
                          onChange={() => {}}
                          style={{ display: "none" }}
                        />
                        {isSelected && (
                          <span className="co-ship-corner-check" aria-hidden="true">
                            <Check size={10} strokeWidth={2.8} />
                          </span>
                        )}
                        <div className="co-ship-opt-top">
                          <span className="co-ship-time">
                            <Truck size={14} />
                            {opt.timeRange}
                          </span>
                          <span className={`co-ship-fee ${isFreeShipping ? "is-free" : ""}`}>
                            {isFreeShipping
                              ? "Rp0"
                              : hasCalculatedShipping
                              ? `Rp ${shippingCost.toLocaleString("id-ID")}`
                              : "Hitung lokasi"}
                          </span>
                        </div>
                        <div className="co-ship-opt-sub">
                          {opt.disabled ? "Tidak tersedia saat ini" : "Diantar kurir Apotek Hadinata"}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 4. METODE PEMBAYARAN */}
              <div className="co-section">
                <div className="co-section-head">
                  <span className="co-section-title">Metode Pembayaran</span>
                </div>

                <div className="co-pay-list">
                  {[
                    {
                      id: "MIDTRANS",
                      label: "Transfer Bank",
                      desc: "BCA, BRI, BNI, Mandiri",
                      icon: Building2,
                      disabled: false,
                    },
                    {
                      id: "QRIS",
                      label: "QRIS",
                      desc: "E-wallet & mobile banking",
                      icon: QrCode,
                      disabled: false,
                    },
                    {
                      id: "COD",
                      label: "COD (Bayar di Tempat)",
                      desc: isCodEligible ? "Bayar tunai saat paket tiba" : "Maks. Rp 200.000",
                      icon: Banknote,
                      disabled: !isCodEligible,
                    },
                  ].map((opt) => {
                    const PayIcon = opt.icon;
                    const active = formData.payment_method === opt.id;
                    return (
                      <div key={opt.id} className="co-pay-group">
                        <label
                          className={`co-pay-opt ${active ? "is-active" : ""} ${opt.disabled ? "is-disabled" : ""}`}
                          onClick={() => {
                            if (!opt.disabled) {
                              setFormData({ ...formData, payment_method: opt.id });
                            }
                          }}
                        >
                          <input
                            type="radio"
                            name="payment_method"
                            value={opt.id}
                            disabled={opt.disabled}
                            checked={active}
                            onChange={() => {}}
                            style={{ display: "none" }}
                          />
                          <div className="co-pay-left">
                            <span className="co-pay-icon">
                              <PayIcon size={16} />
                            </span>
                            <div>
                              <div className="co-pay-label">{opt.label}</div>
                              <div className={`co-pay-desc ${opt.disabled ? "is-error" : ""}`}>
                                {opt.desc}
                              </div>
                            </div>
                          </div>
                          <span className={`co-radio-dot ${active ? "is-active" : ""}`} aria-hidden="true" />
                        </label>

                        {opt.id === "MIDTRANS" && active && (
                          <div className="co-bank-grid">
                            {TRANSFER_BANK_OPTIONS.map((bank) => {
                              const bankSelected = formData.payment_bank === bank.code;
                              return (
                                <button
                                  key={bank.code}
                                  type="button"
                                  className={`co-bank-pill ${bankSelected ? "is-selected" : ""}`}
                                  onClick={() => setFormData({ ...formData, payment_bank: bank.code })}
                                >
                                  <span>{bank.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {!isDistanceValid && (
                  <div className="alert alert-danger" style={{ marginTop: "10px", fontSize: "0.8rem" }}>
                    <AlertCircle size={15} />
                    <span>
                      Di luar jangkauan antar ({effectiveDistanceKm} km, maks. {maxDeliveryKm} km)
                    </span>
                  </div>
                )}
              </div>
            </form>
          )}
        </div>

        {/* RIGHT COLUMN: STICKY ORDER SUMMARY */}
        <div className="cart-right-col">
          <div className="card cart-summary-card">
            <h3 style={{ fontSize: "1.2rem", marginBottom: "16px", paddingBottom: "12px", borderBottom: "1px solid var(--color-border)" }}>
              Ringkasan Belanja
            </h3>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-muted)" }}>
                <span>Subtotal ({cartItems.reduce((acc, c) => acc + c.quantity, 0)} item)</span>
                <span style={{ fontWeight: 600, color: "var(--color-text-main)" }}>
                  Rp {subtotal.toLocaleString("id-ID")}
                </span>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-muted)", alignItems: "center" }}>
                <span>Ongkos Kirim</span>
                {estimatingRoute ? (
                  <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    Menghitung...
                  </span>
                ) : isFreeShipping ? (
                  <span className="badge badge-user" style={{ fontWeight: 700 }}>
                    Gratis
                  </span>
                ) : !hasCalculatedShipping ? (
                  <span style={{ fontSize: "0.8rem", fontWeight: 600, color: step === "cart" ? "var(--color-text-muted)" : "var(--color-warning)" }}>
                    {step === "cart" ? "Saat checkout" : "Tentukan lokasi"}
                  </span>
                ) : (
                  <span style={{ fontWeight: 600, color: "var(--color-text-main)" }}>
                    Rp {shippingCost.toLocaleString("id-ID")}
                  </span>
                )}
              </div>

              {!isFreeShipping && hasCalculatedShipping && cartItems.length > 0 && (
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "-6px" }}>
                  Jarak {effectiveDistanceKm} km
                </div>
              )}

              {step === "checkout" && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-muted)", alignItems: "center", fontSize: "0.88rem" }}>
                  <span>Pengantaran</span>
                  <span
                    style={{
                      fontWeight: 600,
                      color: allShiftsUnavailable ? "var(--color-danger)" : "var(--color-primary)",
                      textAlign: "right",
                    }}
                  >
                    {allShiftsUnavailable ? unavailableSummaryLabel : selectedShiftObj.timeRange}
                  </span>
                </div>
              )}

              {!isFreeShipping && cartItems.length > 0 && (
                <div style={{ fontSize: "0.76rem", color: "var(--color-primary)", marginTop: "2px" }}>
                  Tambah Rp {Math.max(0, storeSettings.free_shipping_min_order - subtotal).toLocaleString("id-ID")} lagi gratis ongkir
                </div>
              )}
            </div>

            <div className="cart-summary-desktop-cta">
              <div style={{ paddingTop: "14px", borderTop: "1px solid var(--color-border)", marginBottom: "18px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontWeight: 600, fontSize: "0.95rem", color: "#111827" }}>
                    {step === "checkout" ? "Total Bayar" : hasCalculatedShipping || isFreeShipping ? "Estimasi Total" : "Subtotal"}
                  </span>
                  <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontVariantNumeric: "tabular-nums", fontSize: "1.25rem", color: "#111827" }}>
                    Rp {totalPayment.toLocaleString("id-ID")}
                  </span>
                </div>
              </div>

              {step === "cart" ? (
                <button
                  key="btn-go-checkout"
                  type="button"
                  className="btn btn-primary"
                  disabled={allShiftsUnavailable}
                  style={{ width: "100%", padding: "13px", fontSize: "0.96rem" }}
                  onClick={(e) => {
                    e.preventDefault();
                    setErrorMsg("");
                    setStep("checkout");
                  }}
                >
                  {allShiftsUnavailable ? unavailableButtonLabel : "Lanjut ke Checkout"}
                  {!allShiftsUnavailable && <ArrowRight size={17} />}
                </button>
              ) : (
                <button
                  key="btn-submit-checkout"
                  type="submit"
                  form="checkout-form"
                  className="btn btn-primary"
                  disabled={
                    submittingOrder ||
                    estimatingRoute ||
                    !hasCalculatedShipping ||
                    !isDistanceValid ||
                    allShiftsUnavailable
                  }
                  style={{ width: "100%", padding: "13px", fontSize: "0.96rem" }}
                >
                  {submittingOrder ? (
                    <>
                      <div className="spinner-sm"></div>
                      Memproses...
                    </>
                  ) : allShiftsUnavailable ? (
                    <>
                      <Clock size={17} />
                      {unavailableButtonLabel}
                    </>
                  ) : !hasCalculatedShipping ? (
                    <>
                      <MapPin size={17} />
                      Tentukan Lokasi Pengantaran
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={17} />
                      Buat Pesanan
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Shopee-style Sticky Bottom Checkout Bar (Mobile Only) */}
      <div className="cart-mobile-checkout-bar">
        <div className="cart-mobile-total-wrap">
          <span className="cart-mobile-total-label">
            {step === "checkout" ? "Total Bayar" : hasCalculatedShipping || isFreeShipping ? "Estimasi Total" : "Subtotal"}
          </span>
          <span className="cart-mobile-total-val">
            Rp {totalPayment.toLocaleString("id-ID")}
          </span>
        </div>

        {step === "cart" ? (
          <button
            type="button"
            className="btn btn-primary cart-mobile-cta-btn"
            disabled={allShiftsUnavailable}
            onClick={(e) => {
              e.preventDefault();
              setErrorMsg("");
              setStep("checkout");
            }}
          >
            {allShiftsUnavailable ? unavailableSummaryLabel : `Checkout (${totalQtyCount})`}
          </button>
        ) : (
          <button
            type="submit"
            form="checkout-form"
            className="btn btn-primary cart-mobile-cta-btn"
            disabled={
              submittingOrder ||
              estimatingRoute ||
              !hasCalculatedShipping ||
              !isDistanceValid ||
              allShiftsUnavailable
            }
          >
            {submittingOrder
              ? "Memproses..."
              : allShiftsUnavailable
              ? unavailableSummaryLabel
              : !hasCalculatedShipping
              ? "Pilih Lokasi"
              : "Buat Pesanan"}
          </button>
        )}
      </div>

      {/* MODAL PILIH ALAMAT PENGANTARAN (AGAR ALAMAT TIDAK MENUMPUK DI HALAMAN CHECKOUT) */}
      {showAddressModal && (
        <div className="modal-overlay" onClick={() => setShowAddressModal(false)}>
          <div
            className="modal-container"
            style={{ maxWidth: "540px", width: "94%" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: "1.1rem", margin: 0 }}>Pilih Alamat Pengantaran</h3>
                <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", margin: "4px 0 0" }}>
                  Pilih alamat tersimpan atau atur alamat baru
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddressModal(false)}
                aria-label="Tutup"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "10px", maxHeight: "62vh", overflowY: "auto" }}>
              {savedAddresses.map((addr) => {
                const isActive = addressMode === "saved" && selectedAddressId === addr.id;
                return (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => handleSelectSavedAddress(addr)}
                    style={{
                      textAlign: "left",
                      padding: "13px 15px",
                      borderRadius: "var(--radius-md)",
                      border: isActive ? "2px solid var(--color-primary)" : "1px solid var(--color-border)",
                      background: isActive ? "var(--color-primary-light)" : "var(--color-surface)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                      width: "100%",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", width: "100%" }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "7px" }}>
                        <MapPin size={15} color="var(--color-primary)" />
                        <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--color-text-main)" }}>
                          {addr.label}
                        </span>
                        {addr.is_default && (
                          <span className="badge badge-user" style={{ fontSize: "0.66rem", padding: "2px 6px" }}>
                            Utama
                          </span>
                        )}
                      </div>
                      {isActive && <CheckCircle2 size={17} color="var(--color-primary)" />}
                    </div>
                    <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-text-main)" }}>
                      {addr.recipient_name} • {addr.recipient_phone}
                    </div>
                    <div style={{ fontSize: "0.79rem", color: "var(--color-text-muted)", lineHeight: 1.4 }}>
                      {addr.address}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleChooseCustomAddress}
                style={{
                  textAlign: "left",
                  padding: "13px 15px",
                  borderRadius: "var(--radius-md)",
                  border: "1.5px dashed var(--color-border-strong)",
                  background: "var(--color-bg)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  width: "100%",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: "6px" }}>
                    <Plus size={15} />
                    Gunakan Alamat Baru / Pilih di Peta
                  </span>
                  <span style={{ fontSize: "0.77rem", color: "var(--color-text-muted)" }}>
                    Tentukan lokasi langsung di peta atau GPS
                  </span>
                </div>
                <ArrowRight size={16} color="var(--color-primary)" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
