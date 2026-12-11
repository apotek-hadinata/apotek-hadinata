# Sistem Informasi Layanan & Pengantaran Obat Online Apotek Hadinata

Aplikasi web **Apotek Hadinata Sampit** berbasis **3 Peran (`Pelanggan`, `Admin`, `Kurir Internal`)** untuk pemesanan **obat non-resep BPOM** secara online dengan manajemen stok kloter **FEFO (*First-Expired, First-Out*)**, pemantauan **obat kedaluwarsa & karantina 30 hari**, pembayaran **Midtrans (30 menit)** maupun **COD (maks. Rp 200.000)**, konsultasi **Live Chat Admin Apotek**, pusat **Notifikasi Sistem**, dan pengantaran **Kurir Internal Shift 1 & Shift 2** area Sampit (radius maks. 25 km).

> **Catatan Ruang Lingkup:** Sistem kasir fisik gerai berjalan terpisah dan tidak dimasukkan ke aplikasi web ini; aplikasi web khusus menangani transaksi pemesanan online obat non-resep tanpa modul POS kasir dan tanpa fitur retur/ulasan produk.

---

## Struktur Proyek

```text
├── backend/                  # RESTful API (Node.js, Express v5, Sequelize, MySQL)
│   ├── config/               # Konfigurasi database & Midtrans Snap
│   ├── controllers/          # Controller API (auth, user, medicine, cart, order, shipping, chat, notification, setting)
│   ├── middleware/           # Auth JWT + RBAC (3 role), validator input, upload foto obat & bukti kurir (Multer)
│   ├── migrations/           # Migrasi schema MySQL resmi Sequelize
│   ├── models/               # 20 Model Sequelize (transformasi 15 entitas inti ERD + tabel audit/log)
│   ├── routes/               # Routing terpusat (/api/*)
│   ├── seeders/              # Seeder idempoten (3 akun demo, 16 SKU non-resep, multi-kloter FEFO, pengaturan Sampit)
│   ├── tests/                # Unit test aturan bisnis (non-DB) & Integration test E2E
│   ├── uploads/              # Penyimpanan foto obat (medicines/) & bukti antar kurir (deliveries/)
│   ├── utils/                # FEFO restock, expiryHelper (30 hari), otpStore, whatsappService, deliveryWaveService
│   └── API_DOCS.md           # Dokumentasi kontrak REST API (/api/*)
├── frontend/                 # Web App Client (React 19, Vite 8)
│   ├── public/logo-apotek.png # Logo resmi Apotek Hadinata Sampit
│   ├── src/components/       # Navbar Pelanggan, NotificationBell, & Dialog/Toast UI (DialogContext)
│   ├── src/context/          # State autentikasi JWT (AuthContext), DialogContext, & RouterContext
│   ├── src/pages/            # Storefront, Katalog, Keranjang+GPS, Pusat Notifikasi, Portal Admin Left Sidebar, & Portal Kurir
│   ├── src/services/         # Klien HTTP API (/src/services/api.js)
│   └── src/utils/            # Utilitas cetak nota & pelaporan
├── PRD_APOTEK_HADINATA.md    # Product Requirement Document tersinkron
├── LAPORAN_CAPSTONE_BAB_1_4_FULL.md             # Ekspor teks penuh Laporan Capstone Bab I–IV (dari .docx terbaru)
├── RINGKASAN_LENGKAP_PROYEK_APOTEK_HADINATA.md  # Ringkasan lengkap siap diskusi AI (sistem, arsitektur, DB, API, sidang)
└── README.md                 # Panduan proyek
```

---

## Fitur Utama Sistem

1. **Autentikasi 3 Peran & Keamanan Akun:**
   - **Pelanggan (`user`):** Registrasi dengan verifikasi **OTP WhatsApp 6 digit** (berlaku 5 menit, maks 3×/jam), login via email atau nomor WhatsApp (lockout 5 menit jika 5× salah), lupa & reset kata sandi via OTP WhatsApp (berlaku 15 menit, maks 3×/jam), kelola profil & maksimal **5 alamat** Sampit radius `25 km`.
   - **Admin (`admin`, akun tunggal):** Login portal khusus (lockout 15 menit jika 5× salah), tanpa lupa sandi/ubah profil mandiri.
   - **Kurir Internal (`kurir`):** Akun, plat motor (`license_plate`), dan reset kata sandi dikelola oleh Admin (lockout 15 menit jika 5× salah).
2. **Katalog Obat Non-Resep, FEFO & Karantina 30 Hari:**
   - Etalase publik hanya menampilkan obat non-resep aktif dengan sisa masa kedaluwarsa **lebih dari 30 hari** (`expiryHelper`).
   - Tab pemantauan kedaluwarsa Admin membagi risiko **Merah (Sudah ED)**, **Oranye (Karantina 1–30 hari)**, dan **Kuning (Waspada 31–90 hari)** dilengkapi **Tarik Kloter** serta **Cetak Daftar Penarikan**.
3. **Checkout Online, Midtrans (30 Menit) & COD (Maks. Rp 200.000):**
   - Keranjang dibatasi **maksimal 10 unit per jenis obat** dengan pengecekan stok aman FEFO real-time.
   - Persetujuan anti-retur & anti-pembatalan setelah lunas/ACC; pelepasan otomatis stok pesanan Midtrans melewati batas 30 menit.
4. **Pengantaran Shift 1/2 Sampit & Bukti Antar Kurir:**
   - Jadwal **Shift 1 (`07.00–11.00 WIB`)** dan **Shift 2 (`13.00–16.30 WIB`, batas terima pesanan online `07.00–16.00 WIB`)** dengan kuota bawaan **10 pesanan/shift**, pemicu cepat **5 paket** atau tunggu **30 menit** / tutup shift, serta urutan rute terdekat (`route_order`) terhubung ke Google Maps.
   - Sakelar kurir 3 status (`Belum Siap` / `Sudah di Apotek` / `Sedang di Jalan`), unggah **foto bukti serah terima** + nama penerima + pengiriman nota WhatsApp otomatis (via Fonnte API bila `FONNTE_TOKEN` terisi, atau simulasi lokal Rp 0 bila kosong), serta **konfirmasi paket gagal kembali oleh Admin** sebelum restok FEFO.
5. **Konsultasi Live Chat, Panel Admin Sidebar & Pusat Notifikasi Penuh (`/notifications`):**
   - Pesan sambutan otomatis jam layanan (`07.00–21.00 WIB`), balas chat & tombol **Akhiri Sesi** oleh Admin (menghapus bersih percakapan).
   - **Panel Admin berbasis Left Sidebar** responsif dengan pengelompokan `OPERASIONAL` dan `SISTEM`, serta seluruh dialog/konfirmasi & toast menggunakan modal modern (`DialogContext`).
   - **Halaman Penuh Pusat Notifikasi (`/notifications`)** terintegrasi di Portal Pelanggan, Admin, dan Kurir dengan filter kategori/status, pencarian, **Tandai Semua Dibaca**, **Hapus Satu**, dan **Hapus Semua Notifikasi** (dilengkapi dialog konfirmasi).
6. **Keamanan Webhook & API:**
   - Middleware RBAC `authenticateToken`, `isAdmin`, `isCourier`, rate limiter per-IP, dan **validasi wajib `signature_key` SHA-512** pada `POST /api/webhooks/midtrans`.

---

## Panduan Menjalankan Proyek

Pastikan **Node.js (v18+)** dan **MySQL Server** aktif.

### 1. Backend API
```bash
cd backend
npm install
cp .env.example .env
# Atur DB_USERNAME, DB_PASSWORD, DB_NAME, JWT_SECRET, Midtrans keys (opsional: FONNTE_TOKEN)

npm run db:create
npm run db:migrate
npm run db:seed

# Jalankan unit test (tanpa DB) atau full test suite
node --test tests/waveAndRules.unit.test.js
npm test

npm run dev
```

### 2. Frontend Web
```bash
cd frontend
npm install
npm run dev
```

---

## Akun Demo Siap Pakai (`npm run db:seed`)

| Peran Sistem | URL Login Portal | Email Login | Password | Hak Akses Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Admin Apotek** | `http://localhost:5173/admin/login` | `admin@apotekhadinata.com` | `password123` | Dashboard online auto-refresh 1m (Left Sidebar), katalog non-resep & stok FEFO, penarikan ED, ACC Shift 1/2, konfirmasi paket gagal kembali, kelola akun Kurir & blokir COD Pelanggan, riwayat aktivitas, balas & akhiri konsultasi chat, Pusat Notifikasi |
| **Pelanggan** | `http://localhost:5173/login` | `budi@gmail.com` | `password123` | Etalase & katalog non-resep, keranjang maks 10/item, checkout radius 25 km (Midtrans/COD maks Rp 200.000), pantau status & foto bukti antar, chat Admin, Pusat Notifikasi penuh |
| **Kurir Internal** | `http://localhost:5173/kurir/login` | `kurir@apotekhadinata.com` | `password123` | Status Belum Siap / Sudah di Apotek / Sedang di Jalan, ambil tugas Shift & rute terdekat Google Maps, upload foto bukti terima/gagal, pelunasan COD, Pusat Notifikasi |
