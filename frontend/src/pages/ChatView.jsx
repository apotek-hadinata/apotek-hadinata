import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useDialog } from "../context/DialogContext";
import { api } from "../services/api";
import {
  MessageSquare,
  Send,
  ArrowLeft,
  User,
  ShieldCheck,
  RefreshCw,
  Clock,
  ArrowUpRight,
  Pill,
  X,
} from "lucide-react";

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
export const UserChatPage = ({ onBackToCatalog, initialProduct = null, onClearInitialProduct }) => {
  const { user } = useAuth();
  const { showToast } = useDialog();
  const [messages, setMessages] = useState([]);
  const [welcomeBanner, setWelcomeBanner] = useState("");
  const [isServiceHours, setIsServiceHours] = useState(true);
  const [inputText, setInputText] = useState("");
  const [attachedProduct, setAttachedProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);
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
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [initialProduct]);

  const quickPrompts = [
    {
      label: "Tanya dosis obat demam atau flu",
      text: "Halo Admin Apotek, saya ingin menanyakan dosis obat demam & flu non-resep yang sesuai.",
    },
    {
      label: "Aturan minum sebelum atau sesudah makan",
      text: "Bagaimana aturan minum obat yang tepat, sebelum atau sesudah makan?",
    },
    {
      label: "Cek status pesanan hari ini",
      text: "Mohon bantu cek status pesanan online saya hari ini.",
    },
    {
      label: "Cek ketersediaan vitamin & suplemen",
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

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await fetchHistory(true);
    setRefreshing(false);
  };

  useEffect(() => {
    fetchHistory(false);
    const interval = setInterval(() => {
      fetchHistory(true);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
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
      {/* Page Header */}
      <div className="uc-topbar">
        <div className="uc-topbar-main">
          <button type="button" className="uc-back-link" onClick={onBackToCatalog}>
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>Katalog</span>
          </button>
          <h1 className="uc-title">Konsultasi Obat</h1>
          <p className="uc-subtitle">
            Tanya dosis, aturan pakai obat non-resep, atau status pesanan ke Admin Apotek Hadinata
          </p>
        </div>
      </div>

      {/* Two-Column Consultation Workspace */}
      <div className="uc-grid">
        {/* Main Chat Panel */}
        <section className="uc-chat-panel" aria-label="Ruang percakapan konsultasi">
          {/* Calm Light Header */}
          <header className="uc-chat-header">
            <div className="uc-agent-identity">
              <div className="uc-agent-avatar" aria-hidden="true">
                <ShieldCheck size={18} strokeWidth={1.5} />
              </div>
              <div className="uc-agent-meta">
                <div className="uc-agent-name">Admin Apotek Hadinata</div>
                <div className="uc-agent-status">
                  <span
                    className={`uc-status-dot ${isServiceHours ? "is-online" : "is-away"}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isServiceHours
                      ? "Aktif melayani • 07.00–21.00 WIB"
                      : "Di luar jam aktif (07.00–21.00 WIB) • pesan tetap masuk"}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="uc-icon-btn"
              onClick={handleManualRefresh}
              disabled={refreshing}
              title="Segarkan percakapan"
              aria-label="Segarkan percakapan"
            >
              <RefreshCw size={16} strokeWidth={1.5} className={refreshing ? "uc-spin" : ""} />
              <span className="uc-icon-btn-label">Segarkan</span>
            </button>
          </header>

          {/* Conversation Canvas */}
          <div className="uc-messages">
            {welcomeBanner && (
              <div className="uc-notice-bar">
                <span>{welcomeBanner}</span>
              </div>
            )}

            {loading ? (
              <div className="uc-empty-state">
                <div className="spinner-sm" />
                <span>Memuat ruang konsultasi</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="uc-empty-state">
                <div className="uc-empty-icon">
                  <MessageSquare size={18} strokeWidth={1.5} />
                </div>
                <h2 className="uc-empty-title">Belum ada percakapan</h2>
                <p className="uc-empty-desc">
                  Tulis pertanyaan Anda di kolom bawah atau pilih salah satu topik cepat di panel samping.
                </p>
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
                        <div
                          className={`uc-bubble ${isMine ? "is-mine" : "is-theirs"} ${
                            isGroupStart ? "is-start" : ""
                          } ${isGroupEnd ? "is-end" : ""}`}
                        >
                          {(() => {
                            const parsed = parseProductMessage(msg.message);
                            return (
                              <>
                                {parsed.productLabel && (
                                  <div className={`chat-product-ref ${isMine ? "is-on-teal" : ""}`}>
                                    <Pill size={13} strokeWidth={1.6} />
                                    <span>{parsed.productLabel}</span>
                                  </div>
                                )}
                                <span className="uc-bubble-text">{parsed.body}</span>
                              </>
                            );
                          })()}
                          <span className="uc-bubble-time">{timeStr}</span>
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })
            )}
            <div ref={bottomRef} />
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
                    ? ` • Stok ${attachedProduct.stock} unit`
                    : " • Stok habis"}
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
                  ? `Tulis pertanyaan tentang ${attachedProduct.name}`
                  : "Tulis pesan konsultasi"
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
              <Send size={16} strokeWidth={1.5} />
              <span>{sending ? "Mengirim" : "Kirim"}</span>
            </button>
          </form>
        </section>

        {/* Quiet Context Sidebar */}
        <aside className="uc-side-col" aria-label="Informasi layanan dan topik cepat">
          <div className="uc-side-card">
            <div className="uc-side-heading">
              <Clock size={16} strokeWidth={1.5} />
              <span>Jam layanan apotek</span>
            </div>
            <div className="uc-hours-row">
              <span className="uc-hours-time">07.00 – 21.00 WIB</span>
              <span className={`uc-hours-state ${isServiceHours ? "is-online" : "is-away"}`}>
                {isServiceHours ? "Aktif" : "Tutup"}
              </span>
            </div>
            <p className="uc-side-note">
              Layanan ini melayani informasi dosis, aturan pakai, dan ketersediaan obat non-resep (OTC). Sesi otomatis berakhir 1 jam setelah balasan terakhir Admin jika tidak ada pesan lanjutan.
            </p>
            <div className="uc-sipa-meta">SIPA 464/SIPA-120/2026 • Sampit</div>
          </div>

          <div className="uc-side-card">
            <div className="uc-side-heading">
              <MessageSquare size={16} strokeWidth={1.5} />
              <span>Topik cepat</span>
            </div>
            <div className="uc-prompt-list">
              {quickPrompts.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="uc-prompt-item"
                  onClick={() => handlePickPrompt(item.text)}
                >
                  <span>{item.label}</span>
                  <ArrowUpRight size={15} strokeWidth={1.5} className="uc-prompt-arrow" />
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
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
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [replyText, setReplyText] = useState("");
  const [roomSearch, setRoomSearch] = useState("");
  const [roomFilter, setRoomFilter] = useState("active"); // 'active' | 'needs_reply' | 'all'
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const threadRef = useRef(null);
  const prevMsgCountRef = useRef(0);
  const prevRoomIdRef = useRef(null);

  const loadRooms = async (silent = false) => {
    try {
      if (!silent) setLoadingRooms(true);
      const res = await api.getAdminChatRooms();
      if (res?.data && Array.isArray(res.data)) {
        setRooms(res.data);
        if (!selectedRoom && res.data.length > 0 && !silent) {
          setSelectedRoom(res.data[0]);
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
        // Segarkan badge unread setelah dibuka
        loadRooms(true);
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
    if (selectedRoom?.id) {
      loadRoomMessages(selectedRoom.id, false);
    }
  }, [selectedRoom?.id]);

  useEffect(() => {
    const interval = setInterval(() => {
      loadRooms(true);
      if (selectedRoom?.id) {
        loadRoomMessages(selectedRoom.id, true);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [selectedRoom?.id]);

  useEffect(() => {
    const roomChanged = prevRoomIdRef.current !== selectedRoom?.id;
    const hasNewMessages = messages.length > prevMsgCountRef.current;
    if ((roomChanged || hasNewMessages) && threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
    prevRoomIdRef.current = selectedRoom?.id || null;
    prevMsgCountRef.current = messages.length;
  }, [messages.length, selectedRoom?.id]);

  const handleSendReply = async (e) => {
    e.preventDefault();
    const text = replyText.trim();
    if (!text || !selectedRoom || sending) return;

    try {
      setSending(true);
      setReplyText("");
      await api.sendMessage({
        room_id: selectedRoom.id,
        chat_room_id: selectedRoom.id,
        message: text,
      });
      await loadRoomMessages(selectedRoom.id, true);
      await loadRooms(true);
    } catch (err) {
      showToast(err.message || "Gagal mengirim balasan ke pelanggan", "error");
    } finally {
      setSending(false);
    }
  };

  const handleEndSession = async () => {
    if (!selectedRoom) return;
    const ok = await confirm({
      title: "Akhiri Sesi Konsultasi?",
      message: `Akhiri sesi konsultasi dengan ${selectedRoom.User?.name || `Pelanggan #${selectedRoom.user_id}`} dan bersihkan seluruh riwayat pesan ini?`,
      confirmText: "Ya, Akhiri Sesi",
      variant: "danger",
    });
    if (!ok) return;
    try {
      setSending(true);
      await api.endChatSession(selectedRoom.id);
      setMessages([]);
      await loadRooms(true);
      showToast("Sesi konsultasi telah diakhiri.", "success");
    } catch (err) {
      showToast(err.message || "Gagal mengakhiri sesi konsultasi", "error");
    } finally {
      setSending(false);
    }
  };

  const isRoomNeedsReply = (r) => Boolean(r.needs_reply) || (r.unread_count || 0) > 0;
  const isRoomActive = (r) => (r.total_messages || 0) > 0;

  const roomCounts = {
    active: rooms.filter(isRoomActive).length,
    needs_reply: rooms.filter(isRoomNeedsReply).length,
    all: rooms.length,
  };

  const filteredRooms = rooms
    .filter((r) => {
      if (roomFilter === "active" && !isRoomActive(r)) return false;
      if (roomFilter === "needs_reply" && !isRoomNeedsReply(r)) return false;
      if (!roomSearch.trim()) return true;
      const q = roomSearch.toLowerCase();
      const name = (r.User?.name || "").toLowerCase();
      const last = (r.last_message || "").toLowerCase();
      return name.includes(q) || last.includes(q);
    })
    .sort((a, b) => {
      const aNeed = isRoomNeedsReply(a) ? 1 : 0;
      const bNeed = isRoomNeedsReply(b) ? 1 : 0;
      if (bNeed !== aNeed) return bNeed - aNeed;
      const aTime = new Date(a.last_message_at || a.updatedAt || 0).getTime();
      const bTime = new Date(b.last_message_at || b.updatedAt || 0).getTime();
      return bTime - aTime;
    });

  return (
    <div className="animate-fade-in">
      <div className="admin-chat-shell">
        {/* LEFT PANEL: ROOMS LIST */}
        <aside className="admin-chat-sidebar" aria-label="Daftar percakapan pelanggan">
          <div className="admin-chat-sidebar-head">
            <input
              type="text"
              className="form-input"
              placeholder="Cari nama atau isi pesan"
              value={roomSearch}
              onChange={(e) => setRoomSearch(e.target.value)}
              style={{ padding: "8px 12px", fontSize: "0.84rem" }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => loadRooms(false)}
              title="Segarkan daftar percakapan"
              style={{ flexShrink: 0 }}
            >
              <RefreshCw size={14} strokeWidth={1.6} />
            </button>
          </div>

          <div className="admin-chat-filter-bar" role="tablist" aria-label="Filter percakapan">
            {[
              { key: "active", label: "Aktif", count: roomCounts.active },
              { key: "needs_reply", label: "Perlu Dibalas", count: roomCounts.needs_reply },
              { key: "all", label: "Semua", count: roomCounts.all },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={roomFilter === tab.key}
                className={`admin-chat-filter-tab ${roomFilter === tab.key ? "is-active" : ""}`}
                onClick={() => setRoomFilter(tab.key)}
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
                <MessageSquare size={26} strokeWidth={1.5} style={{ margin: "0 auto 8px", opacity: 0.45 }} />
                <div>
                  {roomFilter === "needs_reply"
                    ? "Semua konsultasi sudah dibalas."
                    : roomFilter === "active"
                    ? "Belum ada sesi konsultasi aktif."
                    : "Belum ada percakapan konsultasi masuk."}
                </div>
              </div>
            ) : (
              filteredRooms.map((room) => {
                const isSelected = selectedRoom?.id === room.id;
                const needsReply = isRoomNeedsReply(room);
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setSelectedRoom(room)}
                    className={`admin-chat-room-item ${isSelected ? "is-active" : ""}`}
                  >
                    <div className="admin-chat-room-top">
                      <span className="admin-chat-room-name">
                        {room.User?.name || `Pelanggan #${room.user_id}`}
                      </span>
                      {room.unread_count > 0 ? (
                        <span className="admin-chat-unread-badge">{room.unread_count}</span>
                      ) : needsReply ? (
                        <span className="admin-chat-reply-tag">Perlu balas</span>
                      ) : null}
                    </div>
                    <div className="admin-chat-room-preview">{room.last_message}</div>
                    <div className="admin-chat-room-time">
                      {room.last_message_at
                        ? new Date(room.last_message_at).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANEL: ACTIVE CONVERSATION */}
        <section className="admin-chat-main" aria-label="Ruang percakapan aktif">
          {!selectedRoom ? (
            <div className="admin-chat-empty" style={{ margin: "auto" }}>
              <MessageSquare size={36} strokeWidth={1.5} style={{ margin: "0 auto 10px", opacity: 0.4 }} />
              <div style={{ fontWeight: 600, color: "#111827", marginBottom: "4px" }}>
                Pilih percakapan pelanggan
              </div>
              <div>Klik salah satu pelanggan di sebelah kiri untuk membalas konsultasi.</div>
            </div>
          ) : (
            <>
              {/* Pinned Customer Header + End Session Action */}
              <div className="admin-chat-header">
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                  <div className="admin-chat-avatar">
                    <User size={17} strokeWidth={1.6} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "0.94rem", color: "#111827" }}>
                      {selectedRoom.User?.name || `Pelanggan #${selectedRoom.user_id}`}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#6b7280", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {selectedRoom.User?.phone ? `${selectedRoom.User.phone}` : "Pelanggan terdaftar"}
                      {selectedRoom.User?.email ? ` • ${selectedRoom.User.email}` : ""}
                      {` • ${messages.length} pesan • Auto-tutup 1 jam setelah balasan Admin`}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => loadRoomMessages(selectedRoom.id, false)}
                    disabled={loadingMessages}
                    title="Muat ulang pesan"
                  >
                    <RefreshCw size={14} strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={sending || messages.length === 0}
                    onClick={handleEndSession}
                    title="Akhiri sesi konsultasi & bersihkan isi percakapan"
                  >
                    Akhiri Sesi
                  </button>
                </div>
              </div>

              {/* Scrollable Messages Thread */}
              <div ref={threadRef} className="admin-chat-thread">
                {loadingMessages ? (
                  <div className="admin-chat-empty" style={{ margin: "auto" }}>
                    Memuat riwayat percakapan...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="admin-chat-empty" style={{ margin: "auto" }}>
                    Belum ada pesan di ruang ini.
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

              {/* Pinned Admin Reply Input */}
              <form className="admin-chat-composer" onSubmit={handleSendReply}>
                <input
                  type="text"
                  className="form-input"
                  placeholder={`Balas konsultasi ${selectedRoom.User?.name || "pelanggan"}...`}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  disabled={sending}
                />
                <button type="submit" className="btn btn-primary" disabled={sending || !replyText.trim()}>
                  <Send size={15} strokeWidth={1.6} />
                  {sending ? "Mengirim..." : "Balas"}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
