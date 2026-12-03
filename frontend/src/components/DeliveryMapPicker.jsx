import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Search, Navigation, MapPin, Loader2 } from "lucide-react";
import { api } from "../services/api";

const createPinIcon = (bgColor, label) =>
  L.divIcon({
    className: "custom-leaflet-pin",
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:${bgColor};color:#ffffff;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 8px rgba(15,23,42,0.28);border:2px solid #ffffff;">${label}</div>
      <div style="width:12px;height:12px;background:${bgColor};border:2px solid #ffffff;border-radius:50%;margin-top:2px;box-shadow:0 1px 4px rgba(15,23,42,0.35);"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

export const DeliveryMapPicker = ({
  originLat = -2.5332,
  originLng = 112.9561,
  destLat = null,
  destLng = null,
  routeGeometry = null,
  routeSource = "osrm",
  onSelectLocation,
  onDetectGps,
  detectingGps = false,
}) => {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const originMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const routeLineRef = useRef(null);
  const onSelectRef = useRef(onSelectLocation);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchHint, setSearchHint] = useState("");
  const [resolvingPin, setResolvingPin] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  const handlePinPicked = async (lat, lng) => {
    const cleanLat = Number(Number(lat).toFixed(6));
    const cleanLng = Number(Number(lng).toFixed(6));
    if (onSelectRef.current) {
      onSelectRef.current({
        latitude: cleanLat,
        longitude: cleanLng,
        address: null,
        fromMapClick: true,
      });
    }

    try {
      setResolvingPin(true);
      const res = await api.reverseGeocode(cleanLat, cleanLng);
      const resolvedAddr = res?.data?.address || null;
      if (resolvedAddr && onSelectRef.current) {
        onSelectRef.current({
          latitude: cleanLat,
          longitude: cleanLng,
          address: resolvedAddr,
          fromMapClick: true,
          addressOnly: true,
        });
      }
    } catch {
      // biarkan koordinat tetap aktif meski reverse geocode gagal
    } finally {
      setResolvingPin(false);
    }
  };

  // Inisialisasi peta Leaflet sekali
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [originLat, originLng],
      zoom: 14,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    originMarkerRef.current = L.marker([originLat, originLng], {
      icon: createPinIcon("#0f766e", "Apotek Hadinata"),
      interactive: false,
    }).addTo(map);

    map.on("click", (e) => {
      handlePinPicked(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      originMarkerRef.current = null;
      destMarkerRef.current = null;
      routeLineRef.current = null;
    };
  }, []);

  // Sinkronkan posisi pin Apotek
  useEffect(() => {
    if (originMarkerRef.current) {
      originMarkerRef.current.setLatLng([originLat, originLng]);
    }
  }, [originLat, originLng]);

  // Sinkronkan posisi pin tujuan & garis rute jalan OSRM
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const hasDest =
      destLat !== null &&
      destLat !== undefined &&
      destLng !== null &&
      destLng !== undefined &&
      Number.isFinite(Number(destLat)) &&
      Number.isFinite(Number(destLng));

    if (hasDest) {
      const latNum = Number(destLat);
      const lngNum = Number(destLng);

      if (!destMarkerRef.current) {
        const marker = L.marker([latNum, lngNum], {
          icon: createPinIcon("#e11d48", "Tujuan Antar"),
          draggable: true,
        }).addTo(map);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          handlePinPicked(pos.lat, pos.lng);
        });
        destMarkerRef.current = marker;
      } else {
        destMarkerRef.current.setLatLng([latNum, lngNum]);
      }

      if (routeLineRef.current) {
        map.removeLayer(routeLineRef.current);
        routeLineRef.current = null;
      }

      const points =
        Array.isArray(routeGeometry) && routeGeometry.length >= 2
          ? routeGeometry
          : [
              [originLat, originLng],
              [latNum, lngNum],
            ];

      routeLineRef.current = L.polyline(points, {
        color: "#0d9488",
        weight: 4.5,
        opacity: 0.9,
        dashArray: routeSource === "osrm" ? undefined : "7, 7",
      }).addTo(map);

      const bounds = L.latLngBounds(points);
      bounds.extend([originLat, originLng]);
      bounds.extend([latNum, lngNum]);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    } else {
      if (destMarkerRef.current) {
        map.removeLayer(destMarkerRef.current);
        destMarkerRef.current = null;
      }
      if (routeLineRef.current) {
        map.removeLayer(routeLineRef.current);
        routeLineRef.current = null;
      }
      map.setView([originLat, originLng], 14);
    }
  }, [originLat, originLng, destLat, destLng, routeGeometry, routeSource]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      setSearchHint("Ketik minimal 3 huruf nama jalan / lokasi di Sampit.");
      return;
    }
    try {
      setSearching(true);
      setSearchHint("");
      const res = await api.geocodeAddress(q);
      const list = Array.isArray(res?.data) ? res.data : [];
      setSearchResults(list);
      if (list.length === 0) {
        setSearchHint("Lokasi tidak ditemukan. Coba kata kunci lebih umum atau klik langsung titik pada peta.");
      }
    } catch {
      setSearchHint("Gagal mencari lokasi. Anda tetap dapat mengeklik langsung pada peta.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {/* Bar Pencarian Alamat & GPS */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 240px", display: "flex", gap: "6px" }}>
          <input
            type="text"
            className="form-input"
            placeholder="Cari jalan / lokasi di Sampit (mis. Jl. Tjilik Riwut, Baamang)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearch();
              }
            }}
            style={{ flex: 1, fontSize: "0.84rem" }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleSearch}
            disabled={searching}
            style={{ whiteSpace: "nowrap" }}
          >
            {searching ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
            Cari
          </button>
        </div>

        {onDetectGps && (
          <button
            type="button"
            className="btn btn-outline-primary btn-sm"
            onClick={onDetectGps}
            disabled={detectingGps}
            style={{ whiteSpace: "nowrap" }}
          >
            <Navigation size={13} />
            {detectingGps ? "Mendeteksi GPS..." : "Gunakan GPS Saya"}
          </button>
        )}
      </div>

      {searchHint && (
        <div style={{ fontSize: "0.76rem", color: "var(--color-text-muted)" }}>{searchHint}</div>
      )}

      {/* Dropdown Hasil Pencarian */}
      {searchResults.length > 0 && (
        <div
          style={{
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-sm)",
            background: "var(--color-surface)",
            maxHeight: "170px",
            overflowY: "auto",
          }}
        >
          {searchResults.map((item, idx) => (
            <button
              key={`${item.latitude}-${item.longitude}-${idx}`}
              type="button"
              onClick={() => {
                setSearchResults([]);
                setSearchQuery(item.short_name);
                if (onSelectLocation) {
                  onSelectLocation({
                    latitude: item.latitude,
                    longitude: item.longitude,
                    address: item.display_name,
                    fromSearch: true,
                  });
                }
              }}
              style={{
                width: "100%",
                textAlign: "left",
                padding: "9px 12px",
                border: "none",
                borderBottom: idx < searchResults.length - 1 ? "1px solid var(--color-border)" : "none",
                background: "transparent",
                cursor: "pointer",
                display: "flex",
                alignItems: "flex-start",
                gap: "8px",
                fontSize: "0.8rem",
                color: "var(--color-text-main)",
              }}
            >
              <MapPin size={14} color="var(--color-primary)" style={{ marginTop: "2px", flexShrink: 0 }} />
              <span>{item.display_name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Kanvas Peta OpenStreetMap + Rute Jalan Asli */}
      <div
        style={{
          position: "relative",
          borderRadius: "var(--radius-md)",
          overflow: "hidden",
          border: "1px solid var(--color-border)",
        }}
      >
        <div ref={mapContainerRef} style={{ width: "100%", height: "250px", zIndex: 1 }} />
        {resolvingPin && (
          <div
            style={{
              position: "absolute",
              bottom: "8px",
              left: "8px",
              zIndex: 500,
              background: "rgba(15, 23, 42, 0.82)",
              color: "#ffffff",
              fontSize: "0.72rem",
              padding: "4px 9px",
              borderRadius: "999px",
            }}
          >
            Membaca nama jalan dari titik peta...
          </div>
        )}
      </div>

      <div style={{ fontSize: "0.74rem", color: "var(--color-text-muted)" }}>
        Klik atau geser pin merah <strong>Tujuan Antar</strong> pada peta untuk menyesuaikan titik alamat. Garis hijau menunjukkan jalur jalan raya dari Apotek Hadinata.
      </div>
    </div>
  );
};
