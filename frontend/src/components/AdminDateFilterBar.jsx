import React, { useState } from "react";
import { Calendar, Clock, X } from "lucide-react";
import {
  DATE_PRESETS,
  parseCustomDateRange,
  buildCustomDateRange,
  formatDateFilterLabel,
} from "../utils/dateFilter";
import { SelectDropdown } from "./SelectDropdown";

export const AdminDateFilterBar = ({
  preset,
  customDate,
  onPresetChange,
  onDateChange,
  compact = false,
}) => {
  const [mobileRangeOpen, setMobileRangeOpen] = useState(false);
  const { start: startDate, end: endDate } = parseCustomDateRange(preset === "date" ? customDate : "");
  const hasCustomDate = preset === "date" && Boolean(startDate || endDate);
  const showMobileRangeRow = mobileRangeOpen || preset === "date";

  const handleStartChange = (val) => {
    const next = buildCustomDateRange(val, endDate);
    if (next) {
      onDateChange(next);
    } else {
      onPresetChange("all");
      setMobileRangeOpen(false);
    }
  };

  const handleEndChange = (val) => {
    const next = buildCustomDateRange(startDate, val);
    if (next) {
      onDateChange(next);
    } else {
      onPresetChange("all");
      setMobileRangeOpen(false);
    }
  };

  const handleClearCustom = () => {
    onPresetChange("all");
    setMobileRangeOpen(false);
  };

  const mobileRangeLabel = hasCustomDate
    ? formatDateFilterLabel("date", customDate)
    : "Pilih tanggal";

  return (
    <div className={`admin-date-bar ${compact ? "is-compact" : ""}`} role="group" aria-label="Filter tanggal harian">
      <div className="admin-date-mobile-top">
        <SelectDropdown
          className="admin-date-select"
          value={preset}
          prefixIcon={<Clock size={14} strokeWidth={1.8} />}
          onChange={(e) => {
            const val = e.target.value;
            if (val === "date") {
              setMobileRangeOpen(true);
            } else {
              setMobileRangeOpen(false);
              onPresetChange(val);
            }
          }}
          aria-label="Pilih rentang tanggal"
        >
          {DATE_PRESETS.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
          <option value="date">Pilih tanggal</option>
        </SelectDropdown>

        <button
          type="button"
          className={`admin-date-mobile-toggle ${hasCustomDate || showMobileRangeRow ? "is-active" : ""}`}
          onClick={() => setMobileRangeOpen((prev) => !prev)}
          aria-expanded={showMobileRangeRow}
        >
          <Calendar size={14} strokeWidth={1.7} />
          <span className="admin-date-mobile-toggle-text">{mobileRangeLabel}</span>
        </button>
      </div>

      <div
        className={`admin-date-picker-wrap admin-date-range-wrap ${hasCustomDate ? "is-active" : ""} ${showMobileRangeRow ? "is-mobile-open" : ""}`}
      >
        <input
          type="date"
          className="admin-date-input"
          value={startDate}
          max={endDate || undefined}
          onChange={(e) => handleStartChange(e.target.value)}
          aria-label="Tanggal mulai"
          title="Tanggal mulai"
        />
        <span className="admin-date-sep" aria-hidden="true">–</span>
        <input
          type="date"
          className="admin-date-input"
          value={endDate}
          min={startDate || undefined}
          onChange={(e) => handleEndChange(e.target.value)}
          aria-label="Tanggal selesai"
          title="Tanggal selesai (kosongkan untuk 1 hari)"
        />
        {hasCustomDate && (
          <button
            type="button"
            className="admin-date-clear"
            onClick={handleClearCustom}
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
