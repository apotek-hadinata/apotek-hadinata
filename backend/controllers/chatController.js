"use strict";
const { Op } = require("sequelize");
const { ChatRoom, ChatMessage, User, Notification, sequelize } = require("../models");

const CHAT_SESSION_IDLE_MS = 60 * 60 * 1000; // 1 jam setelah balasan terakhir Admin

const createSafeNotifications = async (records) => {
  try {
    if (Array.isArray(records) && records.length > 0) {
      await Notification.bulkCreate(records);
    }
  } catch (err) {
    console.warn("Chat notification warning:", err.message);
  }
};

// Hanya auto-tutup jika pesan terakhir berasal dari Admin dan sudah idle >= 1 jam
// agar pesan pelanggan yang belum dibalas Admin tidak pernah terhapus sebelum terbaca.
const shouldAutoCloseChatSession = (latestMessage, nowMs = Date.now(), idleMs = CHAT_SESSION_IDLE_MS) => {
  if (!latestMessage || !latestMessage.createdAt) return false;
  const senderRole = latestMessage.User?.role || latestMessage.sender_role;
  if (senderRole !== "admin") return false;
  const lastAt = new Date(latestMessage.createdAt).getTime();
  if (Number.isNaN(lastAt)) return false;
  return nowMs - lastAt >= idleMs;
};

const cleanupExpiredChatSessions = async ({ roomId = null, nowMs = Date.now() } = {}) => {
  const whereRoom = roomId ? { id: roomId } : {};
  const rooms = await ChatRoom.findAll({
    where: whereRoom,
    include: [
      {
        model: ChatMessage,
        separate: true,
        limit: 1,
        order: [["createdAt", "DESC"]],
        include: [{ model: User, attributes: ["id", "role"] }],
      },
    ],
  });

  let closedRooms = 0;
  for (const room of rooms) {
    const latest = room.ChatMessages?.[0] || null;
    if (!shouldAutoCloseChatSession(latest, nowMs)) continue;

    // Hapus hanya pesan hingga timestamp balasan terakhir agar pesan baru pelanggan yang masuk bersamaan tetap aman
    const deletedCount = await ChatMessage.destroy({
      where: {
        room_id: room.id,
        createdAt: { [Op.lte]: latest.createdAt },
      },
    });

    if (deletedCount > 0) {
      closedRooms += 1;
      if (room.user_id) {
        await createSafeNotifications([
          {
            user_id: room.user_id,
            title: "Sesi Konsultasi Berakhir Otomatis",
            message:
              "Sesi konsultasi berakhir otomatis karena tidak ada balasan baru selama 1 jam setelah jawaban Admin.",
            type: "chat",
            chat_id: room.id,
          },
        ]);
      }
    }
  }

  return closedRooms;
};

exports.CHAT_SESSION_IDLE_MS = CHAT_SESSION_IDLE_MS;
exports.shouldAutoCloseChatSession = shouldAutoCloseChatSession;
exports.cleanupExpiredChatSessions = cleanupExpiredChatSessions;

// 1. Mengirim Pesan (Pembeli ke Admin ATAU Admin ke Pembeli)
exports.sendMessage = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const senderId = req.user.id;
    const senderRole = req.user.role;
    if (senderRole !== "user" && senderRole !== "admin") {
      await t.rollback();
      return res.status(403).json({
        message: "Fitur konsultasi live chat hanya tersedia untuk Pelanggan dan Admin Apotek.",
      });
    }
    const { message, chat_room_id, room_id } = req.body;

    if (!message || !String(message).trim()) {
      await t.rollback();
      return res.status(400).json({ message: "Isi pesan tidak boleh kosong" });
    }

    let targetRoomId = room_id || chat_room_id;
    let roomInstance = null;

    if (senderRole === "user") {
      const [room] = await ChatRoom.findOrCreate({
        where: { user_id: senderId },
        defaults: { user_id: senderId },
        transaction: t,
      });
      targetRoomId = room.id;
      roomInstance = room;
    } else {
      if (!targetRoomId) {
        await t.rollback();
        return res.status(400).json({ message: "ID Room Chat pelanggan wajib disertakan" });
      }
      roomInstance = await ChatRoom.findByPk(targetRoomId, { transaction: t });
      if (!roomInstance) {
        await t.rollback();
        return res.status(404).json({ message: "Room chat pelanggan tidak ditemukan" });
      }
    }

    const cleanMessage = String(message).trim();

    const newMessage = await ChatMessage.create(
      {
        room_id: targetRoomId,
        sender_id: senderId,
        message: cleanMessage,
        is_read: false,
      },
      { transaction: t }
    );

    // Sentuh updatedAt pada ChatRoom agar naik ke urutan teratas daftar percakapan
    roomInstance.changed("updatedAt", true);
    await roomInstance.save({ transaction: t });

    const fullMessage = await ChatMessage.findByPk(newMessage.id, {
      include: [{ model: User, attributes: ["id", "name", "role"] }],
      transaction: t,
    });

    const senderUser = await User.findByPk(senderId, {
      attributes: ["id", "name", "role"],
      transaction: t,
    });

    await t.commit();

    // Kirim notifikasi ke lawan bicara
    if (senderRole === "user") {
      const admins = await User.findAll({ where: { role: "admin" }, attributes: ["id"] });
      await createSafeNotifications(
        admins.map((adm) => ({
          user_id: adm.id,
          title: `Pesan Konsultasi dari ${senderUser?.name || "Pelanggan"}`,
          message: cleanMessage.length > 90 ? `${cleanMessage.slice(0, 90)}...` : cleanMessage,
          type: "chat",
          chat_id: targetRoomId,
        }))
      );
    } else if (roomInstance?.user_id) {
      await createSafeNotifications([
        {
          user_id: roomInstance.user_id,
          title: "Balasan Admin Apotek Hadinata",
          message: cleanMessage.length > 90 ? `${cleanMessage.slice(0, 90)}...` : cleanMessage,
          type: "chat",
          chat_id: targetRoomId,
        },
      ]);
    }

    return res.status(201).json({
      status: "success",
      message: "Pesan berhasil dikirim",
      data: fullMessage || newMessage,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// 2. Mengambil Riwayat Chat (Dipakai Bersama oleh Pembeli & Admin)
exports.getChatHistory = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const senderRole = req.user.role;
    if (senderRole !== "user" && senderRole !== "admin") {
      return res.status(403).json({
        message: "Fitur konsultasi live chat hanya tersedia untuk Pelanggan dan Admin Apotek.",
      });
    }
    let targetRoomId = req.params.roomId;

    if (senderRole === "user") {
      const room = await ChatRoom.findOne({ where: { user_id: userId } });
      if (!room) {
        return res.status(200).json({ status: "success", room_id: null, data: [] });
      }
      targetRoomId = room.id;
    }

    if (!targetRoomId) {
      return res.status(400).json({ message: "Room ID tidak ditemukan" });
    }

    await cleanupExpiredChatSessions({ roomId: targetRoomId });

    // Tandai pesan dari lawan bicara sebagai sudah dibaca
    await ChatMessage.update(
      { is_read: true },
      {
        where: {
          room_id: targetRoomId,
          sender_id: { [Op.ne]: userId },
          is_read: false,
        },
      }
    );

    const messages = await ChatMessage.findAll({
      where: { room_id: targetRoomId },
      include: [{ model: User, attributes: ["id", "name", "role"] }],
      order: [["createdAt", "ASC"]],
    });

    // Hitung jam layanan konsultasi WIB (UTC+7): 07.00 - 21.00 WIB (AD-P10)
    const nowUtc = new Date();
    const wibHour = (nowUtc.getUTCHours() + 7) % 24;
    const isServiceHours = wibHour >= 7 && wibHour < 21;
    const welcomeMessage = isServiceHours
      ? "Selamat datang di layanan Konsultasi Obat Non-Resep Apotek Hadinata (07.00–21.00 WIB). Silakan sampaikan pertanyaan Anda kepada Admin."
      : "Terima kasih telah menghubungi Apotek Hadinata. Saat ini di luar jam layanan konsultasi aktif (07.00–21.00 WIB); pesan Anda akan dibalas Admin pada jam operasional berikutnya.";

    return res.status(200).json({
      status: "success",
      room_id: Number(targetRoomId),
      is_service_hours: isServiceHours,
      welcome_message: welcomeMessage,
      data: messages,
    });
  } catch (error) {
    next(error);
  }
};

// 3. Mengambil Semua Daftar Room Chat Aktif (Sisi Dashboard Admin)
exports.getAdminChatRooms = async (req, res, next) => {
  try {
    await cleanupExpiredChatSessions();
    const adminId = req.user.id;
    const rooms = await ChatRoom.findAll({
      include: [
        { model: User, attributes: ["id", "name", "email", "phone", "role"] },
        {
          model: ChatMessage,
          separate: true,
          order: [["createdAt", "DESC"]],
        },
      ],
      order: [["updatedAt", "DESC"]],
    });

    const formattedRooms = rooms.map((r) => {
      const plain = r.toJSON();
      const msgs = plain.ChatMessages || [];
      const latest = msgs[0] || null;
      const unreadCount = msgs.filter((m) => !m.is_read && m.sender_id !== adminId).length;
      const needsReply = Boolean(latest && latest.sender_id !== adminId);
      return {
        id: plain.id,
        user_id: plain.user_id,
        User: plain.User,
        last_message: latest?.message || "Belum ada pesan",
        last_message_at: latest?.createdAt || plain.updatedAt,
        unread_count: unreadCount,
        needs_reply: needsReply,
        total_messages: msgs.length,
        updatedAt: plain.updatedAt,
      };
    });

    return res.status(200).json({
      status: "success",
      data: formattedRooms,
    });
  } catch (error) {
    next(error);
  }
};

// 4. Akhiri Sesi Konsultasi & Hapus Bersih Isi Percakapan (Sisi Admin - AD-P10)
exports.endChatSession = async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { roomId } = req.params;
    const room = await ChatRoom.findByPk(roomId, { transaction: t });
    if (!room) {
      await t.rollback();
      return res.status(404).json({ message: "Room konsultasi tidak ditemukan." });
    }

    const deletedCount = await ChatMessage.destroy({
      where: { room_id: room.id },
      transaction: t,
    });

    await t.commit();

    if (room.user_id) {
      await createSafeNotifications([
        {
          user_id: room.user_id,
          title: "Sesi Konsultasi Berakhir",
          message:
            "Admin Apotek Hadinata telah mengakhiri sesi konsultasi dan membersihkan isi percakapan.",
          type: "chat",
          chat_id: room.id,
        },
      ]);
    }

    return res.status(200).json({
      status: "success",
      message: `Sesi konsultasi #${room.id} berhasil diakhiri dan ${deletedCount} pesan dihapus.`,
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};
