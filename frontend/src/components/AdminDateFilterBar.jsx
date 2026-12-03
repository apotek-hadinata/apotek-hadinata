import React from "react";
import { Calendar, X } from "lucide-react";
import { DATE_PRESETS } from "../utils/dateFilter";

export const AdminDateFilterBar = ({
  preset,
  customDate,
  onPresetChange,
  onDateChange,
  compact = false,
}) => {
  return (
    <div className={`admin-date-bar ${compact ? "is-compact" : ""}`} role="group" aria-label="Filter tanggal harian">
      <div className="admin-date-presets">
        {DATE_PRESETS.map((item) => {
          const isActive = preset === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`admin-date-pill ${isActive ? "is-active" : ""}`}
              onClick={() => onPresetChange(item.key)}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className={`admin-date-picker-wrap ${preset === "date" && customDate ? "is-active" : ""}`}>
        <Calendar size={14} strokeWidth={1.6} />
        <input
          type="date"
          className="admin-date-input"
          value={preset === "date" ? customDate : ""}
          onChange={(e) => {
            const val = e.target.value;
            if (val) {
              onDateChange(val);
            } else {
              onPresetChange("all");
            }
          }}
          aria-label="Pilih tanggal spesifik"
          title="Pilih tanggal spesifik"
        />
        {preset === "date" && customDate && (
          <button
            type="button"
            className="admin-date-clear"
            onClick={() => onPresetChange("all")}
            title="Hapus filter tanggal"
            aria-label="Hapus filter tanggal"
          >
            <X size={13} />
          </button>
        )}
      </div>
    </div>
  );
};
