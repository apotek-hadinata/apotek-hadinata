"use strict";

const { SystemSetting } = require("../models");

const DEFAULT_APOTEK_LAT = -2.5566608;
const DEFAULT_APOTEK_LNG = 112.9564639;
const URBAN_DETOUR_FACTOR = 1.35;
const OSRM_TIMEOUT_MS = 4000;
const ROUTE_CACHE_TTL_MS = 10 * 60 * 1000;
const ROUTE_CACHE_MAX_SIZE = 200;

const routeCache = new Map();

const toNumber = (val, fallback) => {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
};

const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
};

const loadShippingConfig = async (transaction = null) => {
  const rows = await SystemSetting.findAll(transaction ? { transaction } : undefined);
  const map = {};
  for (const r of rows) {
    map[r.setting_key] = r.setting_value;
  }

  const baseFee = Math.max(
    0,
    toNumber(map.shipping_base_fee, toNumber(map.shipping_cost_default, 8000))
  );
  const baseDistanceKm = Math.max(0.5, toNumber(map.shipping_base_distance_km, 3));
  const perKmFee = Math.max(0, toNumber(map.shipping_per_km_fee, 2500));
  const freeShippingMinOrder = Math.max(0, toNumber(map.free_shipping_min_order, 150000));
  const maxDistanceKm = Math.max(1, toNumber(map.max_delivery_distance_km, 25));
  const originLat = toNumber(map.apotek_latitude, DEFAULT_APOTEK_LAT);
  const originLng = toNumber(map.apotek_longitude, DEFAULT_APOTEK_LNG);

  return {
    baseFee,
    baseDistanceKm,
    perKmFee,
    freeShippingMinOrder,
    maxDistanceKm,
    originLat,
    originLng,
  };
};

const fetchOsrmRoadRoute = async (originLat, originLng, destLat, destLng) => {
  const straightKm = haversineKm(originLat, originLng, destLat, destLng);

  // Titik sangat dekat (< 50m dari apotek) — tidak perlu memanggil server eksternal
  if (straightKm < 0.05) {
    return {
      distance_km: 0.5,
      straight_distance_km: Number(straightKm.toFixed(1)),
      duration_minutes: 3,
      source: "osrm",
      route_geometry: [
        [originLat, originLng],
        [destLat, destLng],
      ],
    };
  }

  const cacheKey = `${originLat.toFixed(4)},${originLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const buildFallback = () => {
    const estimatedRoadKm = Math.max(0.5, Number((straightKm * URBAN_DETOUR_FACTOR).toFixed(1)));
    const estimatedMinutes = Math.max(3, Math.round((estimatedRoadKm / 25) * 60));
    return {
      distance_km: estimatedRoadKm,
      straight_distance_km: Number(straightKm.toFixed(1)),
      duration_minutes: estimatedMinutes,
      source: "detour_estimate",
      route_geometry: [
        [originLat, originLng],
        [destLat, destLng],
      ],
    };
  };

  if (process.env.NODE_ENV === "test" || process.env.DISABLE_OSRM === "true") {
    return buildFallback();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

  try {
    const baseUrl = (process.env.OSRM_BASE_URL || "https://router.project-osrm.org").replace(/\/+$/, "");
    const url = `${baseUrl}/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "ApotekHadinataSampit/1.0",
      },
    });

    if (!res.ok) {
      return buildFallback();
    }

    const json = await res.json();
    const route = json?.routes?.[0];
    if (!route || !Number.isFinite(route.distance)) {
      return buildFallback();
    }

    const roadKm = Math.max(0.5, Number((route.distance / 1000).toFixed(1)));
    const durationMinutes = Math.max(2, Math.round((Number(route.duration || 0) || roadKm * 150) / 60));
    const rawCoords = Array.isArray(route.geometry?.coordinates) ? route.geometry.coordinates : [];
    const routeGeometry =
      rawCoords.length >= 2
        ? rawCoords.map(([lng, lat]) => [Number(lat), Number(lng)])
        : [
            [originLat, originLng],
            [destLat, destLng],
          ];

    const result = {
      distance_km: roadKm,
      straight_distance_km: Number(straightKm.toFixed(1)),
      duration_minutes: durationMinutes,
      source: "osrm",
      route_geometry: routeGeometry,
    };

    if (routeCache.size >= ROUTE_CACHE_MAX_SIZE) {
      const oldestKey = routeCache.keys().next().value;
      if (oldestKey) routeCache.delete(oldestKey);
    }
    routeCache.set(cacheKey, {
      expiresAt: Date.now() + ROUTE_CACHE_TTL_MS,
      value: result,
    });

    return result;
  } catch {
    return buildFallback();
  } finally {
    clearTimeout(timeout);
  }
};

const computeRoadShippingFee = ({ distanceKm, subtotal = 0, config }) => {
  const safeDistance = Math.max(0.5, Number(Number(distanceKm || 0).toFixed(1)));
  const safeSubtotal = Math.max(0, Number(subtotal || 0));

  const isWithinRange = safeDistance <= config.maxDistanceKm;
  const extraKm =
    safeDistance > config.baseDistanceKm ? Math.ceil(safeDistance - config.baseDistanceKm) : 0;
  const calculatedCost = config.baseFee + extraKm * config.perKmFee;
  const isFreeShipping = safeSubtotal > 0 && safeSubtotal >= config.freeShippingMinOrder;
  const shippingCost = isFreeShipping ? 0 : calculatedCost;

  return {
    distance_km: safeDistance,
    is_within_range: isWithinRange,
    max_distance_km: config.maxDistanceKm,
    base_fee: config.baseFee,
    base_distance_km: config.baseDistanceKm,
    per_km_fee: config.perKmFee,
    extra_km: extraKm,
    raw_shipping_cost: calculatedCost,
    free_shipping_min_order: config.freeShippingMinOrder,
    is_free_shipping: isFreeShipping,
    shipping_cost: shippingCost,
  };
};

const calculateShippingEstimate = async ({
  latitude,
  longitude,
  subtotal = 0,
  transaction = null,
} = {}) => {
  const config = await loadShippingConfig(transaction);
  const hasCoords =
    latitude !== undefined &&
    latitude !== null &&
    longitude !== undefined &&
    longitude !== null &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude));

  const destLat = hasCoords ? Number(latitude) : config.originLat;
  const destLng = hasCoords ? Number(longitude) : config.originLng;

  const routeInfo = hasCoords
    ? await fetchOsrmRoadRoute(config.originLat, config.originLng, destLat, destLng)
    : {
        distance_km: 1,
        straight_distance_km: 0.7,
        duration_minutes: 5,
        source: "default_origin",
      };

  const pricing = computeRoadShippingFee({
    distanceKm: routeInfo.distance_km,
    subtotal,
    config,
  });

  return {
    ...routeInfo,
    ...pricing,
    origin: {
      latitude: config.originLat,
      longitude: config.originLng,
    },
    destination: {
      latitude: destLat,
      longitude: destLng,
    },
  };
};

const searchAddressSampit = async (queryText) => {
  const clean = String(queryText || "").trim();
  if (clean.length < 3 || process.env.NODE_ENV === "test") return [];

  const formatPhotonFeature = (f) => {
    const p = f.properties || {};
    const [lng, lat] = f.geometry?.coordinates || [];
    const parts = [p.name, p.street, p.district || p.suburb, p.city || p.county, p.state]
      .filter(Boolean)
      .filter((v, idx, arr) => arr.indexOf(v) === idx);
    return {
      display_name: parts.join(", ") || clean,
      short_name: p.name || p.street || clean,
      latitude: Number(Number(lat).toFixed(6)),
      longitude: Number(Number(lng).toFixed(6)),
    };
  };

  // 1. Prioritas: Photon OpenStreetMap dengan bounding box Sampit / Kotawaringin Timur
  const tryPhoton = async (withBbox) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const params = new URLSearchParams({
        q: clean,
        lat: String(DEFAULT_APOTEK_LAT),
        lon: String(DEFAULT_APOTEK_LNG),
        limit: "6",
      });
      if (withBbox) {
        params.set("bbox", "112.70,-2.78,113.20,-2.30");
      }
      const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
        signal: controller.signal,
        headers: { Accept: "application/json", "User-Agent": "ApotekHadinataSampit/1.0" },
      });
      if (!res.ok) return [];
      const json = await res.json();
      const features = Array.isArray(json?.features) ? json.features : [];
      return features
        .filter((f) => Array.isArray(f.geometry?.coordinates) && f.geometry.coordinates.length >= 2)
        .map(formatPhotonFeature);
    } catch {
      return [];
    } finally {
      clearTimeout(timeout);
    }
  };

  let results = await tryPhoton(true);
  if (results.length === 0) {
    results = await tryPhoton(false);
  }
  if (results.length > 0) {
    return results.sort(
      (a, b) =>
        haversineKm(DEFAULT_APOTEK_LAT, DEFAULT_APOTEK_LNG, a.latitude, a.longitude) -
        haversineKm(DEFAULT_APOTEK_LAT, DEFAULT_APOTEK_LNG, b.latitude, b.longitude)
    );
  }

  // 2. Fallback: Nominatim OpenStreetMap
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const params = new URLSearchParams({
      q: clean,
      format: "jsonv2",
      addressdetails: "1",
      countrycodes: "id",
      limit: "6",
      viewbox: "112.70,-2.30,113.20,-2.78",
      bounded: "0",
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Accept-Language": "id",
        "User-Agent": "ApotekHadinataSampit/1.0",
      },
    });
    if (!res.ok) return [];
    const list = await res.json();
    if (!Array.isArray(list)) return [];
    return list
      .filter((item) => Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)))
      .map((item) => ({
        display_name: item.display_name,
        short_name: item.name || item.display_name?.split(",")?.[0] || clean,
        latitude: Number(Number(item.lat).toFixed(6)),
        longitude: Number(Number(item.lon).toFixed(6)),
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
};

const reverseGeocodeCoords = async (latitude, longitude) => {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || process.env.NODE_ENV === "test") {
    return null;
  }

  const fetchJsonWithTimeout = async (url, headers, timeoutMs = 4500) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, headers });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const baseHeaders = {
    Accept: "application/json",
    "Accept-Language": "id",
    "User-Agent": "ApotekHadinataSampit/1.0",
  };

  const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&limit=4`;
  const nomUrl = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&format=jsonv2&addressdetails=1&zoom=18`;

  const [photonJson, nomJson] = await Promise.all([
    fetchJsonWithTimeout(photonUrl, baseHeaders, 4000),
    fetchJsonWithTimeout(nomUrl, baseHeaders, 4500),
  ]);

  const photonFeatures = Array.isArray(photonJson?.features) ? photonJson.features : [];
  const streetFeature =
    photonFeatures.find((f) => f?.properties?.type === "street" && f?.properties?.name) ||
    photonFeatures.find((f) => f?.properties?.street) ||
    photonFeatures.find((f) => f?.properties?.name);
  const p = streetFeature?.properties || photonFeatures[0]?.properties || {};
  const a = nomJson?.address || {};

  // Ambil nama jalan / tempat terdekat yang paling spesifik
  const roadName =
    a.road ||
    a.pedestrian ||
    a.footway ||
    (p.type === "street" ? p.name : null) ||
    p.street ||
    p.name ||
    "";

  const placeName =
    p.type !== "street" && p.name && p.name !== roadName && !/^class$/i.test(p.name)
      ? p.name
      : a.amenity || a.building || "";

  const houseNumber = a.house_number || p.housenumber || "";
  const kelurahan =
    a.village ||
    a.suburb ||
    a.neighbourhood ||
    a.hamlet ||
    p.district ||
    (p.city && !/^sampit$/i.test(p.city) ? p.city : "") ||
    "";
  const kecamatan = a.city_district || "";
  const city = a.city || a.town || (p.city && /^sampit$/i.test(p.city) ? p.city : "");
  const county = a.county || p.county || "";
  const state = a.state || p.state || "";
  const postcode = a.postcode || p.postcode || "";

  const streetPart = [placeName, roadName ? `${roadName}${houseNumber ? ` No. ${houseNumber}` : ""}` : ""]
    .filter(Boolean)
    .join(", ");

  const rawParts = [streetPart, kelurahan, kecamatan, city, county, state]
    .map((s) => String(s || "").trim())
    .filter(Boolean);

  // Deduplikasi segmen secara case-insensitive
  const uniqueParts = [];
  const seen = new Set();
  for (const part of rawParts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueParts.push(part);
    }
  }

  if (uniqueParts.length > 0) {
    const formatted = uniqueParts.join(", ");
    return postcode ? `${formatted} ${postcode}` : formatted;
  }

  return nomJson?.display_name || null;
};

module.exports = {
  URBAN_DETOUR_FACTOR,
  haversineKm,
  loadShippingConfig,
  fetchOsrmRoadRoute,
  computeRoadShippingFee,
  calculateShippingEstimate,
  searchAddressSampit,
  reverseGeocodeCoords,
};
