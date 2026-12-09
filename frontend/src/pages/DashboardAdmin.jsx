import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { SelectDropdown } from "../components/SelectDropdown";
import {
  getLastNDaysKeys,
  getRelativeDateKey,
  toLocalDateKey,
  parseCustomDateRange,
  buildCustomDateRange,
  matchesDateFilter,
  formatDateFilterLabel,
  getDateRangeKeys,
} from "../utils/dateFilter";
import {
  Clock,
  MessageSquare,
  Banknote,
  ShieldAlert,
  Calendar,
  X,
} from "lucide-react";

const PERIOD_OPTIONS = [
  { key: "today", label: "Hari ini", chartTitle: "Tren Penjualan · 7 Hari" },
  { key: "7d", label: "7 hari", chartTitle: "Tren Penjualan · 7 Hari" },
  { key: "30d", label: "30 hari", chartTitle: "Tren Penjualan · 30 Hari" },
  { key: "6m", label: "6 bulan", chartTitle: "Tren Penjualan · 6 Bulan" },
  { key: "12m", label: "12 bulan", chartTitle: "Tren Penjualan · 12 Bulan" },
];

const formatCompactRupiah = (amount) => {
  const num = Number(amount || 0);
  if (num >= 1000000) return `${(num / 1000000).toFixed(1).replace(".0", "")}jt`;
  if (num >= 1000) return `${Math.round(num / 1000)}rb`;
  return String(num);
};

const getNiceChartMax = (maxVal) => {
  if (!maxVal || maxVal <= 0) return 100000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const normalized = maxVal / magnitude;
  const step = normalized <= 1.2 ? 1.2 : normalized <= 1.5 ? 1.5 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return Math.ceil((step * magnitude) / 2) * 2;
};

const isPaidValidOrder = (o) =>
  o.payment_status === "paid" &&
  !["cancelled", "rejected", "expired"].includes(o.order_status);

const getMonthKeyOffset = (offsetMonths) => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const matchesDashboardPeriod = (createdAt, period, customDate) => {
  const key = toLocalDateKey(createdAt);
  if (!key) return false;
  if (period === "date") return matchesDateFilter(createdAt, "date", customDate);
  if (period === "today") return key === getRelativeDateKey(0);
  if (period === "7d") return key >= getRelativeDateKey(-6) && key <= getRelativeDateKey(0);
  if (period === "30d") return key >= getRelativeDateKey(-29) && key <= getRelativeDateKey(0);
  if (period === "6m") return key.slice(0, 7) >= getMonthKeyOffset(-5);
  if (period === "12m") return key.slice(0, 7) >= getMonthKeyOffset(-11);
  return true;
};

const formatPeriodLabel = (period, customDate) => {
  if (period === "today") return "Hari ini";
  if (period === "7d") return "7 hari terakhir";
  if (period === "30d") return "30 hari terakhir";
  if (period === "6m") return "6 bulan terakhir";
  if (period === "12m") return "12 bulan terakhir";
  if (period === "date" && customDate) {
    return formatDateFilterLabel("date", customDate);
  }
  return "7 hari terakhir";
};

const buildChartSeries = (orders, period, todayKey, customDate = "") => {
  if (period === "date") {
    const { start, end } = parseCustomDateRange(customDate);
    if (start && end) {
      const days = getDateRangeKeys(start, end, 62);
      if (days.length > 0 && days.length <= 12) {
        return days.map((day) => {
          const paidOrders = orders.filter((o) => toLocalDateKey(o.createdAt) === day.key && isPaidValidOrder(o));
          return {
            key: day.key,
            label: day.key === todayKey ? "Hari ini" : day.shortLabel,
            tooltipLabel: day.shortLabel,
            revenue: paidOrders.reduce((sum, o) => sum + Number(o.total_payment || 0), 0),
            orderCount: paidOrders.length,
            isCurrent: day.key === todayKey,
            dayKey: day.key,
          };
        });
      }
      if (days.length > 12) {
        const chunkSize = Math.ceil(days.length / 6);
        const buckets = [];
        for (let i = 0; i < days.length; i += chunkSize) {
          const slice = days.slice(i, i + chunkSize);
          const startKey = slice[0].key;
          const endKey = slice[slice.length - 1].key;
          const paidBucketOrders = orders.filter((o) => {
            const k = toLocalDateKey(o.createdAt);
            return k >= startKey && k <= endKey && isPaidValidOrder(o);
          });
          buckets.push({
            key: `${startKey}_${endKey}`,
            label: slice.length > 1 ? `${slice[0].shortLabel.split(" ")[0]}–${slice[slice.length - 1].shortLabel}` : slice[0].shortLabel,
            tooltipLabel: `${slice[0].shortLabel} – ${slice[slice.length - 1].shortLabel}`,
            revenue: paidBucketOrders.reduce((sum, o) => sum + Number(o.total_payment || 0), 0),
            orderCount: paidBucketOrders.length,
            isCurrent: endKey === todayKey,
            dayKey: null,
          });
        }
        return buckets;
      }
    }
  }

  if (period === "today" || period === "date" || period === "7d") {
    return getLastNDaysKeys(7).map((day) => {
      const dayOrders = orders.filter((o) => toLocalDateKey(o.createdAt) === day.key);
      const paidOrders = dayOrders.filter(isPaidValidOrder);
      const revenue = paidOrders.reduce((sum, o) => sum + Number(o.total_payment || 0), 0);
      return {
        key: day.key,
        label: day.key === todayKey ? "Hari ini" : day.shortLabel,
        tooltipLabel: day.shortLabel,
        revenue,
        orderCount: paidOrders.length,
        isCurrent: day.key === todayKey,
        dayKey: day.key,
      };
    });
  }

  if (period === "30d") {
    const allDays = getLastNDaysKeys(30);
    const buckets = [];
    for (let i = 0; i < allDays.length; i += 6) {
      const slice = allDays.slice(i, i + 6);
      const startKey = slice[0].key;
      const endKey = slice[slice.length - 1].key;
      const bucketOrders = orders.filter((o) => {
        const k = toLocalDateKey(o.createdAt);
        return k >= startKey && k <= endKey;
      });
      const paidBucketOrders = bucketOrders.filter(isPaidValidOrder);
      const revenue = paidBucketOrders.reduce((sum, o) => sum + Number(o.total_payment || 0), 0);
      const label =
        slice.length > 1
          ? `${slice[0].shortLabel.split(" ")[0]}–${slice[slice.length - 1].shortLabel}`
          : slice[0].shortLabel;
      buckets.push({
        key: `${startKey}_${endKey}`,
        label,
        tooltipLabel: `${slice[0].shortLabel} – ${slice[slice.length - 1].shortLabel}`,
        revenue,
        orderCount: paidBucketOrders.length,
        isCurrent: endKey === todayKey,
        dayKey: null,
      });
    }
    return buckets;
  }

  const monthCount = period === "12m" ? 12 : 6;
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const months = [];
  for (let i = monthCount - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("id-ID", {
      month: "short",
      year: monthCount === 12 ? undefined : "2-digit",
    });
    const tooltipLabel = d.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
    const monthOrders = orders.filter((o) => toLocalDateKey(o.createdAt).startsWith(monthKey));
    const paidMonthOrders = monthOrders.filter(isPaidValidOrder);
    const revenue = paidMonthOrders.reduce((sum, o) => sum + Number(o.total_payment || 0), 0);
    months.push({
      key: monthKey,
      label,
      tooltipLabel,
      revenue,
      orderCount: paidMonthOrders.length,
      isCurrent: monthKey === currentMonthKey,
      dayKey: null,
    });
  }
  return months;
};

export const DashboardAdmin = ({ onNavigate }) => {
  const [orders, setOrders] = useState([]);
  const [chatRooms, setChatRooms] = useState([]);
  const [warningBatchCount, setWarningBatchCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // 1 filter periode tunggal yang menyinkronkan KPI Omzet & Grafik Penjualan sekaligus
  const [period, setPeriod] = useState("7d");
  const [customDate, setCustomDate] = useState("");
  const [mobileRangeOpen, setMobileRangeOpen] = useState(false);

  const fetchData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [ordRes, chatRes, expRes] = await Promise.allSettled([
        api.getAllOrders(),
        api.getAdminChatRooms(),
        api.getExpiredBatches(30),
      ]);

      if (ordRes.status === "fulfilled" && Array.isArray(ordRes.value?.data)) {
        setOrders(ordRes.value.data);
      }
      if (chatRes.status === "fulfilled" && Array.isArray(chatRes.value?.data)) {
        setChatRooms(chatRes.value.data);
      }
      if (expRes.status === "fulfilled" && Array.isArray(expRes.value?.data)) {
        setWarningBatchCount(expRes.value.data.length);
      }
    } catch (err) {
      console.error("Gagal memuat ringkasan operasional:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => fetchData(true), 60000);
    return () => clearInterval(interval);
  }, []);

  const periodLabel = formatPeriodLabel(period, customDate);
  const filteredOrders = orders.filter((o) =>
    matchesDashboardPeriod(o.createdAt, period, customDate)
  );
  const periodPaidOrders = filteredOrders.filter(isPaidValidOrder);
  const periodRevenue = periodPaidOrders.reduce(
    (sum, o) => sum + Number(o.total_payment || 0),
    0
  );

  const pendingActionCount = orders.filter((o) =>
    ["pending", "paid", "processing"].includes(o.order_status)
  ).length;
  const activeDeliveryCount = orders.filter((o) =>
    ["ready_to_ship", "shipping"].includes(o.order_status)
  ).length;
  const unreadChats = chatRooms.reduce((sum, r) => sum + (r.unread_count || 0), 0);

  const todayKey = getRelativeDateKey(0);
  const { start: rangeStart, end: rangeEnd } = parseCustomDateRange(period === "date" ? customDate : "");
  const hasCustomRange = period === "date" && Boolean(rangeStart || rangeEnd);
  const showMobileRangeRow = mobileRangeOpen || period === "date";
  const chartSeries = buildChartSeries(orders, period, todayKey, customDate);
  const rawMaxRevenue = Math.max(...chartSeries.map((b) => b.revenue), 0);
  const chartScaleMax = getNiceChartMax(rawMaxRevenue);
  const chartTotalRevenue = chartSeries.reduce((sum, b) => sum + b.revenue, 0);
  const chartTotalOrders = chartSeries.reduce((sum, b) => sum + b.orderCount, 0);
  const chartTitle =
    period === "date" && hasCustomRange
      ? `Tren Penjualan · ${periodLabel}`
      : PERIOD_OPTIONS.find((p) => p.key === period)?.chartTitle ||
        "Tren Penjualan · 7 Hari";

  const handleRangeStartChange = (val) => {
    const next = buildCustomDateRange(val, rangeEnd);
    if (next) {
      setPeriod("date");
      setCustomDate(next);
    } else {
      setPeriod("7d");
      setCustomDate("");
      setMobileRangeOpen(false);
    }
  };

  const handleRangeEndChange = (val) => {
    const next = buildCustomDateRange(rangeStart, val);
    if (next) {
      setPeriod("date");
      setCustomDate(next);
    } else {
      setPeriod("7d");
      setCustomDate("");
      setMobileRangeOpen(false);
    }
  };

  const handleSelectDayBar = (dayKey) => {
    if (!dayKey) return;
    if (period === "date" && customDate === dayKey) {
      setPeriod("7d");
      setCustomDate("");
      return;
    }
    setPeriod("date");
    setCustomDate(dayKey);
  };

  return (
    <div className="animate-fade-in">
      {/* 1 Filter Periode Tunggal */}
      <div className="admin-page-bar">
        <div className="admin-page-bar-left">
          <div className="admin-date-bar" role="group" aria-label="Filter periode ringkasan">
            <div className="admin-date-mobile-top">
              <SelectDropdown
                className="admin-date-select"
                value={period}
                prefixIcon={<Clock size={14} strokeWidth={1.8} />}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "date") {
                    setMobileRangeOpen(true);
                  } else {
                    setPeriod(val);
                    setCustomDate("");
                    setMobileRangeOpen(false);
                  }
                }}
                aria-label="Pilih periode ringkasan"
              >
                {PERIOD_OPTIONS.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
                <option value="date">Pilih tanggal</option>
              </SelectDropdown>

              <button
                type="button"
                className={`admin-date-mobile-toggle ${hasCustomRange || showMobileRangeRow ? "is-active" : ""}`}
                onClick={() => setMobileRangeOpen((prev) => !prev)}
                aria-expanded={showMobileRangeRow}
              >
                <Calendar size={14} strokeWidth={1.7} />
                <span className="admin-date-mobile-toggle-text">
                  {hasCustomRange ? periodLabel : "Pilih tanggal"}
                </span>
              </button>
            </div>

            <div className={`admin-date-picker-wrap admin-date-range-wrap ${hasCustomRange ? "is-active" : ""} ${showMobileRangeRow ? "is-mobile-open" : ""}`}>
              <input
                type="date"
                className="admin-date-input"
                value={rangeStart}
                max={rangeEnd || undefined}
                onChange={(e) => handleRangeStartChange(e.target.value)}
                aria-label="Tanggal mulai"
                title="Tanggal mulai"
              />
              <span className="admin-date-sep" aria-hidden="true">–</span>
              <input
                type="date"
                className="admin-date-input"
                value={rangeEnd}
                min={rangeStart || undefined}
                onChange={(e) => handleRangeEndChange(e.target.value)}
                aria-label="Tanggal selesai"
                title="Tanggal selesai (kosongkan untuk 1 hari)"
              />
              {hasCustomRange && (
                <button
                  type="button"
                  className="admin-date-clear"
                  onClick={() => {
                    setPeriod("7d");
                    setCustomDate("");
                    setMobileRangeOpen(false);
                  }}
                  title="Hapus filter tanggal"
                  aria-label="Hapus filter tanggal"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4 Focused KPI Cards */}
      <div className="admin-kpi-grid">
        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate("orders")}
        >
          <div className="admin-kpi-label">
            <span>Omzet Lunas</span>
            <Banknote size={15} strokeWidth={1.6} />
          </div>
          <div className="admin-kpi-value is-accent">
            Rp {periodRevenue.toLocaleString("id-ID")}
          </div>
          <div className="admin-kpi-meta">
            {periodPaidOrders.length} transaksi lunas · {periodLabel}
          </div>
        </button>

        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate("orders")}
        >
          <div className="admin-kpi-label">
            <span>Perlu Diproses</span>
            <Clock size={15} strokeWidth={1.6} />
          </div>
          <div className={`admin-kpi-value ${pendingActionCount > 0 ? "is-warning" : ""}`}>
            {pendingActionCount}
          </div>
          <div className="admin-kpi-meta">
            {activeDeliveryCount > 0
              ? `${activeDeliveryCount} sedang diantar`
              : "Menunggu ACC / kemas"}
          </div>
        </button>

        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate("batches")}
        >
          <div className="admin-kpi-label">
            <span>Stok Kedaluwarsa</span>
            <ShieldAlert size={15} strokeWidth={1.6} />
          </div>
          <div
            className="admin-kpi-value"
            style={warningBatchCount > 0 ? { color: "#b91c1c" } : undefined}
          >
            {warningBatchCount}
          </div>
          <div className="admin-kpi-meta">
            {warningBatchCount > 0 ? "Kedaluwarsa dalam 30 hari" : "Semua stok aman"}
          </div>
        </button>

        <button
          type="button"
          className="admin-kpi-card is-clickable"
          onClick={() => onNavigate("chats")}
        >
          <div className="admin-kpi-label">
            <span>Konsultasi</span>
            <MessageSquare size={15} strokeWidth={1.6} />
          </div>
          <div className={`admin-kpi-value ${unreadChats > 0 ? "is-warning" : ""}`}>
            {unreadChats}
          </div>
          <div className="admin-kpi-meta">
            {unreadChats > 0 ? "Belum dibalas" : "Semua terbalas"}
          </div>
        </button>
      </div>

      {/* Sales Trend Chart (Sinkron langsung dengan filter periode di atas) */}
      <section className="admin-chart-card" aria-label={chartTitle}>
        <div className="admin-chart-header">
          <div>
            <h2 className="admin-chart-title">{chartTitle}</h2>
            {(period === "7d" || period === "today" || period === "date") && (
              <p className="admin-chart-sub">Ketuk batang untuk lihat rincian tanggal</p>
            )}
          </div>
          <div className="admin-chart-summary">
            <div className="admin-chart-summary-label">Total grafik</div>
            <div className="admin-chart-summary-value">
              Rp {chartTotalRevenue.toLocaleString("id-ID")}
            </div>
            <div className="admin-chart-summary-meta">
              {chartTotalOrders} pesanan lunas
            </div>
          </div>
        </div>

        <div className="admin-chart-frame">
          {/* Y-Axis Scale */}
          <div className="admin-chart-yaxis" aria-hidden="true">
            <span>{formatCompactRupiah(chartScaleMax)}</span>
            <span>{formatCompactRupiah(chartScaleMax / 2)}</span>
            <span>0</span>
          </div>

          <div className="admin-chart-plot-wrap">
            {/* Subtle Horizontal Reference Gridlines */}
            <div className="admin-chart-gridlines" aria-hidden="true">
              <div className="admin-chart-gridline" />
              <div className="admin-chart-gridline" />
              <div className="admin-chart-gridline is-base" />
            </div>

            <div
              className={`admin-chart-bars ${chartSeries.length > 8 ? "is-dense" : ""}`}
              style={{
                gridTemplateColumns: `repeat(${chartSeries.length}, minmax(0, 1fr))`,
              }}
            >
              {chartSeries.map((bar) => {
                const hasRev = bar.revenue > 0;
                const pct = hasRev ? Math.max(8, Math.round((bar.revenue / chartScaleMax) * 100)) : 0;
                const isSelected =
                  Boolean(bar.dayKey) &&
                  ((period === "date" && customDate === bar.dayKey) ||
                    (period === "today" && bar.dayKey === todayKey));

                return (
                  <button
                    key={bar.key}
                    type="button"
                    className={`admin-chart-col ${bar.isCurrent ? "is-today" : ""} ${isSelected ? "is-selected" : ""} ${hasRev ? "has-value" : "is-zero"}`}
                    onClick={() => handleSelectDayBar(bar.dayKey)}
                    style={{ cursor: bar.dayKey ? "pointer" : "default" }}
                    aria-label={`${bar.tooltipLabel}: Rp ${bar.revenue.toLocaleString("id-ID")}, ${bar.orderCount} pesanan`}
                  >
                    <span className="admin-chart-tooltip" role="tooltip">
                      <strong>{bar.tooltipLabel}</strong>
                      <span>
                        Rp {bar.revenue.toLocaleString("id-ID")} · {bar.orderCount} pesanan
                      </span>
                    </span>

                    <div className="admin-chart-stage">
                      <div className="admin-chart-stack" style={{ height: hasRev ? `${pct}%` : "auto" }}>
                        {hasRev && (
                          <span className="admin-chart-amount">
                            {formatCompactRupiah(bar.revenue)}
                          </span>
                        )}
                        <div className={`admin-chart-bar ${hasRev ? "" : "is-empty"}`} />
                      </div>
                    </div>

                    <div className="admin-chart-xmeta">
                      <span className="admin-chart-day">{bar.label}</span>
                      <span className={`admin-chart-orders ${bar.orderCount > 0 ? "has-orders" : ""}`}>
                        {bar.orderCount}
                        <span className="admin-chart-orders-unit"> pesanan</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
