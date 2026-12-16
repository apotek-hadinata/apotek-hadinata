import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import {
  MessageSquare,
  Send,
  Pill,
  X,
  Search,
  ArrowLeft,
} from "lucide-react";

const getInitials = (name = "") =>
  String(name || "P")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "P";

const formatRoomListTime = (isoStr) => {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay
    ? d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
};

const ADMIN_QUICK_REPLIES = [
  {
    label: "Aturan minum",
    text: "Diminum sesudah makan sesuai aturan pada kemasan. Jika ada keluhan khusus, kabari kami ya.",
  },
  {
    label: "Stok tersedia",
    text: "Halo, stok obat tersebut tersedia dan siap dikirim hari ini. Silakan langsung checkout ya.",
  },
  {
    label: "Pesanan diproses",
    text: "Pesanan Anda sedang kami siapkan di apotek dan akan segera diserahkan ke kurir pada shift terdekat.",
  },
  {
    label: "Saran ke dokter",
    text: "Untuk keluhan yang berlangsung lebih dari 3 hari atau disertai demam tinggi, sebaiknya periksa langsung ke dokter ya.",
  },
];

const PRODUCT_DRAFT_STORAGE_KEY = "apotek_chat_draft_product";

const parseProductMessage = (raw = "") => {
  const text = String(raw || "");
  const match = text.match(/^\[Tanya Produk:\s*([^\]]+)\]\s*\n?([\s\S]*)$/);
  if (!match) return { productLabel: null, body: text };
  return { productLabel: match[1].trim(), body: match[2].trim() };
};

const formatChatDayLabel = (isoStr) => {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const startOf = (dt) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diffDays === 0) return "Hari ini";
  if (diffDays === 1) return "Kemarin";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
};

const formatChatTime = (isoStr) => {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
};

// =========================================================
// 1. HALAMAN KONSULTASI LIVE CHAT PELANGGAN (USER)
// =========================================================
export const UserChatPage = ({ initialProduct = null, onClearInitialProduct }) => {
  const { user } = useAuth();
  const { showToast } = useDialog();
  const [messages, setMessages] = useState([]);
  const [welcomeBanner, setWelcomeBanner] = useState("");
  const [isServiceHours, setIsServiceHours] = useState(true);
  const [inputText, setInputText] = useState("");
  const [attachedProduct, setAttachedProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const messagesRef = useRef(null);
  const inputRef = useRef(null);

  // Terima produk yang diklik dari katalog / modal detail (termasuk setelah login)
  useEffect(() => {
    let incoming = initialProduct;
    if (!incoming) {
      try {
        const saved = sessionStorage.getItem(PRODUCT_DRAFT_STORAGE_KEY);
        if (saved) incoming = JSON.parse(saved);
      } catch {
        // ignore invalid storage
      }
    }
    if (incoming?.name) {
      setAttachedProduct(incoming);
      setInputText((prev) =>
        prev.trim()
          ? prev
          : `Halo Admin, saya ingin menanyakan dosis dan aturan pakai untuk ${incoming.name}.`
      );
      try {
        sessionStorage.removeItem(PRODUCT_DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
      setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 100);
    }
  }, [initialProduct]);

  // Auto-expand textarea agar teks panjang tidak terpotong di mobile
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
  }, [inputText]);

  const quickPrompts = [
    {
      label: "Dosis obat demam & flu",
      text: "Halo Admin, saya ingin tanya dosis obat demam & flu yang sesuai.",
    },
    {
      label: "Aturan minum obat",
      text: "Bagaimana aturan minum obat yang tepat, sebelum atau sesudah makan?",
    },
    {
      label: "Cek status pesanan",
      text: "Mohon bantu cek status pesanan saya hari ini.",
    },
    {
      label: "Ketersediaan vitamin",
      text: "Apakah stok vitamin daya tahan tubuh saat ini tersedia?",
    },
  ];

  const fetchHistory = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await api.getChatHistory();
      if (res?.data && Array.isArray(res.data)) {
        setMessages(res.data);
      }
      if (res?.welcome_message) {
        setWelcomeBanner(res.welcome_message);
      }
      if (typeof res?.is_service_hours === "boolean") {
        setIsServiceHours(res.is_service_hours);
      }
    } catch (err) {
      if (!silent) console.error("Gagal memuat riwayat chat:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory(false);
    const interval = setInterval(() => {
      fetchHistory(true);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (messages.length > 0 && messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSend = async (e, customText) => {
    if (e) e.preventDefault();
    const rawBody = (customText ?? inputText).trim();
    if ((!rawBody && !attachedProduct) || sending) return;

    const productPrefix = attachedProduct
      ? `[Tanya Produk: ${attachedProduct.name} • Rp ${Number(attachedProduct.price || 0).toLocaleString("id-ID")}]\n`
      : "";
    const finalMessage = `${productPrefix}${rawBody || `Halo Admin, saya ingin menanyakan tentang ${attachedProduct.name}.`}`;

    try {
      setSending(true);
      if (!customText) setInputText("");
      await api.sendMessage({ message: finalMessage });
      if (attachedProduct) {
        setAttachedProduct(null);
        onClearInitialProduct?.();
      }
      await fetchHistory(true);
    } catch (err) {
      showToast(err.message || "Gagal mengirim pesan konsultasi", "error");
    } finally {
      setSending(false);
    }
  };

  const handlePickPrompt = (promptText) => {
    setInputText(promptText);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="uc-page">
      <section className="uc-chat-panel" aria-label="Ruang konsultasi obat">
        {/* Clean Header */}
        <header className="uc-chat-header">
          <div className="uc-agent-identity">
            <div className="uc-agent-avatar" style={{ background: "#ffffff", padding: "5px" }}>
              <img
                src="/logo-apotek.png"
                alt="Apotek Hadinata"
                className="uc-agent-avatar-img"
                style={{ objectFit: "contain" }}
              />
            </div>
            <div className="uc-agent-meta">
              <h1 className="uc-agent-name">Apoteker Hadinata</h1>
              <div className="uc-agent-status">
                <span
                  className={`uc-status-dot ${isServiceHours ? "is-online" : "is-away"}`}
                  aria-hidden="true"
                />
                <span>
                  {isServiceHours
                    ? "Aktif · 07.00–21.00 WIB"
                    : "Sedang offline · Buka kembali pukul 07.00 WIB"}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Conversation Canvas */}
        <div className="uc-messages" ref={messagesRef}>
          {welcomeBanner && (
            <div className="uc-notice-bar">
              <span>{welcomeBanner}</span>
            </div>
          )}

          {loading ? (
            <div className="uc-empty-state">
              <div className="spinner-sm" />
              <span>Memuat percakapan...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="uc-empty-state">
              <div className="uc-empty-icon">
                <MessageSquare size={20} strokeWidth={1.6} />
              </div>
              <h2 className="uc-empty-title">Ada yang bisa dibantu?</h2>
              <p className="uc-empty-desc">
                {attachedProduct
                  ? "Tulis pertanyaan Anda atau pilih topik cepat pada produk di bawah."
                  : "Tanya dosis, aturan pakai, atau status pesanan."}
              </p>

              {!attachedProduct && (
                <div className="uc-quick-grid">
                  {quickPrompts.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="uc-quick-chip"
                      onClick={() => handlePickPrompt(item.text)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isMine = msg.sender_id === user?.id || msg.User?.role === "user";
              const prev = idx > 0 ? messages[idx - 1] : null;
              const next = idx < messages.length - 1 ? messages[idx + 1] : null;

              const dayLabel = formatChatDayLabel(msg.createdAt);
              const prevDayLabel = prev ? formatChatDayLabel(prev.createdAt) : "";
              const showDayDivider = Boolean(dayLabel && dayLabel !== prevDayLabel);

              const prevIsMine = prev ? prev.sender_id === user?.id || prev.User?.role === "user" : null;
              const nextIsMine = next ? next.sender_id === user?.id || next.User?.role === "user" : null;

              const prevGapMs =
                prev && msg.createdAt && prev.createdAt
                  ? Math.abs(new Date(msg.createdAt) - new Date(prev.createdAt))
                  : Infinity;
              const nextGapMs =
                next && msg.createdAt && next.createdAt
                  ? Math.abs(new Date(next.createdAt) - new Date(msg.createdAt))
                  : Infinity;

              const isGroupStart = showDayDivider || prevIsMine !== isMine || prevGapMs > 5 * 60 * 1000;
              const isGroupEnd =
                !next ||
                formatChatDayLabel(next.createdAt) !== dayLabel ||
                nextIsMine !== isMine ||
                nextGapMs > 5 * 60 * 1000;

              const senderName = isMine ? "Anda" : msg.User?.name || "Admin Apotek";
              const timeStr = formatChatTime(msg.createdAt);

              return (
                <React.Fragment key={msg.id}>
                  {showDayDivider && (
                    <div className="uc-day-divider">
                      <span>{dayLabel}</span>
                    </div>
                  )}

                  <div
                    className={`uc-msg-row ${isMine ? "is-mine" : "is-theirs"} ${
                      isGroupStart ? "is-group-start" : "is-grouped"
                    }`}
                  >
                    {!isMine && (
                      <div className="uc-msg-avatar-col">
                        {isGroupEnd ? (
                          <div className="uc-msg-avatar" aria-hidden="true">
                            AH
                          </div>
                        ) : null}
                      </div>
                    )}

                    <div className="uc-msg-stack">
                      {isGroupStart && !isMine && (
                        <div className="uc-msg-sender">{senderName}</div>
                      )}
                      {(() => {
                        const parsed = parseProductMessage(msg.message);
                        return (
                          <div
                            className={`uc-bubble ${isMine ? "is-mine" : "is-theirs"} ${
                              isGroupStart ? "is-start" : ""
                            } ${isGroupEnd ? "is-end" : ""} ${
                              parsed.productLabel ? "has-product" : ""
                            }`}
                          >
                            {parsed.productLabel && (
                              <div className={`chat-product-ref ${isMine ? "is-on-teal" : ""}`}>
                                <Pill size={13} strokeWidth={1.8} />
                                <span>{parsed.productLabel}</span>
                              </div>
                            )}
                            <div className="uc-bubble-body-row">
                              <span className="uc-bubble-text">{parsed.body}</span>
                              <span className="uc-bubble-time">{timeStr}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Attached Product Card (when user clicks "Tanya Obat Ini" from catalog/detail) */}
        {attachedProduct && (
          <div className="uc-attached-product">
            <div className="uc-attached-thumb">
              {attachedProduct.image ? (
                <img src={attachedProduct.image} alt={attachedProduct.name} />
              ) : (
                <Pill size={18} strokeWidth={1.6} />
              )}
            </div>
            <div className="uc-attached-info">
              <div className="uc-attached-eyebrow">Menanyakan produk</div>
              <div className="uc-attached-name">{attachedProduct.name}</div>
              <div className="uc-attached-meta">
                Rp {Number(attachedProduct.price || 0).toLocaleString("id-ID")}
                {attachedProduct.stock > 0
                  ? ` · Stok ${attachedProduct.stock}`
                  : " · Stok habis"}
              </div>
              <div className="uc-attached-chips">
                {[
                  `Bagaimana dosis & aturan pakai ${attachedProduct.name}?`,
                  `Apakah ${attachedProduct.name} aman diminum bersamaan dengan obat lain?`,
                  `Apakah stok ${attachedProduct.name} tersedia untuk dikirim hari ini?`,
                ].map((qText, i) => (
                  <button
                    key={i}
                    type="button"
                    className="uc-product-chip"
                    onClick={() => {
                      setInputText(qText);
                      inputRef.current?.focus();
                    }}
                  >
                    {i === 0 ? "Tanya dosis" : i === 1 ? "Aturan pakai" : "Cek stok"}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="uc-attached-close"
              onClick={() => {
                setAttachedProduct(null);
                onClearInitialProduct?.();
              }}
              title="Hapus lampiran produk"
              aria-label="Hapus lampiran produk"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Composer Bar */}
        <form className="uc-composer" onSubmit={handleSend}>
          <textarea
            ref={inputRef}
            rows={1}
            className="uc-composer-input"
            placeholder={
              attachedProduct
                ? `Tulis pertanyaan tentang ${attachedProduct.name}...`
                : "Tulis pesan..."
            }
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
            aria-label="Tulis pesan konsultasi"
          />
          <button
            type="submit"
            className="uc-send-btn"
            disabled={sending || (!inputText.trim() && !attachedProduct)}
          >
            <Send size={15} strokeWidth={1.7} />
            <span>{sending ? "Mengirim..." : "Kirim"}</span>
          </button>
        </form>
      </section>
    </div>
  );
};

// =========================================================
// 2. CHAT CONSOLE ADMIN APOTEK (ADMIN)
// =========================================================
export const AdminChatConsole = () => {
  const { user } = useAuth();
  const { confirm, showToast } = useDialog();
  const [rooms, setRooms] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [replyText, setReplyText] = useState("");
  const [roomSearch, setRoomSearch] = useState("");
  const [roomFilter, setRoomFilter] = useState("all"); // 'needs_reply' | 'all'
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const threadRef = useRef(null);
  const replyInputRef = useRef(null);
  const prevMsgCountRef = useRef(0);
  const prevRoomIdRef = useRef(null);
  const hasAutoSelectedRef = useRef(false);

  const isRoomNeedsReply = (r) => Boolean(r?.needs_reply) || (r?.unread_count || 0) > 0;

  const loadRooms = async (silent = false) => {
    try {
      if (!silent) setLoadingRooms(true);
      const res = await api.getAdminChatRooms();
      if (res?.data && Array.isArray(res.data)) {
        setRooms(res.data);
        if (!hasAutoSelectedRef.current && !silent) {
          hasAutoSelectedRef.current = true;
          const firstActive =
            res.data.find((r) => isRoomNeedsReply(r)) ||
            res.data.find((r) => (r.total_messages || 0) > 0);
          if (firstActive) {
            setSelectedRoomId(firstActive.id);
          }
        }
      }
    } catch (err) {
      if (!silent) console.error("Gagal memuat daftar room chat:", err);
    } finally {
      if (!silent) setLoadingRooms(false);
    }
  };

  const loadRoomMessages = async (roomId, silent = false) => {
    if (!roomId) return;
    try {
      if (!silent) setLoadingMessages(true);
      const res = await api.getAdminChatHistory(roomId);
      if (res?.data && Array.isArray(res.data)) {
        setMessages(res.data);
      }
      if (!silent) {
        loadRooms(true);
        window.dispatchEvent(new Event("apotek:admin-counts-refresh"));
      }
    } catch (err) {
      if (!silent) console.error("Gagal memuat pesan room:", err);
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  };

  useEffect(() => {
    loadRooms(false);
  }, []);

  useEffect(() => {
    if (selectedRoomId) {
      loadRoomMessages(selectedRoomId, false);
    } else {
      setMessages([]);
    }
  }, [selectedRoomId]);

  useEffect(() => {
    const interval = setInterval(() => {
      loadRooms(true);
      if (selectedRoomId) {
        loadRoomMessages(selectedRoomId, true);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [selectedRoomId]);

  useEffect(() => {
    const roomChanged = prevRoomIdRef.current !== selectedRoomId;
    const hasNewMessages = messages.length > prevMsgCountRef.current;
    if ((roomChanged || hasNewMessages || mobileShowThread) && threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
    prevRoomIdRef.current = selectedRoomId || null;
    prevMsgCountRef.current = messages.length;
  }, [messages.length, selectedRoomId, mobileShowThread]);

  // Auto-expand textarea balasan admin agar teks balasan cepat tidak terpotong di mobile
  useEffect(() => {
    const el = replyInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 104)}px`;
  }, [replyText]);

  const roomCounts = {
    needs_reply: rooms.filter(isRoomNeedsReply).length,
    all: rooms.length,
  };

  const filteredRooms = rooms
    .filter((r) => {
      if (roomFilter === "needs_reply" && !isRoomNeedsReply(r)) return false;
      if (!roomSearch.trim()) return true;
      const q = roomSearch.toLowerCase();
      const name = (r.User?.name || "").toLowerCase();
      const last = (r.last_message || "").toLowerCase();
      const phone = (r.User?.phone || "").toLowerCase();
      return name.includes(q) || last.includes(q) || phone.includes(q);
    })
    .sort((a, b) => {
      const aNeed = isRoomNeedsReply(a) ? 1 : 0;
      const bNeed = isRoomNeedsReply(b) ? 1 : 0;
      if (bNeed !== aNeed) return bNeed - aNeed;
      const aHasMsg = (a.total_messages || 0) > 0 ? 1 : 0;
      const bHasMsg = (b.total_messages || 0) > 0 ? 1 : 0;
      if (bHasMsg !== aHasMsg) return bHasMsg - aHasMsg;
      const aTime = new Date(a.last_message_at || a.updatedAt || 0).getTime();
      const bTime = new Date(b.last_message_at || b.updatedAt || 0).getTime();
      return bTime - aTime;
    });

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) || null;
  const visibleSelectedRoom =
    selectedRoom && filteredRooms.some((r) => r.id === selectedRoom.id) ? selectedRoom : null;

  const handleChangeFilter = (nextFilter) => {
    setRoomFilter(nextFilter);
    if (nextFilter === "needs_reply") {
      const nextList = rooms.filter(isRoomNeedsReply);
      if (!nextList.some((r) => r.id === selectedRoomId)) {
        setSelectedRoomId(nextList[0]?.id || null);
      }
    }
  };

  const handleSendReply = async (e) => {
    if (e) e.preventDefault();
    const text = replyText.trim();
    if (!text || !visibleSelectedRoom || sending) return;

    try {
      setSending(true);
      setReplyText("");
      await api.sendMessage({
        room_id: visibleSelectedRoom.id,
        chat_room_id: visibleSelectedRoom.id,
        message: text,
      });
      await loadRoomMessages(visibleSelectedRoom.id, true);
      await loadRooms(true);
      window.dispatchEvent(new Event("apotek:admin-counts-refresh"));
    } catch (err) {
      showToast(err.message || "Gagal mengirim balasan ke pelanggan", "error");
    } finally {
      setSending(false);
    }
  };

  const handleReplyKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  };

  const handlePickQuickReply = (text) => {
    setReplyText(text);
    replyInputRef.current?.focus();
  };

  const handleEndSession = async () => {
    if (!visibleSelectedRoom) return;
    const ok = await confirm({
      title: "Akhiri Sesi Konsultasi?",
      message: `Akhiri sesi konsultasi dengan ${visibleSelectedRoom.User?.name || `Pelanggan ${visibleSelectedRoom.user_id}`} dan bersihkan seluruh riwayat pesan ini?`,
      confirmText: "Ya, Akhiri Sesi",
      variant: "danger",
    });
    if (!ok) return;
    try {
      setSending(true);
      await api.endChatSession(visibleSelectedRoom.id);
      setMessages([]);
      await loadRooms(true);
      window.dispatchEvent(new Event("apotek:admin-counts-refresh"));
      showToast("Sesi konsultasi telah diakhiri.", "success");
    } catch (err) {
      showToast(err.message || "Gagal mengakhiri sesi konsultasi", "error");
    } finally {
      setSending(false);
    }
  };

  const selectedNeedsReply = visibleSelectedRoom ? isRoomNeedsReply(visibleSelectedRoom) : false;
  const selectedContact =
    visibleSelectedRoom?.User?.phone ||
    visibleSelectedRoom?.User?.email ||
    "Pelanggan terdaftar";

  return (
    <div className={`admin-chat-shell animate-fade-in ${mobileShowThread && visibleSelectedRoom ? "is-mobile-thread" : ""}`}>
        {/* LEFT PANEL: ROOMS LIST */}
        <aside className="admin-chat-sidebar" aria-label="Daftar percakapan pelanggan">
          <div className="admin-chat-sidebar-head">
            <div className="admin-chat-search-wrap">
              <Search size={14} strokeWidth={1.7} className="admin-chat-search-icon" aria-hidden="true" />
              <input
                type="text"
                className="admin-chat-search-input"
                placeholder="Cari nama, HP, atau pesan"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                aria-label="Cari percakapan pelanggan"
              />
              {roomSearch && (
                <button
                  type="button"
                  className="admin-chat-search-clear"
                  onClick={() => setRoomSearch("")}
                  aria-label="Bersihkan pencarian"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="admin-chat-filter-bar" role="tablist" aria-label="Filter percakapan">
            {[
              { key: "needs_reply", label: "Perlu Dibalas", count: roomCounts.needs_reply },
              { key: "all", label: "Semua", count: roomCounts.all },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={roomFilter === tab.key}
                className={`admin-chat-filter-tab ${roomFilter === tab.key ? "is-active" : ""}`}
                onClick={() => handleChangeFilter(tab.key)}
              >
                <span>{tab.label}</span>
                <span className="admin-chat-filter-count">{tab.count}</span>
              </button>
            ))}
          </div>

          <div className="admin-chat-room-list">
            {loadingRooms ? (
              <div className="admin-chat-empty">Memuat daftar pelanggan...</div>
            ) : filteredRooms.length === 0 ? (
              <div className="admin-chat-empty">
                <MessageSquare size={24} strokeWidth={1.5} style={{ margin: "0 auto 8px", opacity: 0.4 }} />
                <div className="admin-chat-empty-title">
                  {roomFilter === "needs_reply"
                    ? "Semua pesan sudah dibalas"
                    : roomSearch.trim()
                    ? "Percakapan tidak ditemukan"
                    : "Belum ada konsultasi masuk"}
                </div>
                <div className="admin-chat-empty-sub">
                  {roomFilter === "needs_reply"
                    ? "Pesan baru dari pelanggan akan otomatis muncul di sini."
                    : "Percakapan dari pelanggan akan tampil di daftar ini."}
                </div>
              </div>
            ) : (
              filteredRooms.map((room) => {
                const isSelected = visibleSelectedRoom?.id === room.id;
                const needsReply = isRoomNeedsReply(room);
                const parsedPreview = parseProductMessage(room.last_message || "");
                const previewBody = parsedPreview.body || (room.total_messages > 0 ? room.last_message : "Belum ada pesan");
                const customerName = room.User?.name || `Pelanggan ${room.user_id}`;

                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => {
                      setSelectedRoomId(room.id);
                      setMobileShowThread(true);
                    }}
                    className={`admin-chat-room-item ${isSelected ? "is-active" : ""}`}
                  >
                    <div className="admin-chat-room-avatar" aria-hidden="true">
                      {getInitials(customerName)}
                    </div>
                    <div className="admin-chat-room-body">
                      <div className="admin-chat-room-top">
                        <span className="admin-chat-room-name">{customerName}</span>
                        <span className="admin-chat-room-time">
                          {formatRoomListTime(room.last_message_at)}
                        </span>
                      </div>

                      <div className="admin-chat-room-bottom">
                        <span className="admin-chat-room-preview">{previewBody}</span>
                        {room.unread_count > 0 ? (
                          <span className="admin-chat-unread-badge">{room.unread_count}</span>
                        ) : needsReply ? (
                          <span className="admin-chat-reply-tag">Perlu balas</span>
                        ) : null}
                      </div>

                      {parsedPreview.productLabel && (
                        <div className="admin-chat-topic-chip">
                          <Pill size={11} strokeWidth={1.7} />
                          <span>Tanya Produk</span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANEL: ACTIVE CONVERSATION */}
        <section className="admin-chat-main" aria-label="Ruang percakapan aktif">
          {!visibleSelectedRoom ? (
            <div className="admin-chat-empty is-center">
              <div className="admin-chat-empty-circle">
                <MessageSquare size={22} strokeWidth={1.5} />
              </div>
              <div className="admin-chat-empty-title">
                {roomFilter === "needs_reply" && filteredRooms.length === 0
                  ? "Tidak ada antrean yang menunggu balasan"
                  : "Pilih percakapan pelanggan"}
              </div>
              <div className="admin-chat-empty-sub">
                {roomFilter === "needs_reply" && filteredRooms.length === 0
                  ? "Buka tab Semua untuk melihat daftar ruang konsultasi pelanggan."
                  : "Klik salah satu pelanggan di panel kiri untuk membaca dan membalas konsultasi."}
              </div>
            </div>
          ) : (
            <>
              {/* Pinned Customer Header + End Session Action */}
              <div className="admin-chat-header">
                <div className="admin-chat-header-info">
                  <button
                    type="button"
                    className="admin-chat-back-btn"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Kembali ke daftar percakapan"
                    title="Kembali ke daftar percakapan"
                  >
                    <ArrowLeft size={16} strokeWidth={1.8} />
                  </button>
                  <div className="admin-chat-avatar" aria-hidden="true">
                    {getInitials(visibleSelectedRoom.User?.name || "P")}
                  </div>
                  <div className="admin-chat-header-meta">
                    <div className="admin-chat-header-name-row">
                      <span className="admin-chat-header-name">
                        {visibleSelectedRoom.User?.name || `Pelanggan ${visibleSelectedRoom.user_id}`}
                      </span>
                      <span
                        className={`admin-chat-status-pill ${
                          selectedNeedsReply
                            ? "is-pending"
                            : messages.length > 0
                            ? "is-replied"
                            : "is-idle"
                        }`}
                      >
                        {selectedNeedsReply
                          ? "Perlu dibalas"
                          : messages.length > 0
                          ? "Terbalas"
                          : "Belum ada pesan"}
                      </span>
                    </div>
                    <div className="admin-chat-header-sub">{selectedContact}</div>
                  </div>
                </div>

                {messages.length > 0 && (
                  <button
                    type="button"
                    className="admin-chat-end-btn"
                    disabled={sending}
                    onClick={handleEndSession}
                    title="Akhiri sesi konsultasi"
                  >
                    Akhiri Sesi
                  </button>
                )}
              </div>

              {/* Scrollable Messages Thread */}
              <div ref={threadRef} className="admin-chat-thread">
                {loadingMessages ? (
                  <div className="admin-chat-empty is-center">
                    Memuat riwayat percakapan...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="admin-chat-empty is-center">
                    <div className="admin-chat-empty-title">Belum ada pesan di ruang ini</div>
                    <div className="admin-chat-empty-sub">
                      Tulis pesan atau pilih balasan cepat di bawah.
                    </div>
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isAdminSender = msg.User?.role === "admin" || msg.sender_id === user?.id;
                    const dayLabel = formatChatDayLabel(msg.createdAt);
                    const prevDayLabel = idx > 0 ? formatChatDayLabel(messages[idx - 1].createdAt) : "";
                    const showDay = dayLabel && dayLabel !== prevDayLabel;
                    const timeStr = formatChatTime(msg.createdAt);

                    return (
                      <React.Fragment key={msg.id}>
                        {showDay && (
                          <div className="uc-day-divider">
                            <span>{dayLabel}</span>
                          </div>
                        )}
                        <div className={`admin-chat-msg ${isAdminSender ? "is-admin" : "is-customer"}`}>
                          <span className="admin-chat-msg-meta">
                            {isAdminSender ? "Admin Apotek" : msg.User?.name || "Pelanggan"} • {timeStr}
                          </span>
                          <div className={`admin-chat-bubble ${isAdminSender ? "is-admin" : "is-customer"}`}>
                            {(() => {
                              const parsed = parseProductMessage(msg.message);
                              return (
                                <>
                                  {parsed.productLabel && (
                                    <div className={`chat-product-ref ${isAdminSender ? "is-on-teal" : ""}`}>
                                      <Pill size={13} strokeWidth={1.6} />
                                      <span>{parsed.productLabel}</span>
                                    </div>
                                  )}
                                  <span>{parsed.body}</span>
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
              </div>

              {/* Quick Replies + Multi-line Admin Composer */}
              <div className="admin-chat-composer-wrap">
                <div className="admin-chat-quick-bar" aria-label="Balasan cepat admin">
                  {ADMIN_QUICK_REPLIES.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      className="admin-chat-quick-chip"
                      onClick={() => handlePickQuickReply(item.text)}
                      disabled={sending}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <form className="admin-chat-composer" onSubmit={handleSendReply}>
                  <textarea
                    ref={replyInputRef}
                    rows={1}
                    className="admin-chat-textarea"
                    placeholder={`Balas ${visibleSelectedRoom.User?.name || "pelanggan"}...`}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={handleReplyKeyDown}
                    disabled={sending}
                    aria-label="Tulis balasan konsultasi"
                  />
                  <button
                    type="submit"
                    className="admin-chat-send-btn"
                    disabled={sending || !replyText.trim()}
                  >
                    <Send size={15} strokeWidth={1.7} />
                    <span>{sending ? "Mengirim..." : "Balas"}</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </section>
      </div>
  );
};
