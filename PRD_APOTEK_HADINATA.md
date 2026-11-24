# Product Requirement Document (PRD) — Apotek Hadinata Web App (Update 2026)

Dokumen ini menjadi acuan sinkronisasi penuh antara **Frontend (React + Vite)**, **Backend API (Express + Sequelize/MySQL)**, dan rancangan sistem (**ERD 20 Tabel**, **Use Case Diagram**, **Activity Diagram**, serta **Wireframe**).

---

## 1. Visi & Tujuan Produk
Aplikasi **Apotek Hadinata Digital** memfasilitasi pemesanan **obat non-resep** secara online untuk area **Sampit, Kalimantan Tengah**, lengkap dengan manajemen stok kloter **FEFO (First-Expired, First-Out)**, pengawasan **Inventory Kadaluwarsa**, pembayaran non-tunai **Midtrans (batas 30 menit)** maupun **COD (bayar di tempat via Kurir)**, konsultasi **Live Chat Apoteker**, serta penjadwalan pengantaran **Kurir Internal berbasis Shift 1 & Shift 2 per gelombang rute terdekat (`route_order`)**.

> **Batasan Ruang Lingkup:**
> * Sistem kasir POS offline (`iPos 4.0`) berjalan terpisah di gerai fisik dan **tidak** disediakan modul kasir POS di aplikasi web.
> * Aplikasi web hanya menjual **obat non-resep** (`is_non_prescription = true`).
> * Tidak tersedia fitur **retur barang**; pesanan yang sudah dibayar lunas (Midtrans) atau telah di-ACC Admin **tidak dapat dibatalkan sepihak**.

---

## 2. Profil Pengguna & Akses (RBAC 3 Role)
1. **Pelanggan (`user`):** Mengakses katalog obat non-resep, mendaftar & mengelola profil/buku alamat, fitur Lupa & Reset Password, belanja via keranjang FEFO, checkout Midtrans/COD, memantau status & melacak pengantaran, membatalkan pesanan sebelum lunas/ACC, dan Live Chat dengan Apoteker.
2. **Admin / Apoteker (`admin`):** Mengelola katalog obat non-resep, kategori, kloter batch FEFO, tab **Inventory Kadaluwarsa**, memvalidasi & ACC pesanan masuk (Midtrans lunas & COD), mengatur tarif ongkir & parameter gelombang Shift 1/2 Sampit, mengelola akun Staf/Kurir, memantau Log Aktivitas & Log Mutasi Stok, serta menjawab Live Chat pelanggan.
3. **Kurir Internal (`kurir`):** Mengubah status kehadiran (`available` = **Sudah di Apotek** ↔ `on_delivery` = **Sedang di Jalan**), melihat & mengambil gelombang pengantaran atau tugas individu terurut jarak terdekat (`route_order`), memandu rute ke Google Maps / WhatsApp pelanggan, mengonfirmasi pelunasan tunai COD saat `delivered`, atau menandai `failed` (yang otomatis merestok kloter FEFO).

---

## 3. Arsitektur Database & Aturan Inti (20 Tabel ERD)
Backend Sequelize/MySQL memetakan **20 tabel relasional (`snake_case`)**:
1. `Users` (`role`: `admin`, `user`, `kurir`; `courier_status`: `available`, `on_delivery`)
2. `PasswordResetTokens` (tabel ke-20 untuk token pemulihan sandi berbatas waktu & satu kali pakai)
3. `CustomerAddresses` (buku alamat tersimpan + koordinat lat/lng)
4. `SystemSettings` (parameter dinamis apotek & gelombang Sampit)
5. `Categories`
6. `Medicines` (`is_non_prescription`, `is_active`, harga, SKU)
7. `MedicineBatches` (`batch_number`, `expiry_date`, `stock`, `reserved_stock`)
8. `CartItems`
9. `Orders` (`order_status`: `pending`, `pending_payment`, `paid`, `processing`, `ready_to_ship`, `shipping`, `completed`, `cancelled`, `rejected`, `expired`; `payment_deadline`)
10. `OrderItems`
11. `OrderItemBatches` (jejak alokasi batch FEFO per item pesanan)
12. `Payments` (`payment_method`: `MIDTRANS`, `QRIS`, `COD` — tanpa `CASH`)
13. `Shippings` (`route_order`, `distance`, `shipping_status`, koordinat tujuan)
14. `DeliveryBatches` (`batch_number` Shift `1`/`2`, `wave_number`, `start_time`, `end_time`, `wave_started_at`, `capacity` default `15`, `dispatch_trigger`: `timer_30m`/`quota_full`/`shift_close`, `status`: `collecting`/`ready`/`waiting_courier`/`dispatching`/`done`)
15. `OrderStatusHistories`
16. `StockLogs` (`stock_in`, `stock_out`, `adjustment`, `reservation`, `release_reservation`)
17. `ActivityLogs`
18. `ChatRooms`
19. `ChatMessages`
20. `Notifications`

---

## 4. Rincian Modul & Endpoint Aplikasi

### Modul 1: Autentikasi, Profil, & Lupa/Reset Password
* `POST /api/auth/register` — Registrasi publik dikunci ke `role: 'user'`.
* `POST /api/auth/login` — Login berbasis JWT, mengembalikan profil + `courier_status`.
* `POST /api/auth/forgot-password` — Membuat token reset pada tabel `PasswordResetTokens` (berlaku 30 menit).
* `POST /api/auth/reset-password` — Validasi token + update sandi bcrypt + tandai token `used_at`.
* `GET/PUT /api/auth/profile`, `PUT /api/auth/password`, `/api/addresses/*`.

### Modul 2: Master Data Obat Non-Resep, FEFO, & Inventory Kadaluwarsa
* `GET /api/medicines` — Publik menampilkan obat non-resep aktif & stok valid (`expiry_date >= hari ini`). Admin dapat memakai `?include_all=true`.
* `GET /api/medicines/expired-batches` — Khusus Admin: menampilkan daftar batch kadaluwarsa (`expiry_date < hari ini`) atau mendekati kadaluwarsa (`?within_days=N`) pada tab **Inventory Kadaluwarsa**.
* `POST/PUT/DELETE /api/medicines/batches/*` & `GET /api/medicines/stock-logs`.

### Modul 3: Checkout Online, Reservasi Midtrans 30 Menit, & Aturan Pembatalan
* `POST /api/checkout/online`:
  * **Metode `MIDTRANS` (atau `QRIS`):** Membuat pesanan (`order_status: "pending_payment"`), memindahkan stok FEFO ke `reserved_stock` dengan `payment_deadline = +30 menit`. Jika melewati 30 menit belum dibayar, penjadwal otomatis (dan pengecekan lazy saat query) mengubah status menjadi `expired` dan mengembalikan `reserved_stock` ke batch asal. Setelah dibayar (via `/verify-payment` atau webhook Midtrans), status menjadi `paid` dan masuk antrean ACC Admin.
  * **Metode `COD`:** Langsung memotong stok fisik FEFO, `payment_deadline = null`, status `pending` (menunggu ACC Admin), dan pelunasan tunai ditandai oleh Kurir saat `delivered`.
  * **Peringatan Checkout:** API & UI menampilkan peringatan bahwa pesanan yang sudah lunas tidak dapat dibatalkan sepihak dan tidak tersedia fitur retur.
* `POST /api/orders/:id/cancel` — Menolak pembatalan sepihak oleh pelanggan apabila `payment_status === 'paid'` atau `order_status` sudah `processing` ke atas.

### Modul 4: ACC Admin & Penjadwalan Gelombang Shift 1 / Shift 2 (Area Sampit)
* `PUT /api/orders/:id/status`: Saat Admin ACC (`order_status: 'processing'`), backend memanggil `assignOrderToDeliveryWave`:
  * Jam operasional Sampit: **Shift 1 (`07:00–11:00`)** & **Shift 2 (`13:00–16:00`)**.
  * Pesanan pada jam istirahat (`11:00–13:00`) dijadwalkan ke Shift 2 hari yang sama; pesanan setelah `16:00` dijadwalkan ke Shift 1 hari berikutnya.
  * Gelombang terbuka selama **30 menit** (`delivery_wave_wait_minutes`) atau hingga mencapai **kuota maksimal 15 pesanan** (`delivery_batch_max_quota`), atau saat jam shift berakhir (`shift_close`).
  * Jika tidak ada kurir berstatus `available` (**Sudah di Apotek**), status gelombang menjadi `waiting_courier` (**Menunggu Kurir Kembali**).
  * Setiap penambahan/perubahan pesanan dalam gelombang menghitung ulang `route_order` berdasarkan jarak Haversine terdekat dari apotek (`-2.5332, 112.9561`).

### Modul 5: Portal Kurir Internal & Pengantaran Rute Terdekat
* `PUT /api/shipping/courier-status` — Toggle status kurir (`available` = Sudah di Apotek ↔ `on_delivery` = Sedang di Jalan).
* `GET /api/shipping/jobs` — Mengembalikan `courier_status`, ringkasan `waves`, dan daftar `Shipping` siap antar terurut `route_order ASC`.
* `PUT /api/shipping/waves/:batchId/claim` — Kurir mengklaim seluruh paket pada gelombang siap antar sekaligus dan mengubah status kurir ke `on_delivery`.
* `PUT /api/shipping/:id/pickup` — Klaim per paket pengantaran.
* `PUT /api/shipping/:id/status` — `delivered` (menutup pesanan ke `completed` + melunaskan COD; gelombang ditandai `done` jika seluruh paket selesai) atau `failed` (otomatis memanggil `fefoRestock` untuk memulihkan stok ke batch asal).

### Modul 6: Live Chat, Notifikasi, Pengaturan Sampit, & Audit Logs
* `/api/chats/*`, `/api/notifications/*`, `/api/settings/*`, `/api/users/*`, `/api/activity-logs`.

---

## 5. Non-Functional Requirements (NFR)
1. **Responsiveness:** Tampilan optimal di Smartphone (360px+) untuk Pelanggan & Kurir, serta Desktop/Tablet untuk Admin/Apoteker.
2. **Transaksional & FEFO Compliance:** Seluruh checkout, pembatalan, auto-expire 30 menit, dan restock gagal antar berjalan di dalam transaksi database (`sequelize.transaction`) dengan penguncian baris (`LOCK.UPDATE`).
3. **Security:** Token JWT RBAC (`admin`, `user`, `kurir`), password di-hash `bcrypt`, dan webhook Midtrans divalidasi SHA-512.
