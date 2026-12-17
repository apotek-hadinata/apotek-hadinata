# 📊 Dokumentasi Komprehensif Activity Diagram & Proses Bisnis Apotek Hadinata (Update 2026)

Dokumen ini memuat **spesifikasi lengkap dan kritis alur bisnis (Activity Diagrams)** Sistem Informasi Apotek Hadinata Digital (Sampit, Kalimantan Tengah). Dokumentasi ini dirancang agar **100% sinkron** dengan:
1. **Kode Implementasi Frontend & Backend** (`RouterContext.jsx`, `deliveryWaveService.js`, `fefoRestock.js`, `checkoutController.js`, `shippingController.js`).
2. **20 Tabel Relasional pada ERD MySQL** (`USE_CASE_APOTEK_HADINATA.drawio` & `ACTIVITY_DIAGRAMS_APOTEK_HADINATA.drawio`).
3. **Draft Laporan Capstone Bab 2** (`2.2.1 Use Case Diagram` dan `2.2.2.1 s/d 2.2.2.20 Activity Diagram`).

---

## Daftar Isi
1. [Peta Arsitektur Global & Batasan Ruang Lingkup](#1-peta-arsitektur-global--batasan-ruang-lingkup)
2. [Matriks Ketertelusuran 20 Tabel ERD](#2-matriks-ketertelusuran-20-tabel-erd)
3. [Bagian A: Activity Diagram Sisi Pelanggan (Customer)](#3-bagian-a-activity-diagram-sisi-pelanggan-customer)
   - [AD-P01: Registrasi Akun Pelanggan (Verifikasi OTP WhatsApp)](#ad-p01-registrasi-akun-pelanggan-verifikasi-otp-whatsapp)
   - [AD-P02: Login Pelanggan & Pengalihan Cerdas](#ad-p02-login-pelanggan--pengalihan-cerdas)
   - [AD-P03: Lupa & Reset Kata Sandi](#ad-p03-lupa--reset-kata-sandi)
   - [AD-P04: Kelola Profil, Buku Alamat Sampit & Keluar Akun](#ad-p04-kelola-profil-buku-alamat-sampit--keluar-akun)
   - [AD-P05: Pencarian Obat Non-Resep](#ad-p05-pencarian-obat-non-resep)
   - [AD-P06: Kelola Keranjang Belanja](#ad-p06-kelola-keranjang-belanja)
   - [AD-P07: Pemesanan Obat (Checkout, Ongkir Sampit & Ketentuan Anti-Retur)](#ad-p07-pemesanan-obat-checkout-ongkir-sampit--ketentuan-anti-retur)
   - [AD-P08: Pembayaran Non-Tunai Midtrans (Batas 30 Menit)](#ad-p08-pembayaran-non-tunai-midtrans-batas-30-menit)
   - [AD-P09: Pantau Status Pesanan & Kunci Anti-Pembatalan](#ad-p09-pantau-status-pesanan--kunci-anti-pembatalan)
   - [AD-P10: Konsultasi Obat dengan Admin (Obrolan Teks)](#ad-p10-konsultasi-obat-dengan-admin-obrolan-teks)
4. [Bagian B: Activity Diagram Sisi Admin](#4-bagian-b-activity-diagram-sisi-admin)
   - [AD-A01: Login & Logout Admin Apotek](#ad-a01-login--logout-admin-apotek)
   - [AD-A02: Dashboard Operasional & Finansial Online](#ad-a02-dashboard-operasional--finansial-online)
   - [AD-A03: ACC Pesanan Online & Jadwal Shift 1/2](#ad-a03-acc-pesanan-online--jadwal-shift-12)
   - [AD-A04: Kelola Data Obat Non-Resep & Foto](#ad-a04-kelola-data-obat-non-resep--foto)
   - [AD-A05: Kelola Stok Kloter FEFO (First-Expired, First-Out)](#ad-a05-kelola-stok-kloter-fefo-first-expired-first-out)
   - [AD-A06: Tab Inventory Kadaluwarsa (Monitoring ED)](#ad-a06-tab-inventory-kadaluwarsa-monitoring-ed)
   - [AD-A07: Kelola Akun Kurir Internal](#ad-a07-kelola-akun-kurir-internal)
   - [AD-A08: Pengaturan Operasional Toko, Status Pelanggan & Riwayat Aktivitas](#ad-a08-pengaturan-operasional-toko-status-pelanggan--riwayat-aktivitas)
5. [Bagian C: Activity Diagram Sisi Kurir Internal (Kurir)](#5-bagian-c-activity-diagram-sisi-kurir-internal-kurir)
   - [AD-K01: Login Portal Kurir, Sakelar Kesiapan & Keluar Akun](#ad-k01-login-portal-kurir-sakelar-kesiapan--keluar-akun)
   - [AD-K02: Ambil Tugas Pengantaran & Rute Terdekat](#ad-k02-ambil-tugas-pengantaran--rute-terdekat)
   - [AD-K03: Eksekusi Pengantaran, Pelunasan COD & Penanganan Gagal Kirim](#ad-k03-eksekusi-pengantaran-pelunasan-cod--penanganan-gagal-kirim)

---

## 1. Peta Arsitektur Global & Batasan Ruang Lingkup

```mermaid
flowchart TD
    subgraph TOKO_FISIK["Ruang Lingkup Eksternal (Gerai Fisik)"]
        POS["Kasir Toko Fisik (iPos 4.0 Standalone)"]
        WalkIn["Pelanggan Beli Langsung (Offline Walk-In)"]
        WalkIn --> POS
        POS -. "Alokasi Stok Online Terpisah per Kloter" .-> FEFO_Store["Rak Obat Apotek"]
    end

    subgraph SISTEM_DIGITAL["Sistem Digital Apotek Hadinata (Scope Capstone)"]
        Pelanggan(["Pelanggan Online"]) --> Ktg["Katalog Online (Non-Resep Aktif & ED > 30 Hari)"]
        Ktg --> Cart["Keranjang Belanja (Maks 10 Unit per Obat)"]
        Cart --> Chk["Checkout Buka 07.00-16.00 + Pin Sampit + Plafon COD Rp 200rb + Anti-Retur"]
        Chk --> PayBranch{"Pilihan Pembayaran?"}
        
        PayBranch -- "Non-Tunai (Midtrans)" --> MidtransFlow["Tahan Stok Sementara 30 Menit"]
        MidtransFlow --> MidtransCheck{"Bayar <= 30 Menit?"}
        MidtransCheck -- "Ya (Lunas)" --> StatusPaid["Lunas (Kunci Batal Sepihak)"]
        MidtransCheck -- "Lewat 30 Menit / Batal" --> StatusExpired["Kedaluwarsa + Stok & Kuota Shift Dilepas"]
        
        PayBranch -- "Tunai di Tempat (COD Murni)" --> CodFlow["Potong Stok FEFO Langsung (Menunggu Konfirmasi)"]
        
        StatusPaid --> AdminACC["Admin ACC & Siapkan (processing)<br>(Terkunci Bila Belum Ada Kurir Standby)"]
        CodFlow --> AdminACC
        
        AdminACC --> AdminReady["Admin Selesai Kemas -> Klik 'Siap Diantar' (ready_to_ship)"]
        AdminReady --> ShiftEngine["Penjadwalan Shift (Shift 1: 07.00-11.00 | Shift 2: 13.00-16.30, Maks 10/Shift)<br>+ Rute Jalan Nyata OSRM & Urut Terdekat"]
        ShiftEngine --> WaveTrigger{"Pemicu Berangkat Tercapai?<br>(5 Paket / Tunggu 30 Menit / Shift Tutup)"}
        
        WaveTrigger -- "Ya" --> KurirStandby{"Ada Kurir 'Standby di Apotek'?"}
        KurirStandby -- "Tidak" --> WaitKurir["Tugas Antar: Menunggu Kurir Standby"]
        KurirStandby -- "Ya" --> WaveReady["Paket Siap Antar -> Kurir Ambil Satuan / Kloter (Sedang di Jalan)"]
        
        WaveReady --> DeliveryRun{"Hasil Pengantaran Kurir"}
        DeliveryRun -- "Berhasil (+ Foto POD)" --> CompleteOrder["Pesanan Selesai + Status 'Kembali ke Apotek' -> Kurir Klik 'Sudah Tiba di Apotek'"]
        DeliveryRun -- "Gagal Antar" --> GagalBranch{"Jenis Pembayaran?"}
        GagalBranch -- "COD" --> ReturnCOD["Bawa Paket Utuh ke Apotek -> Admin Konfirmasi Pulihkan Stok FEFO"]
        GagalBranch -- "Midtrans Lunas" --> TitipApotek["Titipkan Paket Aman di Meja Apotek + Kabar WhatsApp Pelanggan"]
    end
```

### Batasan Ruang Lingkup Utama:
1. **Tidak Ada Modul Kasir Offline di Web:** Gerai fisik Apotek Hadinata menggunakan software kasir pihak ketiga (`iPos 4.0`) dengan alokasi stok yang dipisahkan dari stok jual online.
2. **Khusus Obat Non-Resep & Aman ED > 30 Hari:** Obat keras / resep dokter tidak dilayani checkout online demi mematuhi regulasi BPOM (hanya dilayani di gerai fisik dengan resep asli), dan kloter obat berumur $\le$ 30 hari otomatis dikarantina dari katalog online.
3. **Kebijakan Pembatalan & Anti-Retur:** Pesanan yang sudah lunas (`Midtrans`) atau sudah disetujui/dikemas apotek **tidak dapat dibatalkan sepihak**, dan tidak menerima pengembalian obat (retur) setelah serah terima fisik.
4. **Akun Admin Tunggal & Kurir Internal:** Portal Admin dipegang oleh 1 akun tunggal Admin (dilengkapi modal Profil & Ubah Kata Sandi yang seragam lintas peran, serta pemulihan sandi Admin), sedangkan pengantaran di Sampit (radius $\le$ 25 km via rute jalan OSRM / fallback Haversine, Kecamatan Baamang & Mentawa Baru Ketapang) dijalankan oleh kurir motor internal apotek (mendukung multi-kurir ambil satuan/kloter atomik).

---

## 2. Matriks Ketertelusuran 20 Tabel ERD

| No | Tabel ERD | Model Backend | Peran Fungsional & Keterlibatan Bisnis |
|:---:|:---|:---|:---|
| 1 | `users` | `User` | Autentikasi 3 Role (`admin`, `user`, `kurir`) & status kehadiran `courier_status` (`offline`, `available`, `on_delivery`). |
| 2 | `password_reset_tokens` | `PasswordResetToken` | Token OTP reset kata sandi unik (6 digit), berbatas waktu 15 menit & sekali pakai. |
| 3 | `customer_addresses` | `CustomerAddress` | Buku alamat pelanggan Sampit lengkap dengan koordinat latitude & longitude. |
| 4 | `categories` | `Category` | Master kategori obat non-resep (Flu & Batuk, Vitamin, P3K, dll.). |
| 5 | `medicines` | `Medicine` | Master katalog produk obat non-resep aktif, SKU, harga, dan foto. |
| 6 | `medicine_batches` | `MedicineBatch` | Multi-kloter stok per obat (`batch_number`, `expiry_date`, `stock`, `reserved_stock`). |
| 7 | `stock_logs` | `StockLog` | Buku besar audit mutasi stok (`stock_in`, `sale`, `reserve`, `release`, `restock`, `expired`). |
| 8 | `cart_items` | `CartItem` | Keranjang belanja sementara pelanggan sebelum checkout. |
| 9 | `orders` | `Order` | Header transaksi pemesanan online, `order_code` unik (`HDN-YYMMDD-0001`), status order (*state machine*), dan `payment_deadline`. |
| 10 | `order_items` | `OrderItem` | Baris rincian obat, kuantitas, harga beli, dan subtotal per pesanan. |
| 11 | `order_item_batches` | `OrderItemBatch` | Jejak rinci pemotongan/reservasi stok per kloter batch FEFO untuk keperluan audit dan restok. |
| 12 | `payments` | `Payment` | Rincian transaksi bayar (`MIDTRANS`, `QRIS`, atau `COD`), snap token, `transaction_reference`, dan tanggal lunas. |
| 13 | `shippings` | `Shipping` | Penugasan kurir, status kirim, koordinat, jarak km, dan nomor urut `route_order` (nomor HP kurir disembunyikan dari respons pelanggan). |
| 14 | `delivery_batches` | `DeliveryBatch` | Gelombang pengiriman Shift 1 / Shift 2 (`wave_number`, `capacity: 10`, `dispatch_trigger`, `status`). |
| 15 | `order_status_history` | `OrderStatusHistory` | Jejak audit riwayat perubahan status pesanan secara kronologis. |
| 16 | `chat_rooms` | `ChatRoom` | Ruang percakapan konsultasi obat antara pelanggan dengan Admin. |
| 17 | `chat_messages` | `ChatMessage` | Isi pesan chat teks dan penanda `is_read`. |
| 18 | `notifications` | `Notification` | Notifikasi real-time untuk order (format `HDN-YYMMDD-0001` termasuk normalisasi notifikasi lama), kedaluwarsa, chat, dan gelombang kurir. |
| 19 | `system_settings` | `SystemSetting` | Konfigurasi dinamis kuota shift, jam operasional Sampit, dan tarif ongkir. |
| 20 | `activity_logs` | `ActivityLog` | Audit log seluruh aksi staf admin (login, ubah stok, tolak order, ubah setting). |

---

## 3. Bagian A: Activity Diagram Sisi Pelanggan (Customer)

---

### AD-P01: Registrasi Akun Pelanggan (Verifikasi OTP WhatsApp)
* **Aktor:** Pelanggan, Sistem Apotek (Antarmuka & Layanan Pengolahan), Layanan Pesan WhatsApp.
* **Tujuan:** Mendaftarkan akun baru khusus pelanggan dengan verifikasi kepemilikan nomor WhatsApp asli guna mencegah pesanan fiktif, menyeragamkan format nomor WhatsApp agar tidak dapat didaftarkan ganda dengan format berbeda, serta langsung masuk ke etalase toko setelah verifikasi berhasil.

#### Tabel Standar Validasi Input Form Pendaftaran
| Kolom Input | Batas Panjang | Aturan Validasi | Pesan Peringatan Jika Melanggar |
| :--- | :--- | :--- | :--- |
| **Nama Lengkap** | 3 – 60 karakter | Huruf A–Z, spasi, titik (`.`), petik (`'`). **Tanpa angka**. | *"Nama hanya boleh berisi huruf dan tanda baca nama (3–60 karakter)."* |
| **Alamat Email** | 6 – 100 karakter | Format alamat email yang sah dan belum terdaftar. | *"Format alamat email tidak valid."* |
| **No. WhatsApp** | 10 – 13 digit | Nomor seluler Indonesia aktif berawalan `08` atau `+628`, diseragamkan otomatis ke format baku (`628...`) agar satu nomor tidak bisa mendaftar ganda dengan format berbeda (`08...` vs `+628...`). | *"Masukkan nomor WhatsApp seluler Indonesia yang valid (10–13 digit)."* |
| **Kata Sandi** | 8 – 32 karakter | Kombinasi minimal 1 huruf dan 1 angka. | *"Kata sandi harus 8–32 karakter dan mengandung kombinasi huruf serta angka."* |
| **Konfirmasi Sandi** | Identik | Harus sama persis dengan isi kolom kata sandi. | *"Konfirmasi kata sandi tidak cocok."* |

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenReg["Pelanggan Membuka Halaman Pendaftaran Akun"]
    OpenReg --> InputForm["Mengisi Nama Lengkap, Email, No. WhatsApp, Kata Sandi, dan Konfirmasi Sandi"]
    InputForm --> ClickReg["Menekan Tombol 'Daftar Akun'"]
    
    ClickReg --> ValFormat{"Apakah Format Seluruh Kolom Pendaftaran Valid?"}
    ValFormat -- "Tidak Valid" --> ShowFormatErr["Tampilkan Peringatan Validasi Pada Kolom Terkait"]
    ShowFormatErr --> InputForm
    
    ValFormat -- "Valid" --> CheckDup{"Seragamkan Format No. WA & Cek<br>Apakah Email atau No. WhatsApp Sudah Terdaftar?"}
    CheckDup -- "Sudah Terdaftar" --> ShowDupErr["Tampilkan Peringatan: Email atau No. WhatsApp Sudah Digunakan"]
    ShowDupErr --> InputForm
    
    CheckDup -- "Belum Terdaftar" --> CheckRegQuota{"Apakah Permintaan Kirim OTP <= 3 Kali dalam 1 Jam?"}
    CheckRegQuota -- "Melebihi Batas" --> ErrRegQuota["Tampilkan Pesan: Batas Kirim OTP Tercapai, Coba Lagi 1 Jam Lagi"]
    ErrRegQuota --> InputForm
    
    CheckRegQuota -- "Aman" --> GenOTP["Sistem Membuat 6 Digit Kode OTP Baru Berlaku 5 Menit<br>(Kode OTP Sebelumnya Otomatis Hangus)"]
    GenOTP --> SendWA["Sistem Mengirimkan Kode OTP ke WhatsApp Pelanggan"]
    SendWA --> ShowOTP["Tampilkan Layar Input OTP dengan Hitung Mundur 60 Detik"]
    
    ShowOTP --> UserOpt{"Tindakan Pelanggan di Layar OTP?"}
    UserOpt -- "Ubah Nomor Telepon" --> InputForm
    UserOpt -- "Kirim Ulang OTP (Setelah 60 Detik)" --> CheckRegQuota
    
    UserOpt -- "Masukkan 6 Digit Kode OTP" --> CheckOTP{"Apakah Kode OTP Cocok dan Belum Melewati 5 Menit?"}
    CheckOTP -- "Salah / Kedaluwarsa" --> FailCount{"Apakah Kesalahan Input OTP >= 3 Kali?"}
    FailCount -- "Ya" --> BurnOTP["Hanguskan Kode OTP Saat Ini, Wajib Minta Kode Baru"]
    BurnOTP --> ShowOTP
    FailCount -- "Belum" --> ShowOTPErr["Tampilkan Pesan: Kode OTP Tidak Sesuai atau Kedaluwarsa"]
    ShowOTPErr --> ShowOTP
    
    CheckOTP -- "Cocok & Sah" --> SaveUser["Sistem Memverifikasi OTP Wajib di Server & Menyimpan Akun Baru Pelanggan"]
    SaveUser --> AutoLogin["Sistem Mengaktifkan Sesi Masuk Otomatis untuk Pelanggan"]
    AutoLogin --> RedirectHome["Mengarahkan Pelanggan Langsung ke Beranda Etalase Obat"]
    RedirectHome --> End(["Selesai"])
```

---

### AD-P02: Login Pelanggan & Pengalihan Cerdas
* **Aktor:** Pelanggan, Sistem Apotek (Antarmuka & Layanan Autentikasi).
* **Tujuan:** Memverifikasi identitas pelanggan menggunakan **Email atau Nomor WhatsApp**, melindungi akun dari percobaan masuk paksa serta menjaga kerahasiaan status akun sebelum kata sandi cocok, menggabungkan keranjang belanja sebelum masuk dengan cek stok kedaluwarsa (FEFO), lalu mengarahkan kembali ke halaman obat yang sedang dilihat sebelumnya.

```mermaid
flowchart TD
    Start(["Mulai"]) --> CheckOrigin{"Apakah Pelanggan Datang dari Halaman Detail Obat Tertentu?"}
    CheckOrigin -- "Ya" --> SaveReturn["Simpan Halaman Obat Tujuan Sebagai Alamat Kembali"]
    CheckOrigin -- "Tidak" --> DefaultReturn["Tetapkan Beranda Etalase Sebagai Alamat Kembali"]
    
    SaveReturn & DefaultReturn --> OpenLogin["Pelanggan Membuka Halaman Masuk"]
    OpenLogin --> InputCreds["Memasukkan Email atau No. WhatsApp Beserta Kata Sandi"]
    InputCreds --> SelectRemember["Opsional: Memilih Opsi 'Ingat Saya' untuk Sesi 30 Hari"]
    SelectRemember --> ClickLogin["Menekan Tombol 'Masuk'"]
    
    ClickLogin --> CheckLock{"Apakah Salah Kata Sandi Mencapai 5 Kali Berturut-turut?"}
    CheckLock -- "Ya (Terkunci)" --> ShowLock["Tampilkan Peringatan: Akses Dikunci Sementara Selama 5 Menit"]
    ShowLock --> OpenLogin
    
    CheckLock -- "Belum" --> FindUser{"Apakah Akun dengan Email atau No. WhatsApp Ditemukan?"}
    FindUser -- "Tidak Ditemukan" --> CountFail1["Catat Percobaan Gagal (+1)"]
    CountFail1 --> ErrCreds["Tampilkan Pesan: Email/No. WhatsApp atau Kata Sandi Tidak Sesuai"]
    ErrCreds --> OpenLogin
    
    FindUser -- "Ditemukan" --> CheckPass{"Apakah Kata Sandi Cocok?"}
    CheckPass -- "Tidak Cocok" --> CountFail2["Catat Percobaan Gagal (+1) & Evaluasi Batas 5 Kali"]
    CountFail2 --> ErrCreds
    
    CheckPass -- "Cocok" --> CheckActive{"Apakah Status Akun Pelanggan Aktif?"}
    CheckActive -- "Dinonaktifkan" --> ErrDisabled["Tampilkan Pesan: Akun Dinonaktifkan oleh Administrator Apotek"]
    ErrDisabled --> OpenLogin
    
    CheckActive -- "Aktif" --> CheckRole{"Apakah Peran Akun Adalah Pelanggan?"}
    CheckRole -- "Bukan (Admin / Kurir)" --> RejectRole["Tolak Masuk: Silakan Masuk Melalui Portal Khusus Admin atau Kurir"]
    RejectRole --> OpenLogin
    
    CheckRole -- "Ya (Pelanggan)" --> MergeCart["Gabungkan Item Keranjang Belanja Sebelum Masuk ke Akun Pelanggan"]
    MergeCart --> CheckFEFO["Periksa Ulang Ketersediaan Stok dan Masa Kedaluwarsa (FEFO) di Keranjang"]
    CheckFEFO --> ActivateSession["Reset Hitungan Gagal ke 0 & Aktifkan Sesi Masuk<br>(24 Jam atau 30 Hari jika 'Ingat Saya' Dipilih)"]
    
    ActivateSession --> HasReturn{"Apakah Ada Halaman Obat Sebelumnya?"}
    HasReturn -- "Ada" --> GoMedicine["Arahkan Kembali ke Halaman Detail Obat Terakhir"]
    HasReturn -- "Tidak Ada" --> GoHome["Arahkan ke Beranda Etalase Apotek"]
    
    GoMedicine & GoHome --> End(["Selesai"])
```

---

### AD-P03: Lupa & Reset Kata Sandi
* **Aktor:** Pelanggan, Sistem Apotek, Layanan Pesan WhatsApp.
* **Tujuan:** Memulihkan akses akun pelanggan aktif yang lupa kata sandi melalui verifikasi 6 digit OTP WhatsApp dengan validasi format nomor di awal, pembatasan permintaan 3 kali per jam, validasi kekuatan kata sandi baru, pencegahan penggunaan ulang kata sandi lama, serta pembukaan kembali kunci salah masuk.

```mermaid
flowchart TD
    Start(["Mulai"]) --> ClickForgot["Pelanggan Menekan Tautan 'Lupa Kata Sandi?'"]
    ClickForgot --> InputWA["Memasukkan Nomor WhatsApp Terdaftar"]
    InputWA --> SubmitReq["Menekan Tombol 'Kirim Kode OTP'"]
    
    SubmitReq --> ValWAFormat{"Apakah Format No. WhatsApp Valid?<br>(10-13 Digit, Awalan 08 / +628)"}
    ValWAFormat -- "Tidak Valid" --> ErrWAFormat["Tampilkan Peringatan: Masukkan Nomor WhatsApp yang Valid"]
    ErrWAFormat --> InputWA
    
    ValWAFormat -- "Valid" --> CheckQuota{"Apakah Permintaan Pemulihan <= 3 Kali dalam 1 Jam?"}
    CheckQuota -- "Melebihi Batas" --> ErrQuota["Tampilkan Pesan: Batas Permintaan Tercapai, Coba Lagi 1 Jam Lagi"]
    ErrQuota --> InputWA
    
    CheckQuota -- "Aman" --> CheckWA{"Seragamkan Format No. WA & Cek Apakah Terdaftar<br>Sebagai Akun Pelanggan Aktif?"}
    CheckWA -- "Tidak Terdaftar / Bukan Pelanggan / Nonaktif" --> NeutralMsg["Tampilkan Pesan Netral: Jika Nomor Terdaftar, Kode OTP Pemulihan Telah Dikirim"]
    NeutralMsg --> EndNeutral(["Selesai"])
    
    CheckWA -- "Terdaftar & Aktif" --> SendOTPWA["Sistem Membuat 6 Digit Kode OTP Baru Berlaku 15 Menit<br>(Kode OTP Lama Otomatis Hangus) & Mengirim ke WhatsApp"]
    SendOTPWA --> ShowOTPForm["Tampilkan Layar Input OTP dengan Hitung Mundur 60 Detik"]
    
    ShowOTPForm --> UserAction{"Tindakan Pelanggan di Layar OTP?"}
    UserAction -- "Kirim Ulang OTP (Setelah 60 Detik)" --> CheckQuota
    UserAction -- "Masukkan 6 Digit Kode OTP" --> ValOTP{"Apakah Kode OTP Cocok dan Belum Melewati 15 Menit?"}
    
    ValOTP -- "Salah / Kedaluwarsa" --> CountFail{"Apakah Kesalahan Input OTP >= 3 Kali?"}
    CountFail -- "Ya" --> BurnOTP["Hanguskan Kode OTP, Wajib Ajukan Pemulihan Ulang"]
    BurnOTP --> InputWA
    CountFail -- "Belum" --> ErrOTP["Tampilkan Pesan: Kode OTP Tidak Sesuai atau Kedaluwarsa"]
    ErrOTP --> ShowOTPForm
    
    ValOTP -- "OTP Sah" --> InputNewPass["Pelanggan Memasukkan Kata Sandi Baru dan Konfirmasi Sandi"]
    InputNewPass --> ValFormat{"Apakah Format Sandi 8-32 Karakter (Huruf & Angka)<br>dan Konfirmasi Sandi Cocok?"}
    ValFormat -- "Tidak Sesuai / Tidak Cocok" --> ErrFormat["Tampilkan Peringatan Format atau Konfirmasi Kata Sandi Tidak Cocok"]
    ErrFormat --> InputNewPass
    
    ValFormat -- "Sesuai & Cocok" --> CheckSamePass{"Apakah Kata Sandi Baru Sama dengan Kata Sandi Lama?"}
    CheckSamePass -- "Sama Persis" --> ErrSamePass["Tolak Pembaruan: Kata Sandi Baru Tidak Boleh Sama dengan Kata Sandi Lama"]
    ErrSamePass --> InputNewPass
    
    CheckSamePass -- "Berbeda" --> SaveNewPass["Sistem Menyimpan Kata Sandi Baru, Menghanguskan Kode OTP,<br>dan Mereset Kunci Percobaan Gagal Masuk"]
    SaveNewPass --> RedirectToLogin["Arahkan Pelanggan ke Halaman Masuk dengan Pesan Berhasil"]
    RedirectToLogin --> End(["Selesai"])
```

---

### AD-P04: Kelola Profil, Buku Alamat Sampit & Keluar Akun
* **Aktor:** Pelanggan, Sistem Apotek, Layanan Peta Wilayah Sampit.
* **Tujuan:** Mengelola informasi diri pelanggan, memelihara hingga maksimal 5 alamat pengantaran akurat di wilayah darat Sampit (Kecamatan Baamang & Mentawa Baru Ketapang dalam radius $\le$ 25 km dari Apotek Hadinata), serta menutup sesi masuk akun secara aman.

#### Catatan Kebijakan Profil & Alamat:
1. **Email & No. WhatsApp Terkunci (Hanya Baca):** Alamat email dan nomor WhatsApp tidak dapat diubah mandiri di profil guna menjaga keamanan verifikasi OTP dan mencegah manipulasi sanksi blokir COD.
2. **Konsistensi Pesanan Berjalan (Snapshot):** Perubahan atau penghapusan alamat pada Buku Alamat tidak memengaruhi pesanan aktif yang sedang diproses atau sedang diantar (alamat pada pesanan aktif tetap terkunci).

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenMenu["Pelanggan Membuka Menu Profil & Pengaturan Akun"]
    OpenMenu --> ChooseMenu{"Pilihan Aktivitas Pelanggan?"}
    
    %% CABANG 1: UBAH DATA DIRI
    ChooseMenu -- "Ubah Data Diri" --> ProfileOpt{"Pilih Data yang Diubah?"}
    
    ProfileOpt -- "Ubah Nama Lengkap" --> EditName["Memasukkan Nama Lengkap Baru (Tanpa Perlu Sandi Lama)"]
    EditName --> ValName{"Apakah Format Nama 3-60 Huruf Tanpa Angka?"}
    ValName -- "Tidak Sesuai" --> ErrName["Tampilkan Peringatan Format Nama Tidak Valid"]
    ErrName --> EditName
    ValName -- "Sesuai" --> SaveName["Sistem Menyimpan Pembaruan Nama Pelanggan"]
    SaveName --> DoneProfile(["Selesai"])
    
    ProfileOpt -- "Ganti Kata Sandi" --> ChoicePass{"Apakah Pelanggan Ingat Kata Sandi Lama?"}
    ChoicePass -- "Lupa -> Klik 'Lupa Kata Sandi Lama?'" --> RedirectReset["Arahkan ke Alur Pemulihan OTP WhatsApp (AD-P03)"]
    RedirectReset --> DoneProfile
    
    ChoicePass -- "Ingat" --> InputPassForm["Memasukkan Kata Sandi Lama, Kata Sandi Baru, dan Konfirmasi"]
    InputPassForm --> CheckOldPass{"Apakah Kata Sandi Lama Cocok?"}
    CheckOldPass -- "Tidak Cocok" --> ErrOldPass["Tampilkan Pesan: Kata Sandi Lama Tidak Sesuai"]
    ErrOldPass --> InputPassForm
    
    CheckOldPass -- "Cocok" --> ValNewPass{"Apakah Sandi Baru 8-32 Karakter (Huruf & Angka),<br>Konfirmasi Cocok, & Berbeda dari Sandi Lama?"}
    ValNewPass -- "Tidak Memenuhi" --> ErrNewPass["Tampilkan Peringatan Aturan Kata Sandi Baru"]
    ErrNewPass --> InputPassForm
    ValNewPass -- "Memenuhi" --> SaveNewPass["Sistem Menyimpan Kata Sandi Baru Pelanggan"]
    SaveNewPass --> DoneProfile
    
    %% CABANG 2: KELOLA BUKU ALAMAT SAMPIT
    ChooseMenu -- "Kelola Buku Alamat" --> ViewAddr["Sistem Menampilkan Daftar Alamat Tersimpan Milik Pelanggan"]
    ViewAddr --> AddrAct{"Tindakan pada Buku Alamat?"}
    
    AddrAct -- "Tambah Alamat Baru" --> CheckLimit{"Apakah Jumlah Alamat Tersimpan Sudah 5?"}
    CheckLimit -- "Ya (Penuh)" --> ErrLimit["Tampilkan Pesan: Maksimal 5 Alamat Tersimpan Tercapai"]
    ErrLimit --> ViewAddr
    
    CheckLimit -- "Belum (< 5)" --> FormAddr
    AddrAct -- "Ubah Alamat" --> EditAddrOpt{"Pilih Jenis Pembaruan?"}
    EditAddrOpt -- "Jadikan Alamat Utama Saja" --> SetMainOnly["Alihkan Penanda Utama ke Alamat Terpilih & Simpan"]
    SetMainOnly --> ViewAddr
    EditAddrOpt -- "Ubah Rincian / Titik Peta" --> FormAddr
    
    FormAddr["Mengisi & Memeriksa Kolom Wajib:<br>Simpan Sebagai (Rumah/Kantor), Nama & No. WA Penerima (10-13 Digit),<br>Kecamatan (Baamang / MB Ketapang), & Alamat Lengkap (Anti-Timpa Reverse-Geocode)"] --> ValReqAddr{"Apakah Seluruh Kolom Wajib Terisi Valid?"}
    ValReqAddr -- "Belum Lengkap / Format Salah" --> ErrReqAddr["Tampilkan Peringatan Lengkapi Data Alamat & Kontak Penerima"]
    ErrReqAddr --> FormAddr
    
    ValReqAddr -- "Valid" --> OpenMap["Buka Peta Interaktif Leaflet di Form Buku Alamat (GPS / Cari Jalan / Klik Pin)<br>+ Cek Jarak Rute OSRM (Tanpa Banner Ongkir; Ongkir Tampil di Checkout)"]
    OpenMap --> CheckRadius{"Apakah Jarak Rute Pin ke Apotek Hadinata <= 25 km<br>(Validasi UI & Server POST/PUT /addresses)?"}
    CheckRadius -- "Di Luar Jangkauan" --> ErrRadius["Tampilkan Peringatan Merah & Nonaktifkan Tombol Simpan (Server Tolak HTTP 400)"]
    ErrRadius --> OpenMap
    
    CheckRadius -- "Dalam Jangkauan" --> IsFirstAddr{"Apakah Ini Alamat Pertama Pelanggan (Saat Tambah Baru)?"}
    IsFirstAddr -- "Ya (Pertama)" --> SaveAsFirst["Otomatis Tetapkan Sebagai Alamat Utama & Simpan"]
    IsFirstAddr -- "Tidak" --> OptDefault{"Jadikan Sebagai Alamat Utama?"}
    OptDefault -- "Ya" --> SwitchDefault["Alihkan Penanda Utama ke Alamat Ini & Simpan"]
    OptDefault -- "Tidak" --> SaveNormal["Simpan Data Alamat"]
    SaveAsFirst & SwitchDefault & SaveNormal --> ViewAddr
    
    AddrAct -- "Hapus Alamat" --> ConfirmDel{"Konfirmasi Hapus Alamat Terpilih?"}
    ConfirmDel -- "Batal" --> ViewAddr
    ConfirmDel -- "Ya, Hapus" --> CheckOnlyOne{"Apakah Ini Satu-Satunya Alamat Tersimpan?"}
    CheckOnlyOne -- "Ya" --> ErrOnlyOne["Tolak Penghapusan: Minimal 1 Alamat Harus Tetap Tersimpan"]
    ErrOnlyOne --> ViewAddr
    
    CheckOnlyOne -- "Tidak (> 1 Alamat)" --> IsDefaultAddr{"Apakah Alamat yang Dihapus Adalah Alamat Utama?"}
    IsDefaultAddr -- "Ya" --> PromoteOther["Sistem Memindahkan Status Utama ke Alamat Tersisa Lalu Menghapus"]
    IsDefaultAddr -- "Tidak" --> RemoveAddr["Sistem Menghapus Alamat Terpilih"]
    PromoteOther & RemoveAddr --> ViewAddr
    
    AddrAct -- "Selesai Kelola Alamat" --> DoneAddr(["Selesai"])
    
    %% CABANG 3: KELUAR AKUN
    ChooseMenu -- "Keluar Akun (Logout)" --> ConfirmLogout{"Konfirmasi Keluar dari Akun?"}
    ConfirmLogout -- "Batal" --> OpenMenu
    ConfirmLogout -- "Ya, Keluar" --> ClearBrowser["Sistem Menghapus Sesi Masuk Pelanggan dari Peramban"]
    ClearBrowser --> BackToHome["Kembali ke Beranda Etalase Obat (Sebagai Tamu)"]
    BackToHome --> DoneLogout(["Selesai: Sesi Berakhir"])
```

---

### AD-P05: Pencarian Obat Non-Resep
* **Aktor:** Pelanggan, Sistem Antarmuka Apotek.
* **Tujuan:** Menemukan obat bebas (Lingkaran Hijau) dan obat bebas terbatas (Lingkaran Biru & peringatan P.No 1–6) berizin BPOM yang berstatus aktif berdasarkan nama produk, kandungan, atau keluhan; tetap menampilkan produk yang sedang habis stok dalam tampilan redup/abu-abu bertanda "Stok Habis"; mengedukasi soal layanan obat resep di gerai fisik bila pencarian kosong; serta menyediakan jalur konsultasi Admin apabila obat tidak ditemukan, stok habis, atau pelanggan merasa ragu.

```mermaid
flowchart TD
    Start(["Mulai"]) --> BukaKatalog["Pelanggan Membuka Halaman Katalog Obat"]
    BukaKatalog --> CariAtauFilter["Mengetik Nama Obat / Keluhan atau Membuka Tombol Filter<br>(Slide-over Drawer Desktop / Bottom Sheet Mobile: Kategori & Stok Tersedia)"]
    CariAtauFilter --> SaringAktif["Sistem Menyaring Hanya Obat Non-Resep Aktif<br>(Obat Bebas & Bebas Terbatas BPOM)"]
    
    SaringAktif --> CekED["Sistem Mengecualikan Kloter Kedaluwarsa, Karantina (<= 30 Hari),<br>dan Stok yang Sedang Ditahan Pesanan Lain"]
    CekED --> HitungStok["Sistem Menghitung Total Stok Siap Jual Online"]
    
    HitungStok --> CekAda{"Apakah Obat Ditemukan di Katalog?"}
    CekAda -- "Tidak Ditemukan" --> TampilKosong["Tampilkan Pesan Edukasi:<br>'Obat tidak ditemukan — Obat keras/resep dokter hanya dilayani<br>langsung di gerai fisik Apotek Hadinata dengan resep asli'"]
    TampilKosong --> AksiKosong{"Tindakan Pelanggan?"}
    AksiKosong -- "Klik 'Tanya Admin'" --> BukaChat
    AksiKosong -- "Cari Kata Kunci Lain" --> CariAtauFilter
    AksiKosong -- "Keluar / Tutup Pencarian" --> SelesaiInfo(["Selesai"])
    
    CekAda -- "Ditemukan" --> TampilKartu["Tampilkan Kartu Obat: Foto, Nama, Penanda Hijau/Biru BPOM, Harga, & Status Stok<br>(Jika Stok Siap Jual = 0, Tampilkan Kartu Berwarna Abu-Abu Bertanda 'Stok Habis')"]
    TampilKartu --> PilihObat["Pelanggan Membuka Halaman Rincian Obat"]
    BacaInfo["Membaca Komposisi, Aturan Pakai Berjenjang Usia, dan Peringatan Khusus (P.No 1-6)"]
    
    PilihObat --> BacaInfo
    BacaInfo --> CekStokRincian{"Apakah Stok Siap Jual Tersedia (> 0)?"}
    
    CekStokRincian -- "Habis (= 0)" --> TombolAbu["Tombol 'Tambah ke Keranjang' Dinonaktifkan (Abu-Abu Bertanda 'Stok Habis')"]
    TombolAbu --> AksiHabis{"Tindakan Pelanggan?"}
    AksiHabis -- "Tanya Admin (Cari Pengganti)" --> BukaChat
    AksiHabis -- "Kembali / Selesai Melihat" --> SelesaiInfo
    
    CekStokRincian -- "Tersedia (> 0)" --> AksiTersedia{"Tindakan Pelanggan?"}
    AksiTersedia -- "Ragu -> Klik 'Tanya Admin'" --> BukaChat["Sistem Membuka Ruang Konsultasi Live Chat dengan Admin (AD-P10)"]
    BukaChat --> SelesaiChat(["Selesai: Lanjut Konsultasi"])
    
    AksiTersedia -- "Hanya Melihat Informasi" --> SelesaiInfo
    AksiTersedia -- "Yakin -> Klik 'Tambah ke Keranjang'" --> KlikKeranjang["Menekan Tombol 'Tambah ke Keranjang'"]
    KlikKeranjang --> SelesaiKeranjang(["Selesai: Masuk Alur Keranjang (AD-P06)"])
```

---

### AD-P06: Kelola Keranjang Belanja
* **Aktor:** Pelanggan, Sistem Apotek.
* **Tujuan:** Mengelola daftar obat yang hendak dibeli (tambah item, ubah jumlah, dan hapus item) dengan batas pembelian wajar **maksimal 10 unit per jenis obat**, pemeriksaan ulang stok siap jual (ED > 30 hari & belum ditahan pesanan lain), pembaruan harga katalog terkini, penyesuaian otomatis jika stok berkurang, tombol kurang yang tidak menghapus item secara tidak sengaja, serta pengarah login otomatis bagi pelanggan tamu sebelum masuk proses pemesanan.

```mermaid
flowchart TD
    Start(["Mulai"]) --> TriggerCart{"Aktivitas Pelanggan?"}
    
    %% CABANG TAMBAH DARI ETALASE / RINCIAN
    TriggerCart -- "Tambah dari Etalase / Rincian" --> CheckStockAdd{"Apakah Total Gabungan (di Keranjang + Tambahan)<br><= Stok Siap Jual & <= 10 Unit per Obat?"}
    CheckStockAdd -- "Melebihi Stok / > 10 Unit" --> WarnAdd["Tampilkan Peringatan Batas Stok atau Batas Maksimal 10 Unit per Obat"]
    WarnAdd --> EndWarn(["Selesai"])
    
    CheckStockAdd -- "Memenuhi" --> SaveItem["Tambahkan Item atau Perbarui Jumlahnya di Keranjang & Perbarui Lencana Keranjang"]
    SaveItem --> NextAfterAdd{"Pilih Langkah Berikutnya?"}
    NextAfterAdd -- "Lanjut Cari Obat Lain" --> EndShop(["Selesai: Kembali ke Etalase"])
    NextAfterAdd -- "Buka Halaman Keranjang" --> OpenCart
    
    %% CABANG BUKA KERANJANG
    TriggerCart -- "Buka Halaman Keranjang" --> OpenCart["Sistem Membuka Halaman Keranjang Belanja"]
    OpenCart --> CheckEmpty{"Apakah Keranjang Kosong (0 Item)?"}
    CheckEmpty -- "Ya (Kosong)" --> ShowEmpty["Tampilkan Informasi Keranjang Kosong & Tombol Cari Obat"]
    ShowEmpty --> EndEmpty(["Selesai"])
    
    CheckEmpty -- "Ada Item" --> Revalidate["Sistem Memeriksa Ulang Seluruh Item:<br>1. Status Obat Masih Aktif<br>2. Stok Siap Jual (ED > 30 Hari & Belum Ditahan)<br>3. Hitung Ulang Subtotal dengan Harga Katalog Terbaru"]
    
    Revalidate --> CheckChanged{"Kondisi Ketersediaan Item?"}
    CheckChanged -- "Habis / Karantina ED / Nonaktif" --> MarkUnavail["Tandai Item Abu-Abu ('Tidak Tersedia') & Keluarkan dari Hitungan Checkout"]
    CheckChanged -- "Jumlah > Sisa Stok" --> ClampQty["Turunkan Otomatis Jumlah ke Sisa Stok Tersedia + Beri Pemberitahuan"]
    CheckChanged -- "Semua Aman" --> ShowItems["Tampilkan Daftar Item, Jumlah, Harga Terbaru, dan Subtotal"]
    MarkUnavail & ClampQty --> ShowItems
    
    ShowItems --> CartAction{"Tindakan Pelanggan di Keranjang?"}
    
    CartAction -- "Klik Tambah (+)" --> CheckMaxQty{"Apakah Jumlah Baru <= Stok Tersedia & <= 10 Unit?"}
    CheckMaxQty -- "Melebihi" --> WarnQty["Tampilkan Peringatan Batas Stok atau Maksimal 10 Unit per Obat"]
    WarnQty --> ShowItems
    CheckMaxQty -- "Memenuhi" --> UpdatePlus["Tambah Jumlah (+1) & Hitung Ulang Subtotal"]
    UpdatePlus --> ShowItems
    
    CartAction -- "Klik Kurang (-)" --> CheckIsOne{"Apakah Jumlah Saat Ini = 1?"}
    CheckIsOne -- "Ya (= 1)" --> DisableMinus["Tombol (-) Dinonaktifkan (Tidak Otomatis Menghapus Item)"]
    DisableMinus --> ShowItems
    CheckIsOne -- "Tidak (> 1)" --> UpdateMinus["Kurangi Jumlah (-1) & Hitung Ulang Subtotal"]
    UpdateMinus --> ShowItems
    
    CartAction -- "Klik Ikon Tempat Sampah" --> ConfirmDel{"Konfirmasi Hapus Item dari Keranjang?"}
    ConfirmDel -- "Batal" --> ShowItems
    ConfirmDel -- "Ya, Hapus" --> RemoveItem["Hapus Item dari Keranjang & Hitung Ulang Subtotal"]
    RemoveItem --> CheckEmpty
    
    CartAction -- "Kembali Belanja / Tutup Keranjang" --> EndShop
    
    CartAction -- "Klik Lanjut Pesan (Checkout)" --> HasValidItem{"Apakah Ada Minimal 1 Item Siap Jual yang Valid?"}
    HasValidItem -- "Tidak (Semua Habis / Nonaktif)" --> DisableCheckout["Tombol Pesan Dinonaktifkan: Arahkan Cari Obat Pengganti"]
    DisableCheckout --> ShowItems
    
    HasValidItem -- "Ada" --> CheckLoggedIn{"Apakah Pelanggan Sudah Masuk Akun?"}
    CheckLoggedIn -- "Belum (Masih Tamu)" --> GoLoginCart["Arahkan ke Halaman Masuk (AD-P02) untuk Gabungkan Keranjang Tamu"]
    GoLoginCart --> EndLogin(["Selesai: Lanjut Masuk Akun"])
    CheckLoggedIn -- "Sudah Masuk" --> GoCheckout(["Selesai: Masuk Proses Pemesanan (AD-P07)"])
```

---

### AD-P07: Pemesanan Obat (Checkout, Ongkir Sampit & Ketentuan Anti-Retur)
* **Aktor:** Pelanggan, Sistem Apotek.
* **Tujuan:** Memastikan pemesanan hanya berlangsung pada jam operasional layanan antar (`07.00–16.00 WIB`), menampilkan pilihan jadwal pengantaran **Shift 1 (`07.00–11.00`)** dan **Shift 2 (`13.00–16.30`)** yang masih tersedia agar pelanggan dapat memilih jam pengantaran sesuai keinginan, memfinalisasi alamat Sampit dan ongkos kirim bulat, memvalidasi ulang stok FEFO akhir dan syarat COD (total tagihan termasuk ongkir $\le$ Rp 200.000, akun tidak diblokir COD, tidak ada COD aktif lain), mengunci persetujuan anti-batal & anti-retur, serta mengarahkan ke pembayaran.

#### Aturan Operasional Layanan Antar:
1. **Jam Terima Pesanan & Pilihan Shift Pelanggan:** Pemesanan online (Checkout) buka pukul **07.00–16.00 WIB** dengan dua pilihan jadwal pengantaran: **Shift 1 (`07.00–11.00 WIB`)** dan **Shift 2 (`13.00–16.30 WIB`)**. Bila kedua shift masih buka dan kuota tersedia, pelanggan **bebas memilih** Shift 1 atau Shift 2. Bila Shift 1 sudah penuh atau waktu sudah melewati `11.00 WIB`, sistem hanya menampilkan **Shift 2** sebagai pilihan yang tersedia. Lewat jam **16.00 WIB**, seluruh kuota shift penuh, atau Admin menutup sementara layanan antar, checkout otomatis tutup dan buka kembali besok pukul `07.00 WIB` (katalog dan keranjang tetap bisa diakses).
2. **Kuota Shift Anti Penuh Palsu & Gelombang Santai:** Batas default **10 pesanan per shift** — hanya menghitung pesanan sah (COD dan Midtrans lunas); bila pesanan dibatalkan atau Midtrans kedaluwarsa 30 menit, kuota shift otomatis kembali tersedia. Di dalam masing-masing shift pilihan pelanggan, kurir berangkat tiap **30 menit** (meski baru 1 paket) atau lebih cepat saat terkumpul **5 paket** sekali jalan.
3. **Rute Anti Zig-Zag (Radius Tetap $\le$ 25 km):** Di dalam gelombang pengantaran, urutan titik antar dikelompokkan per kecamatan terlebih dahulu (**Baamang** atau **Mentawa Baru Ketapang**) baru diurutkan dari yang terdekat ke terjauh agar kurir tidak bolak-balik Utara–Selatan.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenCheckout["Pelanggan Membuka Halaman Pemesanan (Checkout)"]
    OpenCheckout --> CheckOpen{"Apakah Layanan Antar Buka?<br>(Jam 07.00-16.00, Tidak Ditutup Admin,<br>& Kuota Shift Hari Ini Masih Ada)"}
    
    CheckOpen -- "Tutup / Kuota Penuh" --> ShowClosed["Tampilkan Pesan: Layanan Antar Tutup<br>(Buka Kembali Besok Jam 07.00 atau Kunjungi Gerai Apotek)"]
    ShowClosed --> EndClosed(["Selesai"])
    
    CheckOpen -- "Buka" --> HasAddr{"Apakah Pelanggan Sudah Memiliki Alamat Tersimpan?"}
    HasAddr -- "Belum Ada (0 Alamat)" --> AddAddrFirst["Arahkan Pelanggan Menambah Alamat Baru di Buku Alamat (AD-P04)"]
    AddAddrFirst --> PickAddr
    
    HasAddr -- "Sudah Ada" --> PickAddr["Pelanggan Memilih Alamat Pengantaran Sampit"]
    PickAddr --> CalcDist["Sistem Menghitung Jarak, Ongkir Bulat, & Perkiraan Jadwal Shift Hari Ini"]
    
    CalcDist --> CheckRange{"Apakah Jarak Alamat <= 25 km?"}
    CheckRange -- "Di Luar Jangkauan" --> ErrRange["Tampilkan Peringatan: Alamat di Luar Area Antar Kurir Sampit"]
    ErrRange --> ChoiceOOR{"Tindakan Pelanggan?"}
    ChoiceOOR -- "Pilih Alamat Lain" --> PickAddr
    ChoiceOOR -- "Batal / Kembali ke Keranjang" --> EndBack(["Selesai: Kembali ke Keranjang"])
    
    CheckRange -- "Dalam Jangkauan" --> CheckShiftWarn{"Apakah Jadwal Masuk Shift 2?<br>(Jam Istirahat 11.00-13.00 / Shift 1 Penuh)"}
    CheckShiftWarn -- "Ya (Shift 2)" --> ShowShiftWarn["Tampilkan Peringatan Kuning: Pesanan Akan Diantar pada Shift 2 Sore (13.00-16.30)"]
    CheckShiftWarn -- "Tidak (Shift 1)" --> EvalCOD
    ShowShiftWarn --> EvalCOD{"Evaluasi Kelayakan Bayar di Tempat (COD):<br>1. Total Tagihan + Ongkir <= Rp 200.000<br>2. Akun Tidak Diblokir COD<br>3. Tidak Ada Pesanan COD Lain yang Aktif"}
    
    EvalCOD -- "Tidak Memenuhi Syarat" --> OnlyOnline["Nonaktifkan Pilihan COD (Hanya Pembayaran Non-Tunai Midtrans)"]
    EvalCOD -- "Memenuhi Syarat" --> ShowBothPay["Tampilkan Pilihan: Non-Tunai (Midtrans) dan Tunai di Tempat (COD)"]
    
    OnlyOnline & ShowBothPay --> ShowSummary["Tampilkan Daftar Jadwal Shift, Ringkasan Biaya, & Centang Persetujuan Wajib:<br>1. Mengetahui Jadwal Pengantaran Shift 1 / Shift 2<br>2. Pesanan Lunas/Diproses Tidak Bisa Dibatalkan Sepihak<br>3. Tidak Menerima Pengembalian Obat (Anti-Retur)<br>4. Wajib Uang Pas Jika Memilih COD"]
    
    ShowSummary --> CustAction{"Tindakan Pelanggan?"}
    CustAction -- "Ganti Alamat Lain" --> PickAddr
    CustAction -- "Batal / Kembali ke Keranjang" --> EndBack
    CustAction -- "Pilih Metode Bayar, Centang Syarat, & Klik 'Buat Pesanan'" --> CheckConsent{"Apakah Seluruh Syarat Sudah Dicentang?"}
    
    CheckConsent -- "Belum" --> ErrConsent["Tampilkan Peringatan: Wajib Menyetujui Seluruh Syarat Pemesanan"]
    ErrConsent --> ShowSummary
    
    CheckConsent -- "Sudah" --> FinalCheck{"Pemeriksaan Akhir Server Saat Tombol Ditekan:<br>1. Layanan Antar Buka & Gabung Duplikat medicine_id (Maks 10 Unit)<br>2. Hitung Ongkir Murni di Server & Validasi Stok FEFO<br>3. Syarat COD Masih Valid"}
    FinalCheck -- "Layanan Baru Tutup" --> ShowClosed
    FinalCheck -- "Stok Berubah / Habis" --> ErrFinalStock["Tampilkan Peringatan Stok Berubah & Arahkan Kembali ke Keranjang (AD-P06)"]
    ErrFinalStock --> EndBack
    FinalCheck -- "Syarat COD Berubah" --> EvalCOD
    
    FinalCheck -- "Semua Sah" --> BranchPay{"Metode Pembayaran yang Dipilih?"}
    BranchPay -- "Tunai di Tempat (COD)" --> LockCOD["Potong Stok FEFO, Buat Kode Pesanan (HDN-YYMMDD-0001),<br>Kosongkan Keranjang Atomik, & Buat Pesanan 'Menunggu Konfirmasi Apotek'"]
    LockCOD --> GoCOD(["Selesai: Lanjut Alur COD (Antar: AD-K03)"])
    
    BranchPay -- "Non-Tunai (Midtrans)" --> HoldMidtrans["Tahan Stok Sementara 30 Menit, Buat Kode Pesanan (HDN-YYMMDD-0001),<br>Kosongkan Keranjang Atomik, & Buat Tagihan Midtrans Snap"]
    HoldMidtrans --> GoMidtrans(["Selesai: Lanjut Pembayaran Midtrans (AD-P08)"])
```

---

### AD-P08: Pembayaran Non-Tunai Midtrans (Batas 30 Menit)
* **Aktor:** Pelanggan, Sistem Apotek, Gateway Pembayaran Midtrans.
* **Tujuan:** Memproses pembayaran non-tunai (QRIS, Virtual Account, Transfer Bank) dengan penahanan stok sementara maksimal 30 menit, melepas stok seketika bila koneksi Midtrans gangguan atau pelanggan membatalkan sebelum bayar, memungkinkan pembukaan ulang jendela bayar dengan kode tagihan yang sama, menerima konfirmasi lunas otomatis meski browser tertutup, serta melepas kembali stok dan kuota shift bila kedaluwarsa.

```mermaid
flowchart TD
    Start(["Mulai"]) --> ClickPay["Pelanggan Menekan Tombol 'Bayar Midtrans'"]
    ClickPay --> HoldTemp["Sistem Menahan Stok Sementara (30 Menit) & Meminta Tagihan ke Midtrans"]
    HoldTemp --> CheckMidtransConn{"Apakah Tagihan Midtrans Berhasil Dibuat?"}
    
    CheckMidtransConn -- "Gagal / Gangguan" --> ReleaseConnFail["Batalkan Penahanan Stok Seketika & Pulihkan Kuota Shift"]
    ReleaseConnFail --> ShowConnErr["Tampilkan Pesan: Layanan Pembayaran Sedang Gangguan, Coba Lagi"]
    ShowConnErr --> EndFailConn(["Selesai"])
    
    CheckMidtransConn -- "Berhasil" --> ShowPopup["Tampilkan Jendela Bayar Midtrans (QRIS, Virtual Account, Transfer Bank)"]
    ShowPopup --> UserPayAct{"Tindakan Pelanggan?"}
    
    UserPayAct -- "Menutup Jendela Sebelum Bayar" --> CheckRemain{"Apakah Sisa Waktu 30 Menit Masih Ada?"}
    CheckRemain -- "Sudah Lewat 30 Menit" --> ExpireOrder
    CheckRemain -- "Masih Tersedia" --> ClosedOpt{"Pilihan Pelanggan?"}
    ClosedOpt -- "Buka Ulang Jendela Bayar (Kode Tagihan Sama)" --> ShowPopup
    ClosedOpt -- "Batalkan Pesanan Sebelum Bayar" --> CancelUnpaid["Ubah Status Batal & Lepaskan Stok Ditahan + Kuota Shift"]
    CancelUnpaid --> EndCancelled(["Selesai: Pesanan Dibatalkan"])
    ClosedOpt -- "Tidak Bayar Hingga 30 Menit Habis" --> ExpireOrder
    
    UserPayAct -- "Melakukan Pembayaran" --> VerifyPaid{"Status Pembayaran dari Midtrans Snap?<br>(Webhook SHA-512 / Auto-Sync Polling 5 dtk & Worker 30 dtk)"}
    
    VerifyPaid -- "Gagal / Saldo Kurang (<= 30 Menit)" --> RetryMethod["Tampilkan Pemberitahuan & Arahkan Pilih Metode Bayar Lain"]
    RetryMethod --> ShowPopup
    
    VerifyPaid -- "Lunas (<= 30 Menit)" --> FinalizeStock["Pastikan Belum Pernah Diproses (Anti Potong Ganda), Catat Lunas,<br>& Jadikan Stok Terjual Permanen"]
    FinalizeStock --> LockCancel["Aktifkan Kunci Anti-Pembatalan Sepihak"]
    LockCancel --> NotifyPaid["Tampilkan Konfirmasi Lunas ke Pelanggan & Masukkan ke Antrean ACC Admin"]
    NotifyPaid --> EndPaid(["Selesai: Menunggu Persetujuan Admin"])
    
    VerifyPaid -- "Lewat 30 Menit Belum Lunas" --> ExpireOrder["Sistem Mengubah Status Pesanan Menjadi 'Kedaluwarsa'"]
    ExpireOrder --> ReleaseHeld["Sistem Melepaskan Kembali Stok yang Ditahan & Kuota Shift"]
    ReleaseHeld --> EndExpired(["Selesai: Pesanan Kedaluwarsa"])
```

---

### AD-P09: Pantau Status Pesanan & Kunci Anti-Pembatalan
* **Aktor:** Pelanggan, Sistem Apotek, Admin & Kurir Internal.
* **Tujuan:** Menyediakan pelacakan status pesanan secara transparan khusus bagi pemilik sah akun (termasuk tampilan kosong bila belum ada pesanan), menampilkan tombol lanjut bayar Midtrans sebelum 30 menit, menerapkan kunci anti-pembatalan sepihak bila sudah lunas atau mulai dikemas, menyajikan panduan aturan minum obat serta info kurir dan bukti foto serah terima (POD) beserta nota lunas, serta menjelaskan alasan bila pesanan gagal/ditolak/kedaluwarsa.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenOrders["Pelanggan Membuka Halaman 'Pesanan Saya'"]
    OpenOrders --> CheckHasOrder{"Apakah Pelanggan Memiliki Riwayat Pesanan?"}
    CheckHasOrder -- "Belum Ada (0 Pesanan)" --> ShowEmptyOrder["Tampilkan Pesan 'Belum Ada Pesanan' & Tombol Cari Obat di Katalog"]
    ShowEmptyOrder --> EndEmpty(["Selesai"])
    
    CheckHasOrder -- "Ada" --> SelectOrder["Pelanggan Memilih Salah Satu Pesanan"]
    SelectOrder --> VerifyOwner{"Apakah Akun yang Masuk Pemilik Sah Pesanan?"}
    VerifyOwner -- "Bukan Pemilik" --> DenyView["Tolak Akses: Riwayat Pesanan Ini Tidak Dapat Dibuka"]
    DenyView --> EndDenied(["Selesai"])
    
    VerifyOwner -- "Pemilik Sah" --> LoadDetail["Sistem Memuat Kode Pesanan (HDN-YYMMDD-0001 + Salin Kode),<br>Rincian Obat, Dosis, & Lini Masa Status (Proteksi IDOR)"]
    LoadDetail --> CurrentStage{"Kondisi Status Pesanan Saat Ini?"}
    
    %% 1. MENUNGGU PEMBAYARAN MIDTRANS
    CurrentStage -- "Menunggu Pembayaran Midtrans (Belum Bayar)" --> ShowCountdown["Tampilkan Sisa Waktu 30 Menit, Tombol 'Lanjutkan Bayar', & Tombol 'Batalkan'"]
    ShowCountdown --> UnpaidAct{"Tindakan Pelanggan?"}
    UnpaidAct -- "Lanjutkan Pembayaran" --> GoMidtransPay["Buka Kembali Jendela Midtrans dengan Kode Tagihan Sama (AD-P08)"]
    GoMidtransPay --> EndDone(["Selesai"])
    UnpaidAct -- "Batalkan Pesanan" --> ConfirmCancel1{"Konfirmasi Batal Pesanan?"}
    ConfirmCancel1 -- "Tidak" --> LoadDetail
    ConfirmCancel1 -- "Ya" --> CancelHeld["Batalkan Pesanan, Lepaskan Stok Ditahan & Pulihkan Kuota Shift"]
    CancelHeld --> EndCancel(["Selesai: Pesanan Dibatalkan"])
    
    %% 2. COD BELUM ACC
    CurrentStage -- "Menunggu Konfirmasi Apotek (COD Belum ACC)" --> ShowCancelBtn["Tampilkan Tombol 'Batalkan Pesanan'"]
    ShowCancelBtn --> ClickCancel{"Pelanggan Klik 'Batalkan Pesanan'?"}
    ClickCancel -- "Tidak" --> WaitPharmacy["Menunggu Pemeriksaan Admin"]
    WaitPharmacy --> EndDone
    ClickCancel -- "Ya" --> ConfirmCancel2{"Konfirmasi Batal Pesanan?"}
    ConfirmCancel2 -- "Tidak" --> LoadDetail
    ConfirmCancel2 -- "Ya" --> RaceCheck{"Apakah di Detik Sama Admin Baru Meng-ACC / Mengemas?"}
    RaceCheck -- "Sudah Dikemas" --> RejectRace["Tolak Batal: Obat Sudah Mulai Dikemas Apotek"]
    RejectRace --> EndDone
    RaceCheck -- "Masih Menunggu" --> CancelOK["Batalkan Pesanan, Pulihkan Stok FEFO & Pulihkan Kuota Shift"]
    CancelOK --> EndCancel
    
    %% 3. SUDAH LUNAS / DIKEMAS / MASUK SHIFT (KUNCI BATAL AKTIF)
    CurrentStage -- "Sudah Lunas (Midtrans) / Sedang Dikemas / Masuk Jadwal Shift" --> LockBatal["KUNCI BATAL AKTIF: Tombol Batal Dihilangkan dari Layar"]
    LockBatal --> ShowDosage["Tampilkan Aturan Minum Obat (Dewasa & Anak), Peringatan BPOM, & Tautan 'Tanya Admin'"]
    ShowDosage --> EndDone
    
    %% 4. KURIR MENUJU LOKASI
    CurrentStage -- "Kurir Menuju Lokasi" --> ShowCourier["Tampilkan Nama Kurir, Plat Motor (Tanpa No. HP Kurir demi Privasi), Jadwal Shift, & Info Kendala"]
    ShowCourier --> WaitArrival["Pelanggan Memantau Kedatangan & Siapkan Uang Pas (Bila COD)"]
    WaitArrival --> EndDone
    
    %% 5. SELESAI
    CurrentStage -- "Selesai" --> ShowPOD["Tampilkan Foto Bukti Terima (POD), Nama & Jam Penerima, Tombol Cetak Nota Lunas, & Tautan Hubungi Admin"]
    ShowPOD --> EndDone
    
    %% 6. BATAL / KEDALUWARSA / DITOLAK / GAGAL ANTAR
    CurrentStage -- "Dibatalkan / Kedaluwarsa / Ditolak Apotek / Gagal Antar" --> ShowReason["Tampilkan Status Akhir Beserta Alasannya & Tombol Pesan Ulang ke Katalog"]
    ShowReason --> EndDone
```

---

### AD-P10: Konsultasi Obat dengan Admin (Obrolan Teks)
* **Aktor:** Pelanggan, Sistem Antarmuka Apotek, Admin.
* **Tujuan:** Menyediakan konsultasi informasi obat teks murni (tanpa gambar/video, tanpa bintang rating, tanpa sistem nomor antrean rumit) dengan pesan sambutan otomatis 1 kali di awal obrolan yang menyesuaikan jam buka apotek (`07.00–21.00 WIB`), daftar obrolan ala WhatsApp Web di layar Admin (tidak membuat ruang kosong bila pelanggan batal mengirim pesan), arahan etika obat non-resep/resep, serta pembersihan tuntas isi & log chat dengan pemberitahuan jelas di layar pelanggan saat obrolan diakhiri.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenChat["Pelanggan Membuka Menu 'Konsultasi Obat (Chat Admin)'"]
    OpenChat --> CheckAuth{"Apakah Pengguna Sudah Masuk Sebagai Pelanggan?<br>(Akun Kurir Diblokir HTTP 403)"}
    
    CheckAuth -- "Belum Masuk" --> AskLogin["Arahkan ke Halaman Masuk Akun Terlebih Dahulu"]
    AskLogin --> EndGuest(["Selesai: Menunggu Pelanggan Masuk"])
    
    CheckAuth -- "Sudah Masuk" --> OpenRoom["Sistem Membuka Ruang Obrolan Teks Milik Pelanggan<br>(Jika dari Tombol 'Tanya Obat Ini', Kartu Produk Otomatis Terlampir)"]
    OpenRoom --> RoomAct{"Tindakan Pelanggan?"}
    RoomAct -- "Batal / Tutup Halaman" --> EndEmpty(["Selesai (Tidak Membuat Obrolan Kosong)"])
    
    RoomAct -- "Ketik & Tekan Kirim Pesan Teks" --> ValMsg{"Apakah Teks Tidak Kosong & Panjang Wajar?"}
    ValMsg -- "Kosong / Hanya Spasi / Terlalu Panjang" --> WarnMsg["Abaikan Pengiriman atau Tampilkan Peringatan Panjang Teks"]
    WarnMsg --> RoomAct
    
    ValMsg -- "Sah" --> SaveSend["Kirim Pesan Pelanggan (+ Tag Produk Jika Ada) ke Layar Obrolan"]
    SaveSend --> IsFirstMsg{"Apakah Ini Pesan Pertama di Obrolan Baru?"}
    
    IsFirstMsg -- "Bukan (Obrolan Sudah Berjalan)" --> ShowAdminChat
    IsFirstMsg -- "Ya (Awal Obrolan)" --> CheckOpenHour{"Apakah Sekarang Jam Buka Apotek (07.00-21.00)?"}
    
    CheckOpenHour -- "Jam Buka (07.00-21.00)" --> WelcomeOpen["Tampilkan 1x Pesan Otomatis:<br>'Admin kami segera merespons. Mohon sebutkan usia, keluhan, & alergi obat'"]
    CheckOpenHour -- "Tutup (21.00-07.00)" --> WelcomeClosed["Tampilkan 1x Pesan Otomatis:<br>'Di luar jam layanan. Pesan dicatat & akan dibalas saat buka jam 07.00'"]
    
    WelcomeOpen & WelcomeClosed --> ShowAdminChat["Masuk Daftar Obrolan Admin dengan Filter (Aktif / Perlu Dibalas / Semua)"]
    ShowAdminChat --> AdminReply["Admin Membaca & Mengetik Edukasi Obat Non-Resep<br>(Atau Mengarahkan ke Dokter / Tebus Resep Asli di Apotek Bila Obat Keras)"]
    AdminReply --> Discuss["Pelanggan Membaca Penjelasan hingga Selesai / Tidak Membalas Lagi"]
    
    Discuss --> EndTrigger{"Pemicu Penutupan Sesi?"}
    EndTrigger -- "Admin Tekan 'Akhiri Sesi'" --> PurgeAll["Sistem Menghapus Bersih Seluruh Isi Percakapan & Kirim Notifikasi"]
    EndTrigger -- "Idle >= 1 Jam Setelah Balasan Terakhir Admin" --> PurgeAll
    PurgeAll --> ShowClosedNotice["Tampilkan Pemberitahuan di Layar Pelanggan:<br>'Sesi konsultasi berakhir. Ketik pesan baru kapan saja bila ingin bertanya lagi'"]
    ShowClosedNotice --> EndSuccess(["Selesai"])
```

---

---

## 4. Bagian B: Activity Diagram Sisi Admin

---

### AD-A01: Login & Logout Admin Apotek
* **Aktor:** Admin, Antarmuka Portal Admin, Sistem Apotek.
* **Tujuan:** Autentikasi akun Admin tunggal dengan status login tetap aktif tanpa batas waktu otomatis (agar praktis saat melayani operasional toko) serta kontrol keamanan pembatasan 5x percobaan salah dan keluar akun manual (logout).

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenLogin["Admin Membuka Halaman Masuk Admin (/admin/login)"]
    OpenLogin --> InputCreds["Memasukkan Alamat Email dan Kata Sandi Akun Admin"]
    InputCreds --> SubmitLogin["Menekan Tombol 'Masuk Portal'"]
    
    SubmitLogin --> CheckAttempts{"Jumlah Percobaan Salah < 5 Kali?"}
    CheckAttempts -- "Tidak (Sudah 5x Salah)" --> LockAccount["Sistem Mengunci Akses Sementara Selama 15 Menit"]
    LockAccount --> ShowLockMsg["Tampilkan Peringatan: Akses dikunci sementara demi keamanan"]
    ShowLockMsg --> EndLocked(["Selesai: Percobaan Ditangguhkan"])
    
    CheckAttempts -- "Ya" --> VerifyCreds{"Email dan Kata Sandi Sesuai di Sistem?"}
    VerifyCreds -- "Tidak Sesuai" --> IncAttempts["Sistem Mencatat Percobaan Gagal (+1)"]
    IncAttempts --> ShowErrMsg["Tampilkan Pesan: Email atau kata sandi tidak sesuai"]
    ShowErrMsg --> InputCreds
    
    VerifyCreds -- "Sesuai" --> VerifyRole{"Apakah Peran Pengguna Adalah Admin?"}
    VerifyRole -- "Bukan (Akun Pelanggan / Kurir)" --> RejectRole["Tolak Akses: Halaman ini khusus Admin Apotek"]
    RejectRole --> EndRejected(["Selesai: Akses Ditolak"])
    
    VerifyRole -- "Ya, Admin" --> CreateSession["Sistem Mengaktifkan Status Login Admin (Aktif Tanpa Batas Waktu)"]
    CreateSession --> RecordLog["Catat Waktu Masuk ke Riwayat Aktivitas Sistem"]
    RecordLog --> OpenDashboard["Buka Halaman Dashboard Utama Admin"]
    
    OpenDashboard --> OpsPharmacy["Admin Menjalankan Operasional Apotek & Kelola Profil / Ubah Sandi Admin"]
    OpsPharmacy --> DecisionLogout{"Apakah Admin Menekan Tombol 'Keluar (Logout)'?"}
    DecisionLogout -- "Tidak" --> OpsPharmacy
    DecisionLogout -- "Ya (Klik Logout)" --> ClearSession["Sistem Menghapus Status Login dari Peramban"]
    ClearSession --> RedirectLogin["Mengarahkan Kembali ke Halaman Masuk (/admin/login)"]
    RedirectLogin --> EndLogout(["Selesai: Akun Keluar"])
```

---

### AD-A02: Dashboard Operasional & Finansial Online
* **Aktor:** Admin, Antarmuka Portal Admin, Sistem Apotek.
* **Tujuan:** Menyajikan layar kendali utama apotek secara ringkas dengan **Filter Harian** (default **Hari ini**, plus Kemarin, 7 hari, Semua, atau pilih tanggal spesifik), 4 kartu KPI tersinkronisasi, **grafik batang penjualan 7 hari terakhir** yang interaktif, serta tabel pesanan dan prioritas kloter FEFO.

#### Penyempurnaan Operasional:
1. **Filter Harian Seragam (Default Hari Ini):** Seluruh halaman data Admin (Ringkasan, Pesanan, Log Mutasi FEFO, Jadwal Shift, dan Riwayat Aktivitas) otomatis terbuka pada periode **Hari ini** dan mendukung filter Kemarin, 7 hari, Semua, maupun pemilih tanggal.
2. **Grafik Penjualan 7 Hari Interaktif:** Setiap batang tanggal pada grafik dapat diklik untuk langsung menyaring KPI dan tabel transaksi ke tanggal tersebut.
3. **Sinkronisasi Stok Karantina ED:** Stok siap jual mengecualikan kloter obat dengan sisa masa berlaku $\le$ 30 hari agar konsisten dengan etalase pelanggan.
4. **Pembaruan Berkala & Profil Seragam:** Layar otomatis menyegarkan data setiap 1 menit disertai tombol *Segarkan*, serta topbar profil & tombol keluar yang konsisten lintas peran.

```mermaid
flowchart TD
    Start(["Mulai"]) --> BukaDash["Admin Membuka Halaman Dashboard Utama"]
    BukaDash --> AmbilData["Sistem Mengambil Ringkasan Data Pesanan, Stok FEFO, Kurir, dan Chat"]
    
    AmbilData --> CekKoneksi{"Apakah Data Berhasil Dimuat?"}
    CekKoneksi -- "Gagal (Koneksi Terputus)" --> TampilError["Tampilkan Peringatan 'Gagal Memuat Data Terbaru' dan Tombol Coba Lagi"]
    TampilError --> KlikUlang{"Admin Menekan 'Coba Lagi'?"}
    KlikUlang -- "Ya" --> AmbilData
    KlikUlang -- "Tidak" --> SelesaiGagal(["Selesai"])
    
    CekKoneksi -- "Berhasil" --> OlahRingkasan["Sistem Menghitung Indikator Akurat:<br>1. Pendapatan Hari Ini & Total Omzet (Hanya Transaksi Lunas/Selesai Hari Ini)<br>2. Antrean Menunggu ACC (Hanya Midtrans Lunas & COD Baru)<br>3. Paket Kurir Aktif (Dikemas / Sedang Diantar)<br>4. Jumlah Chat Konsultasi Belum Dibalas<br>5. 5 Pesanan Online Terbaru & 5 Kloter FEFO Terdekat (Pisahkan Karantina &le; 30 Hari)"]
    
    OlahRingkasan --> TampilLayar["Tampilkan Ringkasan Kartu dan Tabel Pantauan pada Layar Dashboard"]
    
    TampilLayar --> AksiStaf{"Tindakan yang Dipilih Admin?"}
    
    AksiStaf -- "Klik Kartu / Baris Pesanan" --> KePesanan["Arahkan ke Halaman Validasi & Kelola Pesanan (AD-A03)"]
    AksiStaf -- "Klik Kartu Konsultasi Chat" --> KeChat["Arahkan ke Halaman Ruang Konsultasi Pelanggan"]
    AksiStaf -- "Klik Peringatan Kloter FEFO" --> KeInventaris["Arahkan ke Halaman Inventaris & Karantina Obat Kadaluwarsa (AD-A06)"]
    AksiStaf -- "Klik Segarkan / Pembaruan Berkala (1 Menit)" --> AmbilData
    AksiStaf -- "Selesai Memantau" --> Finish(["Selesai"])
    
    KePesanan & KeChat & KeInventaris --> Finish
```

---

### AD-A03: ACC Pesanan Online & Jadwal Shift 1/2
* **Aktor:** Admin, Sistem Apotek.
* **Tujuan:** Memvalidasi pesanan online yang masuk (hanya Midtrans Lunas & COD Baru), mengonfirmasi pengembalian paket gagal antar dari kurir sebelum stok dipulihkan, mencegah tabrakan dengan pembatalan sepihak pelanggan, menangani penolakan beserta pengingat pengembalian dana manual untuk Midtrans Lunas, serta menjadwalkan paket ke tugas antar kurir Shift 1 (`07.00–11.00`) atau Shift 2 (`13.00–16.30`) dengan rute anti zig-zag per kecamatan.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenMenu["Admin Membuka Menu 'Kelola Pesanan Online'"]
    OpenMenu --> MenuAct{"Pilih Tindakan?"}
    
    %% CABANG 1: KONFIRMASI PAKET GAGAL KEMBALI (SINKRON AD-K03)
    MenuAct -- "Konfirmasi Paket Gagal Antar Kembali" --> PickFailed["Pilih Pesanan Gagal Antar yang Dibawa Kembali Kurir ke Apotek"]
    PickFailed --> ConfirmReturn["Tekan 'Konfirmasi Terima Paket Kembali Utuh'"]
    ConfirmReturn --> RestoreFailed["Sistem Memulihkan Stok FEFO ke Kloter Asalnya & Catat Riwayat Aktivitas"]
    RestoreFailed --> EndReturn(["Selesai"])
    
    %% CABANG 2: VALIDASI PESANAN MENUNGGU ACC
    MenuAct -- "Validasi Pesanan Menunggu ACC (Midtrans Lunas & COD Baru)" --> HasQueue{"Apakah Ada Pesanan Menunggu ACC?"}
    HasQueue -- "Tidak Ada (0 Pesanan)" --> ShowEmpty["Tampilkan Informasi: Belum Ada Pesanan Menunggu Persetujuan"]
    ShowEmpty --> EndEmpty(["Selesai"])
    
    HasQueue -- "Ada" --> ReviewOrder["Cari Pesanan Lintas Tanggal (Kode HDN / Exact ID / Nama / No. HP 08-62 / Alamat) & Periksa:<br>1. Daftar Obat, Kloter FEFO, & Peringatan P.No 1-6<br>2. Status Bayar (Midtrans Lunas / COD Baru)<br>3. Kecocokan Jarak Pin Peta dengan Alamat Tertulis"]
    
    ReviewOrder --> DecisionACC{"Keputusan Admin?"}
    
    %% TOLAK PESANAN
    DecisionACC -- "Tolak Pesanan" --> InputReason["Masukkan Alasan Penolakan (Wajib Diisi)"]
    InputReason --> CheckReason{"Apakah Alasan Penolakan Terisi?"}
    CheckReason -- "Kosong" --> WarnReason["Tampilkan Peringatan: Alasan Penolakan Wajib Diisi"]
    WarnReason --> InputReason
    
    CheckReason -- "Terisi" --> ConfirmReject{"Konfirmasi Tolak Pesanan?"}
    ConfirmReject -- "Batal" --> ReviewOrder
    ConfirmReject -- "Ya, Tolak" --> RejectExec["Ubah Status 'Ditolak', Pulihkan Stok FEFO & Kuota Shift,<br>dan Kirim Pemberitahuan Penolakan ke Pelanggan"]
    RejectExec --> WasMidtransPaid{"Apakah Metode Bayarnya Midtrans Sudah Lunas?"}
    WasMidtransPaid -- "Ya" --> RemindManualRefund["Tampilkan Pengingat: Lakukan Pengembalian Dana Manual ke Pelanggan via Transfer / WA"]
    WasMidtransPaid -- "Tidak (COD)" --> LogReject
    RemindManualRefund --> LogReject["Catat Aksi Penolakan ke Riwayat Aktivitas Sistem"]
    LogReject --> EndReject(["Selesai: Pesanan Ditolak"])
    
    %% SETUJUI (ACC) — ALUR 2 TAHAP (ACC & SIAPKAN -> SIAP DIANTAR)
    DecisionACC -- "Setujui (ACC & Siapkan)" --> CheckCourierGuard{"Apakah Ada Minimal 1 Kurir Berstatus 'Standby di Apotek'?"}
    CheckCourierGuard -- "Tidak Ada Kurir Standby" --> LockACC["Tombol ACC Ditahan Hingga Kurir Aktifkan 'Standby di Apotek'"]
    LockACC --> EndAbort(["Selesai"])
    
    CheckCourierGuard -- "Ada Kurir Standby" --> CheckJustCancelled{"Apakah di Detik Sama Pelanggan COD Baru Membatalkan Pesanan?"}
    CheckJustCancelled -- "Sudah Dibatalkan" --> AlertCancelled["Tampilkan Peringatan: Pesanan Baru Saja Dibatalkan Pelanggan"]
    AlertCancelled --> EndAbort
    
    CheckJustCancelled -- "Masih Menunggu" --> SetPacking["Tahap 1 (State Machine): Ubah Status 'Sedang Disiapkan Admin' (processing)<br>(Status Terminal Selesai/Batal/Ditolak/Kedaluwarsa Tidak Dapat Dibuka Ulang)"]
    SetPacking --> EvalShift{"Periksa Jam & Kuota Shift Saat Ini (Maks 10 Pesanan/Shift):"}
    
    EvalShift -- "Jam 07.00-11.00 & Kuota Shift 1 Tersedia" --> TargetShift1["Tetapkan Target: Gelombang Shift 1 Hari Ini (07.00-11.00)"]
    EvalShift -- "Jam Istirahat (11.00-13.00) / Shift 1 Penuh / Jam 13.00-16.30" --> TargetShift2["Tetapkan Target: Gelombang Shift 2 Hari Ini (13.00-16.30)"]
    
    TargetShift1 & TargetShift2 --> AddWave["Masukkan ke Gelombang Pengantaran Aktif & Urutkan Rute Terdekat"]
    AddWave --> PackReady["Admin Selesai Mengemas Obat -> Klik 'Siap Diantar' (Tahap 2: ready_to_ship)"]
    PackReady --> NotifyCourier["Kirim Notifikasi ke Kurir & Buka Kunci Tombol Ambil Tugas pada Portal Kurir"]
    NotifyCourier --> LogACC["Catat Persetujuan & Kesiapan Paket ke Riwayat Aktivitas Sistem"]
    LogACC --> EndACC(["Selesai: Paket Siap Diambil Kurir"])
```

---

### AD-A04: Kelola Data Obat Non-Resep & Foto
* **Aktor:** Admin, Sistem Apotek.
* **Tujuan:** Mengelola kategori dan katalog data obat non-resep (tambah, ubah, serta nonaktifkan/aktifkan kembali) lengkap dengan validasi harga, keunikan kode SKU, format foto, dan 1 kolom deskripsi obat (berisi komposisi, aturan pakai, & peringatan BPOM) tanpa menghapus data secara permanen agar riwayat nota lama tetap aman.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenMaster["Admin Membuka Menu 'Kelola Data Obat'"]
    OpenMaster --> ActionChoice{"Pilih Tindakan?"}
    
    %% CABANG 1: KELOLA KATEGORI OBAT
    ActionChoice -- "Kelola Kategori Obat" --> CatOpt{"Aksi Kategori?"}
    CatOpt -- "Tambah / Ubah Kategori" --> InputCat["Masukkan Nama Kategori Obat"]
    InputCat --> CheckCatDup{"Apakah Nama Kategori Belum Digunakan?"}
    CheckCatDup -- "Sudah Ada" --> ErrCatDup["Tampilkan Peringatan: Nama Kategori Sudah Terdaftar"]
    ErrCatDup --> InputCat
    CheckCatDup -- "Unik" --> SaveCat["Simpan Kategori Obat"]
    SaveCat --> LogActivity
    
    CatOpt -- "Hapus Kategori" --> CheckCatUsed{"Apakah Kategori Masih Dipakai oleh Obat Aktif?"}
    CheckCatUsed -- "Masih Dipakai" --> ErrCatUsed["Tolak Hapus: Pindahkan Terlebih Dahulu Obat ke Kategori Lain"]
    ErrCatUsed --> OpenMaster
    CheckCatUsed -- "Kosong" --> DelCat["Hapus Kategori Obat"]
    DelCat --> LogActivity
    
    %% CABANG 2: TAMBAH / UBAH DATA OBAT
    ActionChoice -- "Tambah Obat Baru / Ubah Data Obat" --> InputMed["Isi Form Obat:<br>Nama Obat, Kategori, Harga Bulat, Kode SKU,<br>Deskripsi (Komposisi, Aturan Pakai, & Peringatan BPOM),<br>Penanda Non-Resep, & Foto Produk (Opsional Saat Ubah)"]
    
    InputMed --> CheckNonResep{"Apakah Penanda Obat Non-Resep Aktif?"}
    CheckNonResep -- "Bukan Non-Resep" --> WarnResep["Tampilkan Peringatan: Sistem Hanya Melayani Obat Non-Resep Sesuai Aturan BPOM"]
    WarnResep --> InputMed
    
    CheckNonResep -- "Non-Resep" --> ValMedData{"Apakah Data & Foto Valid?<br>(Nama/Kategori Terisi, Harga > 0, Kode SKU Unik,<br>& Format Foto JPG/PNG Maks 2 MB)"}
    ValMedData -- "Tidak Valid" --> ErrMedData["Tampilkan Peringatan Kesalahan Input atau Format Foto"]
    ErrMedData --> InputMed
    
    ValMedData -- "Valid" --> SaveMed["Simpan Foto & Data Obat (Harga di Katalog & Keranjang Otomatis Terbarui)"]
    SaveMed --> LogActivity
    
    %% CABANG 3: NONAKTIFKAN / AKTIFKAN KEMBALI
    ActionChoice -- "Nonaktifkan / Aktifkan Kembali Obat" --> ConfirmToggle{"Konfirmasi Ubah Status Aktif Obat?"}
    ConfirmToggle -- "Batal" --> OpenMaster
    ConfirmToggle -- "Ya" --> ToggleActive["Ubah Status Aktif/Nonaktif Obat<br>(Tanpa Menghapus Permanen Agar Riwayat Nota Lama Tetap Utuh)"]
    ToggleActive --> LogActivity["Catat Aksi Admin ke Riwayat Aktivitas Sistem"]
    LogActivity --> Finish(["Selesai"])
```

---

### AD-A05: Kelola Stok Kloter FEFO (First-Expired, First-Out)
* **Aktor:** Admin, Sistem Apotek.
* **Tujuan:** Mengelola alokasi stok khusus online per kloter obat secara terpisah dari stok kasir fisik (*iPos 4.0*) dengan urutan pengeluaran kedaluwarsa terdekat (FEFO), mencakup tambah kloter baru, penyesuaian/koreksi alokasi stok online maupun tanggal kedaluwarsa beserta alasan wajib, serta pemantauan riwayat mutasi stok.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenBatch["Admin Membuka Menu 'Kelola Stok Kloter FEFO'"]
    OpenBatch --> ShowFEFOList["Sistem Menampilkan Daftar Kloter Terurut FEFO (ED Terdekat di Paling Atas)"]
    ShowFEFOList --> BatchAct{"Pilih Tindakan?"}
    
    %% CABANG 1: TAMBAH KLOTER BARU
    BatchAct -- "Tambah Kloter Stok Baru" --> InputNewBatch["Pilih Obat, Lalu Masukkan Nomor Batch, Tanggal ED, & Jumlah Stok Masuk"]
    InputNewBatch --> ValNewBatch{"Apakah Input Valid?<br>(Jumlah > 0, Tanggal ED > Hari Ini,<br>& Nomor Batch Belum Duplikat pada Obat Ini)"}
    ValNewBatch -- "Tidak Valid" --> ErrNewBatch["Tampilkan Peringatan Kesalahan Input atau Nomor Batch Duplikat"]
    ErrNewBatch --> InputNewBatch
    ValNewBatch -- "Valid" --> SaveNewBatch["Simpan Kloter Stok Baru & Catat ke Riwayat Mutasi Stok (Stok Masuk)"]
    SaveNewBatch --> RecalcOnline
    
    %% CABANG 2: PENYESUAIAN / KOREKSI KLOTER ONLINE
    BatchAct -- "Penyesuaian / Koreksi Kloter Online" --> InputAdj["Pilih Kloter, Ubah Jumlah Stok Baru (atau Koreksi Tanggal ED),<br>& Wajib Isi Catatan Alasan (Misal: Tambah Alokasi / Rusak / Koreksi Ketik)"]
    InputAdj --> ValAdj{"Apakah Penyesuaian Sah?<br>(Alasan Terisi, ED > Hari Ini,<br>& Stok Baru >= Jumlah Sedang Ditahan Midtrans / Tidak Minus)"}
    ValAdj -- "Melanggar" --> ErrAdj["Tampilkan Peringatan: Alasan Wajib Diisi atau Stok Kurang dari Pesanan Ditahan"]
    ErrAdj --> InputAdj
    ValAdj -- "Sah" --> SaveAdj["Simpan Pembaruan Kloter & Catat ke Riwayat Mutasi Stok (Penyesuaian)"]
    SaveAdj --> RecalcOnline
    
    %% TITIK TEMU HITUNG ULANG & PERINGATAN
    RecalcOnline["Hitung Ulang Total Stok Siap Jual Online<br>(Hanya Kloter ED > 30 Hari & Belum Ditahan; Umur <= 30 Hari Masuk Karantina)"] --> LogAdmin["Catat Aksi ke Riwayat Aktivitas Sistem"]
    LogAdmin --> CheckAlert{"Apakah Stok Siap Jual Menipis (<= 10)<br>atau Ada Kloter Masuk Karantina ED (<= 30 Hari)?"}
    CheckAlert -- "Ya" --> SendAlert["Tampilkan Peringatan di Dashboard Admin"]
    CheckAlert -- "Tidak" --> EndSave(["Selesai: Stok Kloter Online Tersimpan"])
    SendAlert --> EndSave
    
    %% CABANG 3: LIHAT RIWAYAT MUTASI STOK
    BatchAct -- "Lihat Riwayat Mutasi Stok" --> ShowStockLogs["Tampilkan Daftar Kronologis Mutasi Stok:<br>Stok Masuk, Terjual Online, Penahanan Midtrans, Pelepasan, Restok Gagal Antar, & Penyesuaian"]
    ShowStockLogs --> EndLogs(["Selesai"])
```

---

### AD-A06: Tab Inventory Kadaluwarsa (Monitoring ED)
* **Aktor:** Admin, Sistem Apotek.
* **Tujuan:** Memantau kloter obat yang masih memiliki sisa stok (> 0) dengan klasifikasi warna kedaluwarsa yang sinkron dengan aturan karantina 30 hari, mencetak lembar cek penarikan fisik, serta menarik (menolkan stok) kloter Merah/Oranye yang sudah terblokir dari katalog online agar tercatat rapi di riwayat mutasi stok.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenExp["Admin Membuka Tab 'Inventaris Kadaluwarsa'"]
    OpenExp --> PickFilter["Pilih Rentang Pantauan (Default 30 Hari, atau 90 Hari)"]
    PickFilter --> FetchBatches["Sistem Mengambil Kloter Obat dengan Sisa Stok > 0 Sesuai Rentang"]
    
    FetchBatches --> HasExp{"Apakah Ada Kloter Ditemukan?"}
    HasExp -- "Tidak Ada (0 Kloter)" --> ShowSafe["Tampilkan Pesan Aman: Seluruh Stok Obat Online dalam Kondisi Aman"]
    ShowSafe --> EndSafe(["Selesai"])
    
    HasExp -- "Ada" --> Classify{"Klasifikasi Sisa Umur Kloter:"}
    Classify -- "Sudah Lewat / <= Hari Ini" --> RedCat["Merah — Kedaluwarsa:<br>Otomatis Diblokir dari Katalog (Wajib Segera Ditarik & Dimusnahkan)"]
    Classify -- "1 s/d 30 Hari" --> OrangeCat["Oranye — Karantina ED:<br>Otomatis Diblokir dari Katalog (Siap Ditarik / Retur Distributor)"]
    Classify -- "31 s/d 90 Hari (Filter 90 Hari)" --> YellowCat["Kuning — Waspada FEFO:<br>Masih Dijual Online Prioritas Pertama (Hanya Pantauan, Tanpa Tombol Tarik)"]
    
    RedCat & OrangeCat & YellowCat --> ShowTable["Tampilkan Tabel Daftar Kloter dengan Penanda Warna & Tombol Aksi"]
    ShowTable --> ExpAct{"Tindakan Admin?"}
    
    ExpAct -- "Cetak Daftar Penarikan Fisik" --> PrintList["Cetak Daftar Kloter Merah & Oranye (Nama Obat, No. Batch, ED, Sisa Unit) untuk Cek Rak"]
    PrintList --> EndPrint(["Selesai"])
    
    ExpAct -- "Tarik Kloter dari Rak (Khusus Merah & Oranye)" --> ConfirmPull{"Konfirmasi Penarikan & Isi Catatan Singkat<br>(Misal: Ditarik ED / Retur PBF)?"}
    ConfirmPull -- "Batal" --> ShowTable
    ConfirmPull -- "Ya, Tarik" --> ZeroBatch["Ubah Sisa Stok Kloter Menjadi 0,<br>Catat ke Riwayat Mutasi Stok (Penarikan ED) & Riwayat Aktivitas"]
    ZeroBatch --> RefreshDash["Perbarui Tabel & Bersihkan Peringatan di Dashboard Admin"]
    RefreshDash --> EndPull(["Selesai: Kloter Berhasil Ditarik"])
    
    ExpAct -- "Ubah Filter (30 / 90 Hari)" --> PickFilter
    ExpAct -- "Selesai Memantau" --> EndView(["Selesai"])
```

---

### AD-A07: Kelola Akun Kurir Internal
* **Aktor:** Admin, Sistem Apotek.
* **Tujuan:** Menambah, memperbarui data & mereset kata sandi (termasuk bila HP kurir hilang), menonaktifkan, atau mengaktifkan kembali akun kurir motor internal apotek (tanpa pembuatan akun Admin tambahan karena Admin hanya 1 akun tunggal apotek).

#### Ketentuan Validasi Form Kurir (5 Kolom):
| Kolom Form Kurir | Ketentuan Validasi |
| :--- | :--- |
| **Nama Lengkap Kurir** | 3–60 karakter huruf (tanpa angka) |
| **Alamat Email** | Format email sah & belum dipakai akun lain |
| **No. WhatsApp Operasional** | 10–13 digit angka Indonesia (`08` / `+628`), diseragamkan otomatis ke `628...` & unik |
| **Nomor Plat Motor** | 4–12 karakter huruf & angka, otomatis huruf kapital *(contoh: `KH 1234 AB`)* |
| **Kata Sandi (+ Konfirmasi)** | 8–32 karakter kombinasi huruf & angka *(wajib saat tambah baru; opsional saat ubah/reset)* |

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenCourierMenu["Admin Membuka Menu 'Kelola Akun Kurir'"]
    OpenCourierMenu --> CheckEmpty{"Apakah Sudah Ada Akun Kurir Terdaftar?"}
    CheckEmpty -- "Belum Ada (0 Kurir)" --> ShowEmptyCourier["Tampilkan Pesan 'Belum Ada Akun Kurir' & Tombol Tambah Kurir"]
    ShowEmptyCourier --> AddCourier
    
    CheckEmpty -- "Ada" --> ShowList["Tampilkan Daftar Akun Kurir & Status Tugasnya"]
    ShowList --> CourierAct{"Pilih Tindakan?"}
    
    %% 1. TAMBAH KURIR BARU
    CourierAct -- "Tambah Kurir Baru" --> AddCourier["Isi Form 5 Kolom:<br>Nama Lengkap (3-60 Huruf), Email, No. WA Operasional,<br>Nomor Plat Motor, & Kata Sandi (+ Konfirmasi, 8-32 Huruf & Angka)"]
    AddCourier --> ValAdd{"Apakah Format 5 Kolom Sah, No. WA Diseragamkan,<br>& Email / No. WA Belum Dipakai Akun Lain?"}
    ValAdd -- "Melanggar / Duplikat" --> ErrAdd["Tampilkan Peringatan Kesalahan Input atau Kontak Sudah Terdaftar"]
    ErrAdd --> AddCourier
    ValAdd -- "Sah" --> SaveNewCourier["Simpan Akun Baru Berperan 'Kurir' dengan Status Awal 'Belum Siap (Tidak di Apotek)'"]
    SaveNewCourier --> LogCourier
    
    %% 2. UBAH DATA / RESET SANDI
    CourierAct -- "Ubah Data / Reset Sandi Kurir" --> EditCourier["Pilih Kurir Lalu Ubah Nama, Email, No. WA, Plat Motor,<br>atau Isi Sandi Baru + Konfirmasi (Opsional Bila Lupa Sandi / HP Hilang)"]
    EditCourier --> ValEdit{"Apakah Format Data & Plat Motor Sah, Kontak Unik,<br>serta Kekuatan & Konfirmasi Sandi Cocok (Bila Diisi)?"}
    ValEdit -- "Melanggar / Duplikat" --> ErrEdit["Tampilkan Peringatan Kesalahan Input atau Kontak Duplikat"]
    ErrEdit --> EditCourier
    ValEdit -- "Sah" --> SaveEdit["Simpan Pembaruan Data Kurir<br>(Jika Sandi Diubah, Otomatis Putuskan Sesi Login Lama di Perangkat Sebelumnya)"]
    SaveEdit --> LogCourier
    
    %% 3. NONAKTIFKAN AKUN KURIR
    CourierAct -- "Nonaktifkan Akun Kurir" --> CheckOnRoad{"Apakah Kurir Sedang Membawa Paket di Jalan?"}
    CheckOnRoad -- "Ya (Sedang Mengantar)" --> RejectDeact["Tolak Penonaktifan: Selesaikan Tugas Pengantaran yang Berjalan Terlebih Dahulu"]
    RejectDeact --> ShowList
    
    CheckOnRoad -- "Tidak" --> WarnCash["Tampilkan Pengingat Setoran Tunai COD Hari Ini (Jika Ada) & Dialog Konfirmasi"]
    WarnCash --> ConfirmDeact{"Konfirmasi Nonaktifkan Kurir?"}
    ConfirmDeact -- "Batal" --> ShowList
    ConfirmDeact -- "Ya, Nonaktifkan" --> ExecDeact["Nonaktifkan Akun Kurir (Riwayat Lama Tetap Utuh) & Putuskan Sesi Aktif Seketika"]
    ExecDeact --> CheckZeroActive{"Apakah Kini Tersisa 0 Kurir Aktif?"}
    CheckZeroActive -- "Ya (0 Kurir Aktif)" --> AlertCloseShop["Tampilkan Peringatan ke Admin untuk Menutup Sementara Layanan Antar (AD-A08)"]
    CheckZeroActive -- "Masih Ada Kurir Aktif" --> LogCourier
    AlertCloseShop --> LogCourier
    
    %% 4. AKTIFKAN KEMBALI
    CourierAct -- "Aktifkan Kembali Akun Kurir" --> ConfirmReact{"Konfirmasi Aktifkan Kembali Akun Kurir?"}
    ConfirmReact -- "Batal" --> ShowList
    ConfirmReact -- "Ya" --> ExecReact["Aktifkan Kembali Akun Kurir dengan Status Awal 'Belum Siap'"]
    ExecReact --> LogCourier["Catat Aksi Pengelolaan Kurir ke Riwayat Aktivitas Sistem"]
    LogCourier --> Finish(["Selesai"])
```

---

### AD-A08: Pengaturan Operasional Toko, Status Pelanggan & Riwayat Aktivitas
* **Aktor:** Admin, Sistem Apotek.
* **Tujuan:** Mengatur parameter operasional toko secara dinamis (sakelar buka/tutup layanan antar, kuota shift/gelombang, timer 30 menit, jam operasional, ongkir bulat, radius 25 km, plafon COD), mengelola status blokir COD maupun aktif/nonaktif akun pelanggan, serta memantau riwayat aktivitas sistem yang bersifat hanya baca (*read-only*).

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenSetting["Admin Membuka Menu 'Pengaturan Toko & Riwayat Aktivitas'"]
    OpenSetting --> ChooseTab{"Pilih Tab Layanan?"}
    
    %% TAB 1: PENGATURAN OPERASIONAL & LAYANAN ANTAR
    ChooseTab -- "Pengaturan Operasional & Layanan Antar" --> EditOp["Ubah Sakelar 'Buka / Tutup Layanan Antar'<br>(Tutup Hanya Menghentikan Pesanan Baru, Paket Berjalan Tetap Diantar)<br>atau Ubah Parameter: Kuota/Shift (10), Paket/Gelombang (5), Tunggu (30 Menit),<br>Jam Pesan (07.00-16.00), Shift (07.00-11.00 & 13.00-16.30),<br>Ongkir Bulat, Radius (25 km), & Plafon COD (Rp 200.000)"]
    EditOp --> ValOp{"Apakah Nilai Sah?<br>(Angka > 0, Kuota/Shift >= Paket/Gelombang,<br>& Jam Selesai > Jam Mulai)"}
    ValOp -- "Tidak Valid" --> ErrOp["Tampilkan Peringatan Nilai Pengaturan Tidak Valid"]
    ErrOp --> EditOp
    ValOp -- "Sah" --> SaveOp["Simpan Pengaturan (Berlaku untuk Pesanan Baru Berikutnya;<br>Tambah Kuota Langsung Buka Slot Shift, Turun Kuota Tidak Batalkan Pesanan Masuk)"]
    SaveOp --> LogSetting
    
    %% TAB 2: KELOLA STATUS PELANGGAN
    ChooseTab -- "Kelola Status Akun Pelanggan" --> FindCust["Cari Akun Pelanggan & Pilih Aksi:<br>'Buka Blokir COD' atau 'Nonaktifkan / Aktifkan Akun'"]
    FindCust --> ConfirmCust{"Konfirmasi Ubah Status Pelanggan?"}
    ConfirmCust -- "Batal" --> OpenSetting
    ConfirmCust -- "Ya" --> SaveCust["Perbarui Status Blokir COD / Aktif Pelanggan"]
    SaveCust --> LogSetting["Catat Aksi ke Riwayat Aktivitas Sistem"]
    LogSetting --> EndSetting(["Selesai"])
    
    %% TAB 3: RIWAYAT AKTIVITAS SISTEM (HANYA BACA)
    ChooseTab -- "Riwayat Aktivitas Sistem (Hanya Baca)" --> FilterLogs["Pilih Filter Tanggal atau Jenis Aktivitas"]
    FilterLogs --> HasLogs{"Apakah Ada Data Aktivitas Ditemukan?"}
    HasLogs -- "Kosong" --> ShowNoLogs["Tampilkan Informasi: Tidak Ada Aktivitas pada Rentang Tanggal Ini"]
    ShowNoLogs --> EndLogs(["Selesai"])
    HasLogs -- "Ada" --> ShowLogs["Tampilkan Tabel Riwayat Hanya Baca (Tanpa Tombol Ubah/Hapus)<br>beserta Opsi Cetak / Unduh Laporan Ringkas"]
    ShowLogs --> EndLogs
```

---

---

## 5. Bagian C: Activity Diagram Sisi Kurir Internal (Kurir)

---

### AD-K01: Login Portal Kurir, Sakelar Kesiapan & Keluar Akun
* **Aktor:** Kurir Internal Apotek, Sistem Apotek.
* **Tujuan:** Autentikasi petugas kurir internal dengan sesi persisten ramah layar HP (tidak terputus di tengah jalan), proteksi salah sandi 5 kali, urutan verifikasi aman (kata sandi dahulu, baru status aktif dan peran kurir), pengelolaan 3 status kesiapan (*Belum Siap*, *Sudah di Apotek*, *Sedang di Jalan*) termasuk reset harian otomatis ke *Belum Siap*, serta keluar akun aman.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenKurirLogin["Kurir Membuka Halaman Masuk Portal Kurir<br>(Tersedia Info: Lupa Sandi? Hubungi Admin)"]
    OpenKurirLogin --> InputKurir["Memasukkan Alamat Email dan Kata Sandi Kurir"]
    InputKurir --> SubmitKurir["Menekan Tombol 'Masuk'"]
    
    SubmitKurir --> CheckLock{"Apakah Percobaan Salah Sandi < 5 Kali?"}
    CheckLock -- "Tidak (Sudah 5x)" --> LockKurir["Kunci Percobaan Masuk Selama 15 Menit Demi Keamanan"]
    LockKurir --> EndLock(["Selesai: Akses Ditunda"])
    
    CheckLock -- "Ya" --> VerifyCreds{"Apakah Akun Ditemukan & Kata Sandi Cocok?"}
    VerifyCreds -- "Tidak Cocok" --> IncFail["Catat Percobaan Gagal (+1) & Tampilkan Pesan Kesalahan"]
    IncFail --> InputKurir
    
    VerifyCreds -- "Cocok" --> CheckActive{"Apakah Status Akun Kurir Aktif?"}
    CheckActive -- "Dinonaktifkan Admin" --> ErrInactive["Tolak Masuk: Akun Kurir Dinonaktifkan oleh Admin Apotek"]
    ErrInactive --> EndInactive(["Selesai"])
    
    CheckActive -- "Aktif" --> CheckRole{"Apakah Peran Akun Adalah Kurir?"}
    CheckRole -- "Bukan (Pelanggan / Admin)" --> RejectRole["Tolak Masuk & Arahkan ke Portal Pelanggan atau Admin"]
    RejectRole --> EndRole(["Selesai"])
    
    CheckRole -- "Ya (Kurir)" --> ResetAndSession["Reset Hitungan Gagal ke 0 & Aktifkan Sesi Persisten di HP Kurir"]
    ResetAndSession --> OpenPortal["Buka Portal Kurir & Tampilkan Status Kesiapan Terkini<br>(Otomatis Reset ke 'Belum Siap' Setiap Ganti Hari / Tutup Shift Bila Tanpa Paket)"]
    
    OpenPortal --> PortalAct{"Tindakan Kurir di Portal?"}
    
    %% TINDAKAN 1: SAKELAR KESIAPAN
    PortalAct -- "Nyalakan / Matikan Sakelar Kesiapan" --> CheckCarry{"Apakah Kurir Sedang Membawa Paket di Jalan?"}
    CheckCarry -- "Ya (Sedang Mengantar)" --> LockedOnDelivery["Sakelar Terkunci di Status 'Sedang di Jalan' Hingga Tugas Tuntas"]
    LockedOnDelivery --> PortalAct
    
    CheckCarry -- "Tidak" --> SwitchChoice{"Pilih Status Kehadiran?"}
    SwitchChoice -- "Nyalakan 'Standby di Apotek'" --> SetReady["Ubah Status ke 'Standby di Apotek' & Kirim Notif ke Admin Bila Ada Pesanan Menunggu ACC (AD-K02)"]
    SetReady --> EndReady(["Selesai: Lanjut Ambil Tugas (AD-K02)"])
    SwitchChoice -- "Matikan 'Offline / Istirahat'" --> SetIdle["Ubah Status ke 'Offline / Istirahat'"]
    SetIdle --> PortalAct
    
    %% TINDAKAN 2: KELUAR AKUN (LOGOUT)
    PortalAct -- "Tekan Tombol 'Keluar (Logout)'" --> CheckCarryOut{"Apakah Kurir Sedang Membawa Paket di Jalan?"}
    CheckCarryOut -- "Ya (Masih Ada Paket)" --> WarnFinishFirst["Tolak Keluar: Selesaikan Pengantaran Paket yang Berjalan Dulu"]
    WarnFinishFirst --> PortalAct
    
    CheckCarryOut -- "Tidak" --> ConfirmOut{"Konfirmasi Keluar Akun Kurir?"}
    ConfirmOut -- "Batal" --> PortalAct
    ConfirmOut -- "Ya, Keluar" --> ClearAndIdle["Ubah Status Kesiapan ke 'Belum Siap' & Hapus Sesi dari HP Kurir"]
    ClearAndIdle --> BackToLogin["Arahkan Kembali ke Halaman Masuk Portal Kurir"]
    BackToLogin --> EndOut(["Selesai: Sesi Berakhir"])
```

---

### AD-K02: Ambil Tugas Pengantaran & Rute Terdekat
* **Aktor:** Kurir Internal Apotek, Sistem Apotek.
* **Tujuan:** Memastikan kurir hadir fisik di apotek sebelum mengklaim gelombang pengantaran terlama (FIFO), mencegah klaim ganda bila terdapat lebih dari 1 kurir, mengunci daftar paket gelombang secara serentak bersama pembaruan status ke HP pelanggan, serta menyajikan urutan rute anti zig-zag per kecamatan lengkap dengan tombol Google Maps dan WhatsApp penerima.

```mermaid
flowchart TD
    Start(["Mulai"]) --> OpenJobs["Kurir Membuka Menu 'Tugas Pengantaran' di Portal Kurir"]
    OpenJobs --> CheckStatus{"Status Kesiapan Kurir Saat Ini?"}
    
    %% 1. BELUM SIAP
    CheckStatus -- "Belum Siap (Tidak di Apotek)" --> MustStandby["Tombol Klaim Nonaktif: Arahkan Nyalakan Sakelar 'Sudah di Apotek' (AD-K01)"]
    MustStandby --> EndNotReady(["Selesai"])
    
    %% 2. SEDANG DI JALAN
    CheckStatus -- "Sedang di Jalan (Masih Bawa Paket)" --> ShowActiveRoute["Tombol Klaim Baru Nonaktif & Tampilkan Langsung Daftar Rute Aktif yang Sedang Dijalankan"]
    ShowActiveRoute --> EndGoExec(["Selesai: Lanjut Eksekusi Pengantaran (AD-K03)"])
    
    %% 3. SUDAH DI APOTEK
    CheckStatus -- "Sudah di Apotek (Siap Antar)" --> PromoteWaiting["Sistem Otomatis Mengubah Gelombang 'Menunggu Kurir Kembali' Menjadi 'Siap Diambil'<br>& Mengurutkan Gelombang Terlama di Paling Atas"]
    PromoteWaiting --> CheckWave{"Apakah Ada Gelombang 'Siap Diambil'?"}
    
    CheckWave -- "Belum Ada" --> WaitWave["Tampilkan Pesan: Menunggu Gelombang Pengantaran Siap"]
    WaitWave --> WaitChoice{"Tindakan Kurir?"}
    WaitChoice -- "Tekan Segarkan" --> CheckWave
    WaitChoice -- "Tutup" --> EndNotReady
    
    CheckWave -- "Ada" --> ShowWaveSummary["Tampilkan Ringkasan Gelombang Terlama:<br>Jumlah Paket (Maks 5), Kecamatan Tujuan, & Rincian COD / Lunas"]
    ShowWaveSummary --> MatchPhysical["Kurir Mencocokkan Fisik Paket di Meja Apotek & Tekan 'Ambil Gelombang & Berangkat'"]
    MatchPhysical --> ConfirmClaim{"Konfirmasi Ambil Gelombang & Berangkat?"}
    ConfirmClaim -- "Batal" --> CheckWave
    
    ConfirmClaim -- "Ya, Berangkat" --> AntiRaceClaim{"Apakah Gelombang Masih Tersedia<br>(Belum Diambil Kurir Lain di Detik Sama)?"}
    AntiRaceClaim -- "Sudah Diambil" --> AlertTaken["Tampilkan Pemberitahuan: Gelombang Sudah Diambil Kurir Lain"]
    AlertTaken --> CheckWave
    
    AntiRaceClaim -- "Tersedia" --> SyncLock["Sistem Menjalankan Pembaruan Serentak:<br>1. Kunci Status Kurir ke 'Sedang di Jalan'<br>2. Kunci Mati Daftar Paket Gelombang (Akses Batch Khusus Kurir/Admin)<br>3. Ubah Status Pesanan ke 'Kurir Menuju Lokasi' (Tampil Nama & Plat Kurir Tanpa No. HP di HP Pelanggan)"]
    
    SyncLock --> ShowRouteList["Tampilkan Daftar Rute Anti Zig-Zag (Per Kecamatan Baamang / MB Ketapang Lalu Terdekat #1, #2, ...)<br>Lengkap dengan Patokan Rumah, Status Bayar (Lunas/COD Pas), Tombol Google Maps, & WA Penerima (+ Pemesan)"]
    ShowRouteList --> EndGoExec
```

---

### AD-K03: Eksekusi Pengantaran, Pelunasan COD & Penanganan Gagal Kirim
* **Aktor:** Kurir Internal Apotek, Pelanggan / Penerima, Admin, Sistem Apotek, Layanan Pesan WhatsApp.
* **Tujuan:** Menjalankan pengantaran tiap paket pada gelombang aktif secara berurutan (rute anti zig-zag), melapor kendala perjalanan via WhatsApp, menuntaskan pelunasan tunai uang pas COD maupun serah terima Midtrans lunas dengan wajib bukti foto POD dan nama penerima (termasuk penanganan sinyal lemah saat unggah foto), membedakan penanganan gagal antar COD vs Midtrans lunas, hingga menutup gelombang dan menyetor uang tunai COD di apotek.

```mermaid
flowchart TD
    Start(["Mulai"]) --> NextStop["Pilih Titik Rute Aktif Berikutnya (#1, #2, ...)"]
    NextStop --> PreMove["Kurir Tekan Tombol 'Chat WA Penerima' (Konfirmasi Kehadiran) & 'Buka Google Maps'"]
    PreMove --> DriveTo["Kurir Berkendara Menuju Lokasi Penerima di Sampit"]
    
    DriveTo --> CheckIssue{"Apakah Terjadi Kendala Hujan Lebat atau Ban Bocor?"}
    CheckIssue -- "Ya (Ada Kendala)" --> ReportIssue["Kurir Tekan 'Lapor Kendala' -> Sistem Kirim Kabar Keterlambatan ke WA Pelanggan"]
    ReportIssue --> Arrive
    CheckIssue -- "Tidak (Lancar)" --> Arrive["Kurir Tiba di Alamat & Hubungi Penerima/Pemesan (Tunggu Maks 10 Menit)"]
    
    Arrive --> Result{"Hasil Pengantaran?"}
    
    %% CABANG 1: PENGANTARAN GAGAL
    Result -- "Pengantaran GAGAL" --> InputFail["Pilih Alasan Gagal & Ambil Foto Bukti Lokasi"]
    InputFail --> ValFailProof{"Apakah Alasan & Foto Bukti Lokasi Sudah Lengkap?"}
    ValFailProof -- "Belum Lengkap" --> WarnFailProof["Tampilkan Peringatan: Wajib Isi Alasan & Ambil Foto Lokasi"]
    WarnFailProof --> InputFail
    
    ValFailProof -- "Lengkap" --> CheckFailPay{"Metode Pembayaran Pesanan?"}
    CheckFailPay -- "COD (Tunai)" --> FailCODType{"Penyebab Gagal COD?"}
    FailCODType -- "Rumah Kosong" --> MarkFailCOD["Tandai 'Gagal Antar' & Simpan Paket Utuh untuk Dibawa Kembali ke Apotek"]
    FailCODType -- "Tolak Bayar / Tidak Ada Uang Pas / Fiktif" --> BanCOD["Cabut Hak COD Akun Pelaku (Blokir COD)"] --> MarkFailCOD
    
    CheckFailPay -- "Midtrans (Sudah Lunas)" --> TitipMidtrans["Tandai 'Gagal Antar — Dititipkan di Apotek', Bawa Paket Kembali,<br>& Kirim Pesan WA Agar Diambil Langsung atau Dijadwalkan Ulang"]
    
    MarkFailCOD & TitipMidtrans --> CheckWaveDone
    
    %% CABANG 2: PENGANTARAN BERHASIL
    Result -- "Pengantaran BERHASIL" --> CheckSuccessPay{"Metode Pembayaran Pesanan?"}
    
    CheckSuccessPay -- "COD (Murni Tunai Uang Pas)" --> CollectCash["Terima, Hitung, & Pastikan Uang Tunai Pas Terlebih Dahulu"]
    CollectCash --> HandoverCOD["Serahkan Paket Obat Bersegel Resmi kepada Penerima"]
    HandoverCOD --> ProofCOD["Ambil Foto Bukti Terima (POD), Isi Nama Penerima, & Tekan 'Selesai & Lunas COD'"]
    ProofCOD --> ValPOD1{"Apakah Foto POD & Nama Penerima Lengkap?"}
    ValPOD1 -- "Belum" --> ErrPOD1["Tampilkan Peringatan: Wajib Foto POD & Nama Penerima"] --> ProofCOD
    ValPOD1 -- "Lengkap" --> UploadPOD1{"Apakah Unggah Bukti Berhasil (Sinyal Aman)?"}
    UploadPOD1 -- "Gagal (Sinyal Lemah)" --> RetryPOD1["Tampilkan Pesan Gagal Unggah & Tombol 'Coba Kirim Ulang'"] --> UploadPOD1
    UploadPOD1 -- "Berhasil" --> SaveCOD["Perbarui Status 'Selesai & Lunas' (Kode HDN), Catat ke Rekap Setoran Tunai Harian,<br>& Terbitkan Nota Lunas Digital di Web"]
    
    CheckSuccessPay -- "Midtrans (Sudah Lunas)" --> HandoverMid["Serahkan Paket Obat Bersegel Resmi kepada Penerima<br>(atau Keluarga/Tetangga Atas Izin Penerima via WA)"]
    HandoverMid --> ProofMid["Ambil Foto Bukti Terima (POD), Isi Nama Penerima, & Tekan 'Selesai Kirim'"]
    ProofMid --> ValPOD2{"Apakah Foto POD & Nama Penerima Lengkap?"}
    ValPOD2 -- "Belum" --> ErrPOD2["Tampilkan Peringatan: Wajib Foto POD & Nama Penerima"] --> ProofMid
    ValPOD2 -- "Lengkap" --> UploadPOD2{"Apakah Unggah Bukti Berhasil (Sinyal Aman)?"}
    UploadPOD2 -- "Gagal (Sinyal Lemah)" --> RetryPOD2["Tampilkan Pesan Gagal Unggah & Tombol 'Coba Kirim Ulang'"] --> UploadPOD2
    UploadPOD2 -- "Berhasil" --> SaveMid["Perbarui Status 'Selesai' & Kirim Notifikasi Pesanan Diterima di Web Pelanggan"]
    
    SaveCOD & SaveMid --> CheckWaveDone
    
    %% PENGECEKAN GELOMBANG SELESAI ATAU LANJUT PAKET BERIKUTNYA
    CheckWaveDone{"Apakah Seluruh Paket pada Gelombang Ini Sudah Tuntas?"}
    CheckWaveDone -- "Belum (Masih Ada Paket Lain)" --> NextStop
    
    CheckWaveDone -- "Ya (Semua Paket Tuntas)" --> CloseWave["Sistem Menutup Gelombang ('Selesai') & Menahan Status di 'Kembali ke Apotek' (on_delivery, 0 Paket)"]
    CloseWave --> ReturnApotek["Kurir Berkendara Kembali ke Apotek Hadinata:<br>1. Serahkan Paket Gagal Antar ke Admin (AD-A03 untuk Restok COD)<br>2. Setor Uang Tunai COD ke Admin"]
    ReturnApotek --> ShiftStillOpen{"Tindakan Kurir Setibanya di Apotek?"}
    ShiftStillOpen -- "Tekan 'Saya Sudah Tiba di Apotek'" --> ToggleReady["Ubah Status ke 'Standby di Apotek' (available) & Kirim Notif Siap ke Admin"]
    ShiftStillOpen -- "Shift Selesai / Istirahat" --> ToggleIdle["Tekan 'Offline / Istirahat' & Selesai Tugas"]
    ToggleReady & ToggleIdle --> End(["Selesai"])
```

---

## 6. Kesimpulan Kritis untuk Sidang Capstone
1. **Tidak Ada Celah Stok Menggantung (*No Phantom Stock*) & Pemisahan Kasir Fisik:**
   - Alokasi stok online dipisahkan dari kasir gerai fisik (*iPos 4.0*) dan otomatis mengecualikan kloter berumur $\le$ 30 hari dari etalase pelanggan (karantina ED di `AD-A06`).
   - Transaksi Midtrans menahan stok sementara tepat 30 menit (dilepas otomatis bila kedaluwarsa, gagal koneksi, atau dibatalkan sebelum bayar). Transaksi COD memotong stok FEFO langsung, dan bila pengantaran gagal, stok **baru dipulihkan setelah paket utuh kembali ke Apotek dan dikonfirmasi Admin** (`AD-A03`).
2. **Kepatuhan Etika & Regulasi Apotek (*BPOM, Anti-Retur, & Tanpa Ulasan Sesat*):**
   - Khusus obat non-resep BPOM; pesanan yang sudah lunas (`Midtrans`) atau sudah mulai dikemas apotek (`Sedang Disiapkan Admin` ke atas) dikunci dari pembatalan sepihak, serta bebas fitur ulasan publik agar pasien tidak tersesat informasi medis.
3. **Logistik Manusiawi Kurir Motor Sampit (*Alur 2 Tahap, Multi-Kurir Atomik, & Status Kembali ke Apotek*):**
   - Layanan antar buka `07.00–16.00 WIB` (*Shift 1:* `07.00–11.00`, *Istirahat:* `11.00–13.00`, *Shift 2:* `13.00–16.30`), kurir baru bisa mengambil paket setelah Admin menandai **`Siap Diantar`**, mendukung multi-kurir ambil satuan/kloter anti tabrakan, dan status kurir masuk **`Kembali ke Apotek`** sampai kurir menekan **`Saya Sudah Tiba di Apotek`**.
4. **Pengoperasian Praktis Apotek Mandiri (*Single Admin Account & Profil Seragam*):**
   - Portal Admin dioperasikan melalui 1 akun tunggal Admin dengan header Profil & Ubah Sandi yang seragam lintas 3 peran, dilengkapi Filter Harian default `Hari ini`, grafik penjualan 7 hari, serta pengelolaan akun Kurir Internal penuh (`AD-A07`).

---

## 7. Alur Aktivitas Umum (Seluruh Pengguna)

### AD-N01: Terima & Kelola Notifikasi Sistem (Lihat [ACTIVITY_DIAGRAM_NOTIFIKASI.xml](ACTIVITY_DIAGRAM_NOTIFIKASI.xml))
**Aktor:** `Pelanggan` / `Admin` / `Kurir Internal`, `Sistem Apotek`

```mermaid
flowchart TD
    Start(["Mulai"]) --> ClickBell["Klik Ikon Lonceng Notifikasi di Menu Atas"]
    ClickBell --> LoadList["Muat Daftar Notifikasi (Format Kode HDN-YYMMDD-0001) & Jumlah Belum Baca"]
    LoadList --> HasNotif{"Ada Notifikasi Tersedia?"}
    HasNotif -- "Tidak" --> EmptyInfo["Lihat Info: Belum Ada Notifikasi Masuk"] --> End(["Selesai"])
    HasNotif -- "Ya" --> ChooseAction{"Pilih Tindakan Notifikasi?"}
    ChooseAction -- "Baca / Tandai Semua" --> MarkRead["Tandai Satu / Semua Dibaca & Buka Halaman Terkait"] --> End
    ChooseAction -- "Hapus" --> DeleteNotif["Hapus Notifikasi Terpilih dari Daftar"] --> End
```

