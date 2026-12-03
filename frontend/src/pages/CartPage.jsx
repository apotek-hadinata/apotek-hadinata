import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import { SimulatedMidtransModal } from "../components/SimulatedMidtransModal";
import { DeliveryMapPicker } from "../components/DeliveryMapPicker";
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
  ShieldCheck,
  Truck,
  CreditCard,
  AlertCircle,
  ExternalLink,
  ReceiptText,
  Banknote,
  Clock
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
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowISO = formatLocalDateISO(tomorrow);

  const s1Start = cfg.shift_1_start || "07:00";
  const s1End = cfg.shift_1_end || "11:00";
  const s2Start = cfg.shift_2_start || "13:00";
  const s2End = cfg.shift_2_end || "16:30";
  const cutoff = cfg.order_cutoff_time || "16:00";

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const s1EndMins = parseTimeMins(s1End, 11 * 60);
  const cutoffMins = parseTimeMins(cutoff, 16 * 60);

  const shift1TodayOpen = nowMins < s1EndMins;
  const shift2TodayOpen = nowMins < cutoffMins;
  const isAfterCutoff = !shift2TodayOpen;
  const shift1DisabledByTime = !shift1TodayOpen && !isAfterCutoff;

  const s1Avail = availability?.shift_1;
  const s2Avail = availability?.shift_2;

  const shift1Enabled = cfg.shift_1_enabled !== "false" && (s1Avail ? s1Avail.enabled !== false : true);
  const shift2Enabled = cfg.shift_2_enabled !== "false" && (s2Avail ? s2Avail.enabled !== false : true);

  const shift1Full = Boolean(s1Avail?.is_full);
  const shift2Full = Boolean(s2Avail?.is_full);

  const shift1Disabled = shift1DisabledByTime || !shift1Enabled || shift1Full;
  const shift2Disabled = !shift2Enabled || shift2Full;

  return [
    {
      shift: 1,
      title: "Shift 1",
      timeRange: `${s1Start.replace(":", ".")} – ${s1End.replace(":", ".")} WIB`,
      dateISO: s1Avail?.date || (shift1TodayOpen ? todayISO : tomorrowISO),
      disabled: shift1Disabled,
      recommended: !shift1Disabled && (shift1TodayOpen || isAfterCutoff || shift2Disabled),
    },
    {
      shift: 2,
      title: "Shift 2",
      timeRange: `${s2Start.replace(":", ".")} – ${s2End.replace(":", ".")} WIB`,
      dateISO: s2Avail?.date || (shift2TodayOpen ? todayISO : tomorrowISO),
      disabled: shift2Disabled,
      recommended: !shift2Disabled && (shift1Disabled || (!shift1TodayOpen && shift2TodayOpen)),
    },
  ];
};

const APOTEK_COORDS = { lat: -2.5332, lng: 112.9561 }; // Sampit, Kalimantan Tengah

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
    payment_method: "MIDTRANS", // 'MIDTRANS' | 'COD'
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

  const requestRoadShippingEstimate = async (lat, lng, labelPrefix = "") => {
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
        const routeTag =
          q.source === "osrm" ? "Rute jalan OpenStreetMap" : "Estimasi rute jalan";
        const prefix = labelPrefix ? `${labelPrefix} • ` : "";
        setGpsState((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          distance: q.distance_km,
          detected: true,
          detecting: false,
          info: `${prefix}Jarak jalan: ${q.distance_km} km (± ${q.duration_minutes} mnt • ${routeTag})`,
        }));
      }
    } catch {
      setAddressConfirmed(true);
    } finally {
      setEstimatingRoute(false);
    }
  };

  const handleMapLocationSelected = ({ latitude, longitude, address, fromSearch, fromMapClick, addressOnly }) => {
    if (address) {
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
      info: `Titik dipilih (${latitude}, ${longitude}) • Menghitung jarak rute jalan...`,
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
        info: "Browser tidak mendukung fitur Geolocation GPS.",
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
          info: `Titik GPS aktif (${lat}, ${lng}) • Membaca alamat & rute jalan...`,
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
          .catch(() => {});
      },
      () => {
        setGpsState((prev) => ({
          ...prev,
          detecting: false,
          info: "Izin lokasi ditolak atau sinyal GPS tidak tersedia. Silakan cari alamat atau klik langsung titik pada peta.",
        }));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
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

      if (settingsRes.status === "fulfilled" && settingsRes.value?.data) {
        const s = settingsRes.value.data;
        const sBaseFee = Number(s.shipping_base_fee ?? s.shipping_cost_default) || 8000;
        const sBaseDist = Number(s.shipping_base_distance_km) || 3;
        const sPerKm = Number(s.shipping_per_km_fee) || 2500;
        const sMaxDist = Number(s.max_delivery_distance_km) || 25;
        const sFreeMin = Number(s.free_shipping_min_order) || 150000;
        const sLat = Number(s.apotek_latitude) || APOTEK_COORDS.lat;
        const sLng = Number(s.apotek_longitude) || APOTEK_COORDS.lng;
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
        // Jangan otomatis mengunci alamat sebelum pelanggan memilih sendiri alamat yang ingin dipakai
        if (addrs.length === 0) {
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

  const handleSelectSavedAddress = async (addr) => {
    setAddressMode("saved");
    setSelectedAddressId(addr.id);
    setErrorMsg("");
    setFormData((prev) => ({
      ...prev,
      recipient_name: addr.recipient_name || prev.recipient_name,
      recipient_phone: addr.recipient_phone || prev.recipient_phone,
      shipping_address: addr.address || prev.shipping_address,
    }));

    if (addr.latitude && addr.longitude) {
      const dist = calculateDistanceKm(
        storeSettings.apotek_latitude,
        storeSettings.apotek_longitude,
        addr.latitude,
        addr.longitude
      );
      setAddressConfirmed(true);
      setGpsState({
        latitude: addr.latitude,
        longitude: addr.longitude,
        distance: dist,
        detected: true,
        detecting: false,
        label: addr.label,
        info: `Buku Alamat (${addr.label}) • Menghitung jarak rute jalan...`,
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
      info: `Mencari titik koordinat jalan untuk "${addr.label}"...`,
    });

    try {
      const geoRes = await api.geocodeAddress(addr.address || "");
      const first = Array.isArray(geoRes?.data) && geoRes.data[0];
      if (first) {
        setAddressConfirmed(true);
        setGpsState({
          latitude: first.latitude,
          longitude: first.longitude,
          distance: calculateDistanceKm(
            storeSettings.apotek_latitude,
            storeSettings.apotek_longitude,
            first.latitude,
            first.longitude
          ),
          detected: true,
          detecting: false,
          label: addr.label,
          info: `Buku Alamat (${addr.label}) • Menghitung jarak rute jalan...`,
        });
        requestRoadShippingEstimate(first.latitude, first.longitude, `Buku Alamat (${addr.label})`);
      } else {
        setGpsState({
          latitude: null,
          longitude: null,
          distance: 0,
          detected: false,
          detecting: false,
          label: addr.label,
          info: `Titik peta untuk "${addr.label}" belum tersimpan. Klik lokasi pada peta di bawah atau gunakan GPS untuk menghitung ongkir.`,
        });
      }
    } catch {
      setGpsState((prev) => ({
        ...prev,
        detecting: false,
        info: `Klik lokasi pada peta di bawah atau gunakan GPS untuk menghitung ongkir "${addr.label}".`,
      }));
    }
  };

  const handleChooseCustomAddress = () => {
    setAddressMode("custom");
    setSelectedAddressId(null);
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
      info: "Cari nama jalan, gunakan GPS, atau klik titik lokasi pengantaran pada peta untuk menghitung ongkir.",
    });
  };

  // Update quantity handler (+ or -)
  const handleUpdateQty = async (cartItemId, currentQty, delta, maxStock = null) => {
    const newQty = currentQty + delta;
    if (newQty < 1) {
      handleRemoveItem(cartItemId);
      return;
    }

    if (newQty > 10) {
      setErrorMsg("Batas maksimal pembelian adalah 10 unit per jenis obat.");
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
      message: "Seluruh obat di dalam keranjang belanja Anda akan dihapus.",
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
  const shiftOptions = getShiftOptions(storeSettings, shiftAvailability);
  const allShiftsUnavailable = shiftOptions.every((o) => o.disabled);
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
      setErrorMsg("Semua jadwal pengantaran Shift saat ini penuh atau ditutup oleh Admin Apotek.");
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
          .catch(() => {});
      }

      // Clean the cart after checkout
      await api.clearCart();
      if (onCartUpdated) onCartUpdated();

      const isSimUrl = Boolean(res.redirect_url && res.redirect_url.includes("simulated-order-"));

      setLastOrder({
        order_id: res.order_id,
        redirect_url: res.redirect_url,
        payment_method: formData.payment_method,
        payment_deadline: res.payment_deadline,
        warning: res.warning,
        total: res.total_payment ?? totalPayment,
        itemsCount: cartItems.length,
        recipient: formData.recipient_name,
        address: formData.shipping_address,
        shiftSummary: `${selectedShiftObj.title} • ${selectedShiftObj.timeRange}`,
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
        <p style={{ color: "var(--color-text-muted)", fontWeight: 600 }}>Memuat keranjang belanja Anda...</p>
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
      <div className="card animate-fade-in" style={{ maxWidth: "640px", margin: "0 auto", padding: "36px 32px", textAlign: "center" }}>
        <div style={{
          width: "48px",
          height: "48px",
          borderRadius: "var(--radius-md)",
          background: "var(--color-primary-light)",
          border: "1px solid var(--color-primary-border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          margin: "0 auto 16px",
          color: "var(--color-primary)"
        }}>
          <CheckCircle2 size={24} />
        </div>

        <h2 style={{ fontSize: "1.5rem", fontWeight: 600, marginBottom: "8px", color: "#111827" }}>
          Pesanan berhasil dibuat
        </h2>
        <p style={{ color: "#4b5563", marginBottom: "24px", fontSize: "0.92rem" }}>
          Nomor pesanan <strong style={{ fontFamily: "var(--font-mono)", color: "#111827" }}>#{lastOrder.order_id}</strong> telah tercatat di sistem Apotek Hadinata.
        </p>

        <div style={{
          background: "var(--color-bg)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          padding: "20px",
          textAlign: "left",
          marginBottom: "28px"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
            <span style={{ color: "var(--color-text-muted)" }}>Penerima:</span>
            <span style={{ fontWeight: 600 }}>{lastOrder.recipient}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
            <span style={{ color: "var(--color-text-muted)" }}>Alamat Kirim:</span>
            <span style={{ fontWeight: 500, maxWidth: "60%", textAlign: "right" }}>{lastOrder.address}</span>
          </div>
          {lastOrder.shiftSummary && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
              <span style={{ color: "var(--color-text-muted)" }}>Jadwal Pengantaran:</span>
              <span style={{ fontWeight: 600, color: "var(--color-primary)", maxWidth: "60%", textAlign: "right" }}>
                {lastOrder.shiftSummary}
              </span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
            <span style={{ color: "var(--color-text-muted)" }}>Metode Pembayaran:</span>
            <span style={{ fontWeight: 700 }}>
              {lastOrder.payment_method === "COD" ? "Bayar di Tempat (COD)" : "Transfer / QRIS"}
            </span>
          </div>
          {lastOrder.payment_deadline && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
              <span style={{ color: "var(--color-text-muted)" }}>Bayar Sebelum:</span>
              <span style={{ fontWeight: 700, color: "var(--color-warning)" }}>
                {new Date(lastOrder.payment_deadline).toLocaleTimeString("id-ID", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                WIB
              </span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
            <span style={{ color: "#6b7280" }}>Total tagihan</span>
            <span style={{ fontWeight: 600, color: "#111827", fontSize: "1.08rem", fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}>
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

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {lastOrder.payment_method === "COD" && (
            <div className="alert alert-info" style={{ textAlign: "left", marginBottom: "4px" }}>
              <Truck size={18} />
              <span>
                Pesanan COD Anda sedang diproses. Siapkan uang tunai saat kurir tiba di alamat tujuan.
              </span>
            </div>
          )}
          {lastOrder.paid ? (
            <div className="alert alert-success" style={{ textAlign: "left", marginBottom: "4px" }}>
              <CheckCircle2 size={18} />
              <span>
                Pembayaran terverifikasi lunas. Pesanan #{lastOrder.order_id} kini menunggu ACC dari Admin Apotek.
              </span>
            </div>
          ) : lastOrder.payment_failed_msg ? (
            <div className="alert alert-danger" style={{ textAlign: "left", marginBottom: "4px" }}>
              <AlertCircle size={18} />
              <span>{lastOrder.payment_failed_msg}</span>
            </div>
          ) : (
            lastOrder.redirect_url &&
            (isSimulatedMidtrans ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", padding: "14px", fontSize: "1rem" }}
                onClick={() => setShowSimMidtrans(true)}
              >
                <CreditCard size={18} />
                Bayar Sekarang
              </button>
            ) : (
              <>
                <a
                  href={lastOrder.redirect_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                  style={{ width: "100%", padding: "14px", fontSize: "1rem" }}
                >
                  <CreditCard size={18} />
                  Buka Pembayaran Midtrans Snap
                  <ExternalLink size={16} />
                </a>
                <div style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                  Status pembayaran akan otomatis terverifikasi LUNAS begitu transaksi di Midtrans berhasil.
                </div>
              </>
            ))
          )}

          <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
            <button
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={onBackToCatalog}
            >
              Belanja Obat Lain
            </button>
            <button
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={onNavigateToOrders}
            >
              <ReceiptText size={16} />
              Lihat Riwayat Pesanan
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
          Anda belum menambahkan sediaan obat ke dalam keranjang. Pilih obat yang dibutuhkan melalui katalog farmasi kami.
        </p>
        <button className="btn btn-primary" onClick={onBackToCatalog}>
          Jelajahi Katalog Obat
          <ArrowRight size={16} />
        </button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ maxWidth: "1120px", margin: "0 auto" }}>
      {/* Top Header + Clean 2-Step Checkout Indicator */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "24px", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <button
            type="button"
            className="uc-back-link"
            onClick={step === "checkout" ? () => setStep("cart") : onBackToCatalog}
          >
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>{step === "checkout" ? "Kembali ke troli" : "Katalog obat"}</span>
          </button>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 600, letterSpacing: "-0.015em", color: "#111827", margin: 0 }}>
            {step === "cart" ? "Troli Belanja" : "Pengiriman & Pembayaran"}
          </h1>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <div className="cart-step-indicator" aria-label="Tahap pemesanan">
            <span className={`cart-step-pill ${step === "cart" ? "is-active" : "is-done"}`}>
              <span className="cart-step-num">1</span> Troli
            </span>
            <span className="cart-step-sep" aria-hidden="true">/</span>
            <span className={`cart-step-pill ${step === "checkout" ? "is-active" : ""}`}>
              <span className="cart-step-num">2</span> Alamat &amp; bayar
            </span>
          </div>

          {step === "cart" && cartItems.length > 0 && (
            <button
              type="button"
              className="uo-danger-btn is-sm"
              onClick={handleClearCart}
            >
              <Trash2 size={14} strokeWidth={1.5} />
              <span>Kosongkan</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="alert alert-danger" style={{ marginBottom: "20px" }}>
          <AlertCircle size={18} />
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
                const maxAllowedQty = availableStock !== null ? Math.min(10, availableStock) : 10;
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
                    <div style={{ flex: 1, minWidth: "180px" }}>
                      {availableStock !== null && (
                        <div style={{ marginBottom: "4px" }}>
                          <span style={{ fontSize: "0.73rem", color: isAtMaxStock ? "var(--color-warning)" : "var(--color-text-muted)", fontFamily: "var(--font-mono)" }}>
                            Sisa stok tersedia: {availableStock} unit
                          </span>
                        </div>
                      )}
                      <h3 style={{ fontSize: "1rem", fontWeight: 600, color: "#111827", marginBottom: "4px" }}>{med.name}</h3>
                      <p style={{ color: "#111827", fontFamily: "var(--font-mono)", fontWeight: 600, fontVariantNumeric: "tabular-nums", fontSize: "0.95rem", margin: 0 }}>
                        Rp {(med.price || 0).toLocaleString("id-ID")}
                        <span style={{ fontSize: "0.78rem", color: "#6b7280", fontFamily: "var(--font-sans)", fontWeight: 400 }}> / item</span>
                      </p>
                    </div>

                    {/* Quantity Selector Pill */}
                    <div className="qty-control-pill">
                      <button
                        className="qty-btn"
                        onClick={() => handleUpdateQty(item.id, item.quantity, -1, availableStock)}
                        disabled={isUpdating}
                        title="Kurangi kuantitas"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="qty-value">{item.quantity}</span>
                      <button
                        className="qty-btn"
                        onClick={() => handleUpdateQty(item.id, item.quantity, 1, availableStock)}
                        disabled={isUpdating || isAtMaxStock}
                        title={
                          isAtMaxStock
                            ? `Batas maksimum pembelian (${maxAllowedQty} unit)`
                            : "Tambah kuantitas (maks. 10 unit/obat)"
                        }
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    {/* Subtotal & Delete */}
                    <div style={{ textAlign: "right", minWidth: "120px" }}>
                      <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>Subtotal</div>
                      <div style={{ fontWeight: 600, color: "#111827", fontSize: "0.98rem", fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}>
                        Rp {itemTotal.toLocaleString("id-ID")}
                      </div>
                      <button
                        onClick={() => handleRemoveItem(item.id)}
                        disabled={isUpdating}
                        className="btn-icon-danger"
                        title="Hapus obat ini"
                        style={{ marginTop: "6px" }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* CHECKOUT ADDRESS & PAYMENT FORM */
            <form id="checkout-form" onSubmit={handleProcessCheckout} className="card" style={{ padding: "28px" }}>
              <h3 style={{ fontSize: "1.25rem", marginBottom: "6px", display: "flex", alignItems: "center", gap: "8px" }}>
                <MapPin size={20} color="var(--color-primary)" />
                Pilih Alamat Pengantaran &amp; Hitung Ongkir
              </h3>
              <p style={{ fontSize: "0.82rem", color: "var(--color-text-muted)", marginBottom: "16px" }}>
                Pilih alamat dari Buku Alamat Anda atau tentukan titik alamat baru di peta agar ongkir dihitung sesuai rute jalan raya sebenarnya.
              </p>

              {/* KARTU PILIHAN ALAMAT (BUKU ALAMAT + ALAMAT BARU) */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px", marginBottom: "18px" }}>
                {savedAddresses.map((addr) => {
                  const isActive = addressMode === "saved" && selectedAddressId === addr.id;
                  return (
                    <button
                      key={addr.id}
                      type="button"
                      onClick={() => handleSelectSavedAddress(addr)}
                      style={{
                        textAlign: "left",
                        padding: "12px 14px",
                        borderRadius: "var(--radius-md)",
                        border: isActive ? "2px solid var(--color-primary)" : "1px solid var(--color-border)",
                        background: isActive ? "var(--color-primary-light)" : "var(--color-surface)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: "4px",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", width: "100%" }}>
                        <span style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--color-text-main)", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                          <MapPin size={14} color="var(--color-primary)" />
                          {addr.label}
                        </span>
                        {addr.is_default && (
                          <span className="badge badge-user" style={{ fontSize: "0.66rem", padding: "2px 6px" }}>
                            Utama
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.76rem", fontWeight: 600, color: "var(--color-text-main)" }}>
                        {addr.recipient_name} • {addr.recipient_phone}
                      </div>
                      <div
                        style={{
                          fontSize: "0.75rem",
                          color: "var(--color-text-muted)",
                          lineHeight: 1.35,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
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
                    padding: "12px 14px",
                    borderRadius: "var(--radius-md)",
                    border:
                      addressMode === "custom"
                        ? "2px solid var(--color-primary)"
                        : "1.5px dashed var(--color-border-strong)",
                    background: addressMode === "custom" ? "var(--color-primary-light)" : "var(--color-bg)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    gap: "4px",
                    transition: "all 0.15s ease",
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: "5px" }}>
                    <Plus size={15} />
                    Alamat Baru / Pilih di Peta
                  </span>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", lineHeight: 1.35 }}>
                    Cari jalan di Sampit, klik titik lokasi pada peta, atau pakai GPS Anda.
                  </span>
                </button>
              </div>

              {!addressMode && savedAddresses.length > 0 && (
                <div className="alert alert-info" style={{ marginBottom: "18px", fontSize: "0.83rem" }}>
                  <AlertCircle size={16} />
                  <span>
                    Pilih salah satu alamat di atas atau klik <strong>Alamat Baru / Pilih di Peta</strong> terlebih dahulu untuk melihat rute jalan dan ongkos kirim Anda.
                  </span>
                </div>
              )}

              {/* PETA INTERAKTIF RUTE JALAN (Tampil setelah memilih mode alamat) */}
              {addressMode && (
                <div
                  style={{
                    marginBottom: "18px",
                    padding: "14px",
                    background: "var(--color-bg)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--color-border)",
                  }}
                >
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
                  {gpsState.info && (
                    <div
                      style={{
                        marginTop: "8px",
                        fontSize: "0.77rem",
                        fontWeight: 600,
                        color: gpsState.detected ? "var(--color-primary)" : "var(--color-warning)",
                        fontFamily: "var(--font-mono)",
                      }}
                    >
                      {gpsState.info}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    <User size={14} style={{ marginRight: "4px" }} />
                    Nama Penerima *
                  </label>
                  <input
                    type="text"
                    className="form-input"
                    required
                    placeholder="Contoh: Budi Santoso"
                    value={formData.recipient_name}
                    onChange={(e) => setFormData({ ...formData, recipient_name: e.target.value })}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    <Phone size={14} style={{ marginRight: "4px" }} />
                    Nomor HP / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    className="form-input"
                    required
                    placeholder="08xxxxxxxxxx"
                    value={formData.recipient_phone}
                    onChange={(e) => setFormData({ ...formData, recipient_phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Alamat Lengkap Pengiriman *</label>
                <textarea
                  className="form-input"
                  required
                  rows={3}
                  placeholder="Jl. Mawar No. 45, RT 02 / RW 05, Kelurahan..."
                  value={formData.shipping_address}
                  onChange={(e) => setFormData({ ...formData, shipping_address: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Catatan Pengantaran (Opsional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Patokan rumah, pagar warna hitam, titip di satpam, dll."
                  value={formData.delivery_notes}
                  onChange={(e) => setFormData({ ...formData, delivery_notes: e.target.value })}
                />
              </div>

              <div style={{ marginTop: "24px", paddingTop: "20px", borderTop: "1px solid var(--color-border)" }}>
                <h3 style={{ fontSize: "1.2rem", marginBottom: "6px", display: "flex", alignItems: "center", gap: "8px" }}>
                  <Clock size={20} color="var(--color-primary)" />
                  Pilihan Jadwal Pengantaran (Shift Kurir)
                </h3>
                <p style={{ fontSize: "0.78rem", color: "var(--color-text-muted)", marginBottom: "14px" }}>
                  Pilih gelombang pengantaran kurir internal Apotek Hadinata Sampit sesuai waktu yang Anda inginkan.
                </p>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  {shiftOptions.map((opt) => {
                    const isSelected = !opt.disabled && selectedShiftObj.shift === opt.shift;
                    return (
                      <label
                        key={opt.shift}
                        className={`payment-radio-card ${isSelected ? "active" : ""}`}
                        style={opt.disabled ? { opacity: 0.55, cursor: "not-allowed" } : undefined}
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
                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                          <div className="pay-icon-box"><Truck size={17} /></div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>{opt.title}</div>
                            <div
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--color-text-muted)",
                                marginTop: "2px",
                              }}
                            >
                              {opt.timeRange}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {allShiftsUnavailable && (
                  <div className="alert alert-danger" style={{ marginTop: "12px", fontSize: "0.82rem" }}>
                    <AlertCircle size={16} />
                    <span>
                      Semua jadwal pengantaran Shift saat ini penuh atau sedang ditutup sementara oleh Admin Apotek.
                    </span>
                  </div>
                )}
              </div>

              <div style={{ marginTop: "24px", paddingTop: "20px", borderTop: "1px solid var(--color-border)" }}>
                <h3 style={{ fontSize: "1.2rem", marginBottom: "16px", display: "flex", alignItems: "center", gap: "8px" }}>
                  <CreditCard size={20} color="var(--color-primary)" />
                  Pilihan Pembayaran
                </h3>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <label
                    className={`payment-radio-card ${formData.payment_method === "MIDTRANS" ? "active" : ""}`}
                    onClick={() => setFormData({ ...formData, payment_method: "MIDTRANS" })}
                  >
                    <input
                      type="radio"
                      name="payment_method"
                      value="MIDTRANS"
                      checked={formData.payment_method === "MIDTRANS"}
                      onChange={() => { }}
                      style={{ display: "none" }}
                    />
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div className="pay-icon-box"><CreditCard size={17} /></div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>Transfer / QRIS</div>
                        <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                          Transfer Bank, QRIS, &amp; E-Wallet
                        </div>
                      </div>
                    </div>
                  </label>

                  <label
                    className={`payment-radio-card ${formData.payment_method === "COD" ? "active" : ""}`}
                    style={!isCodEligible ? { opacity: 0.55, cursor: "not-allowed" } : undefined}
                    onClick={() => {
                      if (isCodEligible) {
                        setFormData({ ...formData, payment_method: "COD" });
                      }
                    }}
                  >
                    <input
                      type="radio"
                      name="payment_method"
                      value="COD"
                      disabled={!isCodEligible}
                      checked={formData.payment_method === "COD"}
                      onChange={() => { }}
                      style={{ display: "none" }}
                    />
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div className="pay-icon-box"><Banknote size={17} /></div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>Bayar di Tempat (COD)</div>
                        <div style={{ fontSize: "0.75rem", color: isCodEligible ? "var(--color-text-muted)" : "var(--color-danger)" }}>
                          {isCodEligible ? "Bayar tunai langsung ke kurir saat tiba" : "Tersedia untuk transaksi hingga Rp 200.000"}
                        </div>
                      </div>
                    </div>
                  </label>
                </div>

                {!isDistanceValid && (
                  <div className="alert alert-danger" style={{ marginTop: "12px", fontSize: "0.82rem" }}>
                    <AlertCircle size={16} />
                    <span>
                      Jarak tempuh jalan ({effectiveDistanceKm} km) melebihi batas pengantaran {maxDeliveryKm} km dari Apotek Hadinata Sampit.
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
                <span>Ongkos Kirim Kurir</span>
                {estimatingRoute ? (
                  <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    Menghitung rute...
                  </span>
                ) : isFreeShipping ? (
                  <span className="badge badge-user" style={{ fontWeight: 700 }}>
                    GRATIS ONGKIR
                  </span>
                ) : step === "cart" ? (
                  <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-text-muted)" }}>
                    Pilih alamat di Checkout
                  </span>
                ) : !hasCalculatedShipping ? (
                  <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--color-warning)" }}>
                    Pilih alamat dulu
                  </span>
                ) : (
                  <span style={{ fontWeight: 600, color: "var(--color-text-main)" }}>
                    Rp {shippingCost.toLocaleString("id-ID")}
                  </span>
                )}
              </div>

              {!isFreeShipping && cartItems.length > 0 && (
                <div style={{ fontSize: "0.73rem", color: "var(--color-text-muted)", marginTop: "-6px" }}>
                  {hasCalculatedShipping
                    ? extraKm > 0
                      ? `Rute jalan ${effectiveDistanceKm} km${shippingQuote?.duration_minutes ? ` (± ${shippingQuote.duration_minutes} mnt)` : ""} • Dasar ${baseDistKm} km Rp ${baseFee.toLocaleString("id-ID")} + ${extraKm} km × Rp ${perKmFee.toLocaleString("id-ID")}`
                      : `Rute jalan ${effectiveDistanceKm} km${shippingQuote?.duration_minutes ? ` (± ${shippingQuote.duration_minutes} mnt)` : ""} • Tarif dasar s/d ${baseDistKm} km`
                    : `Tarif dasar Rp ${baseFee.toLocaleString("id-ID")} (${baseDistKm} km) + Rp ${perKmFee.toLocaleString("id-ID")}/km sesuai rute jalan alamat yang dipilih.`}
                </div>
              )}

              {step === "checkout" && (
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-text-muted)", alignItems: "center", fontSize: "0.86rem" }}>
                  <span>Jadwal Pengantaran</span>
                  <span
                    style={{
                      fontWeight: 600,
                      color: allShiftsUnavailable ? "var(--color-danger)" : "var(--color-primary)",
                      textAlign: "right",
                    }}
                  >
                    {allShiftsUnavailable ? "Shift Penuh / Tutup" : selectedShiftObj.title}
                  </span>
                </div>
              )}

              {isFreeShipping ? (
                <div style={{ fontSize: "0.75rem", color: "var(--color-primary)", background: "var(--color-primary-light)", border: "1px solid var(--color-primary-border)", padding: "7px 10px", borderRadius: "var(--radius-sm)" }}>
                  Bebas biaya pengantaran untuk transaksi di atas Rp {storeSettings.free_shipping_min_order.toLocaleString("id-ID")}.
                </div>
              ) : (
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", background: "var(--color-bg)", border: "1px solid var(--color-border)", padding: "7px 10px", borderRadius: "var(--radius-sm)" }}>
                  Tambah Rp {Math.max(0, storeSettings.free_shipping_min_order - subtotal).toLocaleString("id-ID")} lagi untuk bebas biaya pengantaran.
                </div>
              )}
            </div>

            <div style={{ paddingTop: "14px", borderTop: "2px dashed var(--color-border)", marginBottom: "20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontWeight: 600, fontSize: "0.95rem", color: "#111827" }}>
                  {step === "cart" || (!isFreeShipping && !hasCalculatedShipping) ? "Subtotal sementara" : "Total tagihan"}
                </span>
                <span style={{ fontFamily: "var(--font-mono)", fontWeight: 600, fontVariantNumeric: "tabular-nums", fontSize: "1.25rem", color: "#111827" }}>
                  Rp {totalPayment.toLocaleString("id-ID")}
                </span>
              </div>
              {step === "checkout" && !isFreeShipping && !hasCalculatedShipping && (
                <div style={{ fontSize: "0.74rem", color: "var(--color-warning)", marginTop: "4px" }}>
                  Belum termasuk ongkir — pilih alamat pengantaran di sebelah kiri.
                </div>
              )}
            </div>

            {step === "cart" ? (
              <button
                key="btn-go-checkout"
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", padding: "14px", fontSize: "1rem" }}
                onClick={(e) => {
                  e.preventDefault();
                  setErrorMsg("");
                  setStep("checkout");
                }}
              >
                Lanjut ke Checkout
                <ArrowRight size={18} />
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
                style={{ width: "100%", padding: "14px", fontSize: "1rem" }}
              >
                {submittingOrder ? (
                  <>
                    <div className="spinner-sm"></div>
                    Memproses Pemesanan...
                  </>
                ) : !hasCalculatedShipping ? (
                  <>
                    <MapPin size={18} />
                    Pilih Alamat untuk Hitung Ongkir
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={18} />
                    Konfirmasi &amp; Buat Pesanan
                  </>
                )}
              </button>
            )}

            {/* Quality & Trust Badges */}
            <div style={{ marginTop: "24px", paddingTop: "16px", borderTop: "1px solid var(--color-border)", display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                <ShieldCheck size={16} color="var(--color-primary)" />
                <span>100% Produk Obat Resmi & Terdaftar BPOM</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                <Truck size={16} color="var(--color-primary)" />
                <span>Pengantaran Cepat Kurir Apotek Hadinata</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
