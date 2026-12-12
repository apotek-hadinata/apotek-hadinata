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
  originLat = -2.5566608,
  originLng = 112.9564639,
  destLat = null,
  destLng = null,
  onSelectLocation,
  onDetectGps,
  detectingGps = false,
}) => {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const destMarkerRef = useRef(null);
  const onSelectRef = useRef(onSelectLocation);
  const pinRequestIdRef = useRef(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchHint, setSearchHint] = useState("");
  const [resolvingPin, setResolvingPin] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  const handlePinPicked = async (lat, lng) => {
    const reqId = ++pinRequestIdRef.current;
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
      if (reqId !== pinRequestIdRef.current) return;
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
      if (reqId === pinRequestIdRef.current) {
        setResolvingPin(false);
      }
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

    map.on("click", (e) => {
      handlePinPicked(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      destMarkerRef.current = null;
    };
  }, []);

  // Sinkronkan posisi pin lokasi pelanggan (gaya Shopee: fokus 1 pin titik pengantaran saja)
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
          icon: createPinIcon("#e11d48", "Lokasi Pengantaran"),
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

      map.setView([latNum, lngNum], Math.max(map.getZoom(), 16), { animate: true });
    } else {
      if (destMarkerRef.current) {
        map.removeLayer(destMarkerRef.current);
        destMarkerRef.current = null;
      }
      map.setView([originLat, originLng], 14);
    }
  }, [originLat, originLng, destLat, destLng]);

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
    <div className="dmp-wrap">
      {/* Bar Pencarian Alamat & GPS */}
      <div className="dmp-toolbar">
        <div className="dmp-search-group">
          <input
            type="text"
            className="prof-input dmp-search-input"
            placeholder="Cari jalan atau lokasi..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSearch();
              }
            }}
          />
          <button
            type="button"
            className="dmp-search-btn"
            onClick={handleSearch}
            disabled={searching}
            aria-label="Cari lokasi"
            title="Cari lokasi"
          >
            {searching ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
            <span className="dmp-btn-label">Cari</span>
          </button>
        </div>

        {onDetectGps && (
          <button
            type="button"
            className="dmp-gps-btn"
            onClick={onDetectGps}
            disabled={detectingGps}
            title="Gunakan GPS Saya"
          >
            <Navigation size={13} />
            <span className="dmp-gps-full">{detectingGps ? "Mendeteksi..." : "Gunakan GPS"}</span>
            <span className="dmp-gps-short">{detectingGps ? "..." : "GPS"}</span>
          </button>
        )}
      </div>

      {searchHint && <div className="dmp-hint">{searchHint}</div>}

      {/* Dropdown Hasil Pencarian */}
      {searchResults.length > 0 && (
        <div className="dmp-results">
          {searchResults.map((item, idx) => (
            <button
              key={`${item.latitude}-${item.longitude}-${idx}`}
              type="button"
              className="dmp-result-item"
              onClick={() => {
                pinRequestIdRef.current += 1;
                setResolvingPin(false);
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
            >
              <MapPin size={13} color="var(--color-primary)" className="dmp-result-icon" />
              <span>{item.display_name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Kanvas Peta OpenStreetMap */}
      <div className="dmp-map-frame">
        <div ref={mapContainerRef} className="dmp-map-canvas" />
        {resolvingPin && <div className="dmp-resolving-pill">Membaca alamat...</div>}
      </div>

      <div className="dmp-tip">Ketuk peta atau geser pin untuk menentukan titik pengantaran.</div>
    </div>
  );
};
