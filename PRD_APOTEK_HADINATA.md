# Product Requirement Document (PRD) — Apotek Hadinata Web App (Update 2026)

Dokumen ini menjadi acuan sinkronisasi penuh antara **Frontend (React + Vite)**, **Backend API (Express + Sequelize/MySQL)**, **Draft Laporan Capstone 2 (Bab I–II)**, serta **Diagram Sistem (24 Use Case, 22 Activity Diagram `AD-P01`–`AD-N01`, Class Diagram 17 Kelas, dan ERD 15 Tabel Inti)**.

---

## 1. Visi & Tujuan Produk
Aplikasi **Apotek Hadinata Web App** memfasilitasi pemesanan **obat non-resep** secara online untuk wilayah **Sampit, Kalimantan Tengah (radius maksimal 25 km)**, lengkap dengan manajemen stok kloter **FEFO (First-Expired, First-Out)**, pengawasan **Obat Kedaluwarsa & Karantina 30 Hari**, pembayaran non-tunai **Midtrans (QRIS/VA/Transfer batas 30 menit)** maupun **COD (maksimal Rp 200.000)**, konsultasi **Live Chat** langsung dengan **Admin Apotek**, pusat **Notifikasi** di seluruh portal, serta pengantaran **Kurir Internal berbasis Shift 1 (`07.00–11.00`) & Shift 2 (`13.00–16.30`, batas terima pesanan `07.00–16.00 WIB`)** dengan pengurutan rute terdekat (`route_order`).

> **Batasan Ruang Lingkup:**
> * Sistem kasir fisik gerai berjalan terpisah di apotek dan **tidak** ada modul POS kasir atau checkout offline pada aplikasi web.
> * Aplikasi web hanya menjual **obat non-resep** BPOM (`is_non_prescription = true`) dengan batas **maksimal 10 unit per jenis obat** dan otomatis menyembunyikan kloter berumur `<= 30 hari` (karantina kedaluwarsa).
> * Tidak tersedia fitur **retur barang** dan **ulasan produk**; pesanan yang sudah dibayar lunas (Midtrans) atau telah di-ACC Admin (`processing` ke atas) **tidak dapat dibatalkan sepihak**.

---

## 2. Profil Pengguna & Akses (RBAC 3 Role)
1. **Pelanggan (`user`):** Registrasi via OTP WhatsApp 6 digit (`5 menit`, maks `3x/jam`), login (email/WA, lockout 5 menit setelah 5× salah), Lupa & Reset Kata Sandi khusus Pelanggan via OTP WA (`15 menit`, maks `3x/jam`), kelola profil (nama & sandi) serta buku alamat Sampit (maks `5` alamat radius `25 km`), cari katalog obat non-resep aman (`> 30 hari` ED), keranjang (maks `10 unit/obat`), checkout Shift 1/2 & Midtrans/COD, pantau status & foto bukti antar, batalkan sebelum lunas/ACC, konsultasi chat Admin, dan kelola notifikasi.
2. **Admin (`admin`, akun tunggal apotek):** Login (lockout 15 menit setelah 5× salah; tanpa lupa/ubah sandi mandiri dan tanpa edit profil), dashboard operasional/finansial online (auto-refresh `1 menit`), kelola katalog obat non-resep & kategori + upload foto, stok kloter FEFO, pemantauan & penarikan kloter ED (filter `0/30/90 hari`: Merah/Oranye/Kuning + cetak daftar penarikan), ACC/tolak pesanan & jadwalkan Shift 1/2, **konfirmasi paket gagal antar kembali** untuk memulihkan stok FEFO, kelola akun & plat motor + reset kata sandi **Kurir Internal**, pengaturan operasional (`kuota 10`, `5 paket`, `30 menit`, ongkir, buka/tutup COD & status aktif Pelanggan), riwayat aktivitas read-only + cetak tabel, balas & akhiri sesi konsultasi chat, dan kelola notifikasi.
3. **Kurir Internal (`kurir`):** Login portal kurir (lockout 15 menit setelah 5× salah; tanpa registrasi/lupa sandi/edit profil mandiri), sakelar status kesiapan 3 kondisi (`offline` = **Belum Siap** ↔ `available` = **Sudah di Apotek** ↔ `on_delivery` = **Sedang di Jalan**), mengambil tugas pengantaran Shift 1/2 berdasarkan urutan rute terdekat (`route_order`) & Google Maps, mencatat penyelesaian antar + **foto bukti terima** + nama penerima + pelunasan COD (mengirim nota via WhatsApp), melaporkan **gagal antar + alasan + foto lokasi** (mengembalikan paket ke Admin), dan kelola notifikasi.

---

## 3. Arsitektur Database (15 Tabel ERD Konseptual vs 20 Tabel MySQL Fisik)
Diagram ERD pada laporan memuat **15 tabel relasional inti** (`users`, `reset_password`, `buku_alamat`, `kategori_obat`, `obat`, `stok_obat`, `keranjang`, `detail_keranjang`, `pesanan`, `detail_pesanan`, `pembayaran`, `pengiriman`, `notifikasi`, `chat`, `pengaturan_sistem`). Pada implementasi backend Sequelize/MySQL, terdapat **20 tabel fisik** karena penambahan tabel audit & pelacakan teknis (`OrderItemBatches`, `StockLogs`, `OrderStatusHistories`, `ActivityLogs`, dan pemisahan `ChatRooms` + `ChatMessages`):
1. `Users` (`role`: `admin`, `user`, `kurir`; `courier_status`: `offline`, `available`, `on_delivery`; `is_active`, `cod_blocked`, `license_plate`, `failed_login_attempts`, `locked_until`)
2. `PasswordResetTokens` (OTP pemulihan sandi khusus Pelanggan berlaku `15 menit`)
3. `CustomerAddresses` (maksimal `5` alamat Sampit per Pelanggan)
4. `SystemSettings` (kuota bawaan `10`, pemicu `5` paket / `30` menit, Shift 1 `07:00–11:00`, Shift 2 `13:00–16:30`, cutoff `16:00`, COD maks `200000`, jarak maks `25` km)
5. `Categories`
6. `Medicines` (`is_non_prescription`, `is_active`, harga, `SKU_code`)
7. `MedicineBatches` (`batch_number`, `expiry_date`, `stock`, `reserved_stock`)
8. `CartItems` (maks `10 unit` per jenis obat)
9. `Orders` & 10. `OrderItems` & 11. `OrderItemBatches`
12. `Payments` (`MIDTRANS`, `QRIS`, `COD` — tanpa `CASH`)
13. `Shippings` (`route_order`, `distance`, `shipping_status`, `proof_photo`, `recipient_received_by`, `failure_reason`, `return_confirmed_at`, `return_confirmed_by`, `cod_remitted`)
14. `DeliveryBatches` (`batch_number` Shift `1`/`2`, `wave_number`, `start_time`, `end_time`, `capacity` default `10`, `dispatch_trigger`)
15. `OrderStatusHistories`, 16. `StockLogs`, 17. `ActivityLogs`, 18. `ChatRooms`, 19. `ChatMessages`, 20. `Notifications`.

---

## 4. Ringkasan Endpoint Utama (`/api`)
* **Auth (`AD-P01..P04, A01, K01`):** `POST /auth/register/request-otp`, `POST /auth/register`, `POST /auth/login`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET/PUT /auth/profile` & `PUT /auth/password` (khusus Pelanggan).
* **Katalog, FEFO & Kedaluwarsa (`AD-P05, A04..A06`):** `GET /medicines` (hanya kloter aman `> 30 hari` untuk publik), `GET /medicines/expired-batches?within_days=0|30|90`, `PUT /medicines/batches/:batchId/pull`, `GET /medicines/stock-logs`.
* **Keranjang & Transaksi (`AD-P06..P09, A03`):** `POST/PUT /cart` (maks 10 unit/item), `POST /checkout/online` (Midtrans 30m / COD maks Rp 200.000 / radius 25 km), `POST /orders/:id/verify-payment`, `POST /orders/:id/cancel`, `PUT /orders/:id/status`, `PUT /orders/:id/confirm-return` (Admin konfirmasi paket gagal kembali & restok FEFO).
* **Kurir & Pengantaran (`AD-K01..K03`):** `POST /shipping/upload-proof`, `PUT /shipping/courier-status` (`offline`/`available`/`on_delivery`), `GET /shipping/jobs`, `PUT /shipping/waves/:batchId/claim`, `PUT /shipping/:id/pickup`, `PUT /shipping/:id/status` (kirim nota WhatsApp otomatis saat `delivered`).
* **User, Pengaturan, Log, Chat, Notifikasi (`AD-P10, A07, A08, N01`):** `GET/POST/PUT /users/*`, `PUT /users/:id/reset-password`, `GET/PUT /settings*`, `GET /activity-logs`, `POST/GET /chats/*`, `DELETE /chats/admin/rooms/:roomId/end`, `GET/PUT/DELETE /notifications*`.

---

## 5. Integrasi WhatsApp (`whatsappService.js`)
Pengiriman OTP registrasi, OTP reset kata sandi, dan nota digital kurir berjalan otomatis menggunakan **Fonnte WhatsApp API** apabila variabel lingkungan `FONNTE_TOKEN` diatur di `backend/.env`. Jika `FONNTE_TOKEN` dikosongkan, sistem otomatis memakai **mode simulasi lokal (Rp 0)** dengan validasi OTP, timer kadaluwarsa, dan pembatasan 3×/jam tetap aktif penuh.
