# Dokumentasi API Backend — Apotek Hadinata (3 Role)

- **Base URL:** `http://localhost:3000/api`
- **Autentikasi:** Bearer JWT pada header `Authorization: Bearer <JWT_TOKEN>`
- **Peran (`role`):** `user` (Pelanggan), `admin` (Admin Apotek — akun tunggal), `kurir` (Kurir Internal)

---

## 1. Autentikasi, OTP WhatsApp & Profil (`/api/auth`)

| Method & Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- |
| `POST /auth/register/request-otp` | Public | Kirim kode OTP 6 digit ke WhatsApp (berlaku 5 menit, batas 3×/jam; simulasi jika `FONNTE_TOKEN` kosong) |
| `POST /auth/register` | Public | Registrasi Pelanggan baru (`role` selalu dikunci `user`), **wajib** menyertakan `otp_code` dari `POST /auth/register/request-otp` |
| `POST /auth/login` | Public | Login menggunakan `email` atau nomor WhatsApp; lockout `5 menit` (`user`) / `15 menit` (`admin`/`kurir`) setelah 5× salah |
| `POST /auth/forgot-password` | Public (`user` only) | Minta kode OTP reset sandi 6 digit via email/WA (berlaku 15 menit, batas 3×/jam; ditolak `403` untuk Admin/Kurir) |
| `POST /auth/reset-password` | Public | Verifikasi OTP reset kata sandi dan simpan kata sandi baru |
| `GET /auth/profile` | Auth | Ambil profil pengguna login (`name`, `email`, `phone`, `role`, `courier_status`, `license_plate`, `is_active`, `cod_blocked`) |
| `PUT /auth/profile` | Auth (`user` / `admin`) | Ubah profil mandiri Pelanggan atau nama tampilan Admin (ditolak `403` untuk Kurir) |
| `PUT /auth/password` | Auth (`user` / `admin` / `kurir`) | Ganti kata sandi mandiri setelah memverifikasi kata sandi lama |

---

## 2. Manajemen Kurir & Pelanggan oleh Admin (`/api/users`)

| Method & Endpoint | Akses | Deskripsi |
| :--- | :--- | :--- |
| `GET /users` | Admin | Daftar pengguna (`?role=admin\|kurir\|user&search=...`) |
| `POST /users` | Admin | Tambah akun Kurir Internal baru (`license_plate`, default `courier_status: "offline"`; akun Admin dijaga tunggal) |
| `PUT /users/:id` | Admin | Perbarui data Kurir (`name`, `phone`, `license_plate`), status aktif (`is_active`), dan blokir COD Pelanggan (`cod_blocked`) |
| `PUT /users/:id/role` | Admin | Ubah peran pengguna (menjaga akun Admin tunggal) |
| `PUT /users/:id/reset-password` | Admin | Reset kata sandi akun Kurir Internal |

---

## 3. Buku Alamat Pelanggan (`/api/addresses`)
- `GET /addresses`, `POST /addresses` (maksimal **5 alamat** per akun Pelanggan, koordinat default Sampit `-2.5332, 112.9561`), `PUT /addresses/:id`, `PUT /addresses/:id/default`, `DELETE /addresses/:id`.

---

## 4. Katalog Obat Non-Resep, FEFO & Kedaluwarsa (`/api/categories`, `/api/medicines`)
- `GET/POST/PUT/DELETE /categories` (CRUD khusus Admin untuk write).
- `GET /medicines`: Untuk publik, hanya menampilkan obat non-resep aktif serta kloter yang lolos **karantina 30 hari** (`expiry_date > hari ini + 30 hari`). Admin dapat memakai `?include_all=true`.
- `POST /medicines/upload-image` (Admin, field `image`), `POST/PUT/DELETE /medicines*`.
- `POST/PUT/DELETE /medicines/batches*`, `GET /medicines/stock-logs`.
- `GET /medicines/expired-batches?within_days=0|30|90` (Admin): Memuat kloter kedaluwarsa/karantina dengan label `risk_category` (`expired` Merah, `quarantine_30d` Oranye, `warning_90d` Kuning) & `days_remaining`.
- `PUT /medicines/batches/:batchId/pull` (Admin): Tarik fisik kloter dari rak (`stock = 0`) + catat `StockLog` & `ActivityLog`.

---

## 5. Keranjang, Checkout Online, Pembayaran Midtrans/COD & Konfirmasi Retur Gagal (`/api/cart`, `/api/checkout`, `/api/orders`)
- `POST /cart`, `GET /cart`, `PUT /cart/:id`, `DELETE /cart/:id`, `DELETE /cart`: Validasi batas **maksimal 10 unit per jenis obat** dan stok aman (`> 30 hari` ED).
- `POST /checkout/online`: Hanya mendukung `MIDTRANS`, `QRIS`, atau `COD` (`CASH` ditolak `400`). Menghasilkan `order_code` (`HDN-YYMMDD-0001`), menggabungkan duplikat `medicine_id`, menghitung ongkir otoritatif di server, dan menghapus item terkait dari keranjang secara atomik. Mendukung `preferred_shift` (`1`/`2`) & `preferred_delivery_date` (`YYYY-MM-DD`).
  - Validasi jarak maksimal **25 km** dari Apotek Hadinata Sampit.
  - Validasi **COD maksimal Rp 200.000** dan akun Pelanggan tidak terblokir COD (`403`).
  - Midtrans menahan `reserved_stock` selama **30 menit** sebelum dilepas otomatis jika tidak dibayar.
- `GET /orders` (Admin), `GET /orders/my-history` (Pelanggan, menyembunyikan `phone` kurir), `GET /orders/:id` (dibatasi pemilik/Kurir terkait/Admin, menyembunyikan `phone` kurir untuk Pelanggan).
- `POST /orders/:id/verify-payment`: Cek Midtrans API atau simulasi lokal (`simulate_sandbox: true`).
- `POST /orders/:id/cancel`: Hanya diizinkan bila `payment_status !== "paid"` dan `order_status` masih `pending`/`pending_payment`.
- `PUT /orders/:id/status` (Admin): ACC (`processing`/`ready_to_ship`) otomatis menjadwalkan ke Shift 1 (`07:00–11:00`) atau Shift 2 (`13:00–16:30`; cutoff terima `16:00`), mengurutkan `route_order`, dengan kuota bawaan `10 pesanan/shift` dan pemicu keberangkatan cepat `5 paket` / timer `30 menit` / tutup shift.
- `PUT /orders/:id/confirm-return` (Admin): Mengonfirmasi paket gagal antar kembali utuh ke apotek, memulihkan stok ke kloter asal FEFO, dan mencatat `cod_remitted: true`.
- `POST /webhooks/midtrans`: Webhook resmi Midtrans Snap (saat `MIDTRANS_SERVER_KEY` aktif, wajib menyertakan `signature_key` SHA-512, `status_code`, dan `gross_amount` yang valid; jika tidak lengkap/salah ditolak `401`).

---

## 6. Logistik Kurir Internal (`/api/shipping`)
- `POST /shipping/upload-proof` (Kurir/Admin, field `image`): Upload foto bukti serah terima atau foto lokasi gagal kirim (`uploads/deliveries/`).
- `PUT /shipping/courier-status` (Kurir): Atur status kesiapan `offline` (`Belum Siap`), `available` (`Sudah di Apotek`), atau `on_delivery` (`Sedang di Jalan`).
- `GET /shipping/jobs`, `GET /shipping/my-shipments`, `GET /shipping/delivery-batches` (Khusus Kurir/Admin).
- `PUT /shipping/waves/:batchId/claim` & `PUT /shipping/:id/pickup`: Wajib berstatus `available` (`Sudah di Apotek`).
- `PUT /shipping/:id/status`: Update `delivered` (`proof_photo`, `recipient_received_by` + kirim nota WhatsApp otomatis) atau `failed` (`proof_photo`, `failure_reason` — stok dipulihkan setelah Admin memanggil `PUT /orders/:id/confirm-return`).

---

## 7. Pengaturan, Riwayat Aktivitas, Live Chat & Notifikasi
- `GET /settings`, `GET /settings/admin`, `PUT /settings`: Pengaturan gerai Sampit, ongkir, kuota shift bawaan `10`, pemicu `5 paket`, Shift 1/2, batas terima `16:00`, dan batas COD `200000`.
- `GET /activity-logs` (Admin): Riwayat aktivitas read-only.
- `POST /chats/message`, `GET /chats/history` (menyertakan `welcome_message` jam layanan `07:00–21:00 WIB` dan `is_service_hours`), `GET /chats/admin/rooms`, `GET /chats/admin/history/:roomId`, `DELETE /chats/admin/rooms/:roomId/end` (Admin mengakhiri sesi & menghapus isi pesan).
- `GET /notifications`, `PUT /notifications/:id/read`, `PUT /notifications/read-all`, `DELETE /notifications` (hapus semua notifikasi milik user login), `DELETE /notifications/:id`.
