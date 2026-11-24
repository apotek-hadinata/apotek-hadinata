# 📊 Dokumentasi Activity Diagram Sistem Apotek Hadinata (Update 2026)

Dokumen ini memuat spesifikasi **Activity Diagram (Diagram Aktivitas UML)** yang diturunkan langsung dari rancangan bisnis Apotek Hadinata terbaru dan sinkron 100% dengan **20 entitas relasional pada Entity Relationship Diagram (ERD)** serta implementasi kode Backend & Frontend.

---

## Daftar Isi
1. [Peta Arsitektur Global Alur Bisnis Apotek Hadinata](#1-peta-arsitektur-global-alur-bisnis-apotek-hadinata)
2. [Matriks Penelusuran 20 Tabel ERD](#2-matriks-penelusuran-20-tabel-erd)
3. [Activity Diagram 1: Autentikasi RBAC & Lupa / Reset Password](#3-activity-diagram-1-autentikasi-rbac--lupa--reset-password)
4. [Activity Diagram 2: Belanja Katalog Non-Resep, Checkout, Midtrans 30 Menit & COD](#4-activity-diagram-2-belanja-katalog-non-resep-checkout-midtrans-30-menit--cod)
5. [Activity Diagram 3: Pembatalan Terkunci & Auto-Expire Midtrans 30 Menit](#5-activity-diagram-3-pembatalan-terkunci--auto-expire-midtrans-30-menit)
6. [Activity Diagram 4: Admin ACC & Penjadwalan Gelombang Shift 1 / Shift 2 Sampit](#6-activity-diagram-4-admin-acc--penjadwalan-gelombang-shift-1--shift-2-sampit)
7. [Activity Diagram 5: Pengantaran Kurir Internal, Toggle Status, & Rute Terdekat](#7-activity-diagram-5-pengantaran-kurir-internal-toggle-status--rute-terdekat)
8. [Activity Diagram 6: Manajemen Kloter FEFO & Tab Inventory Kadaluwarsa](#8-activity-diagram-6-manajemen-kloter-fefo--tab-inventory-kadaluwarsa)
9. [Activity Diagram 7: Live Chat Apoteker & Notifikasi](#9-activity-diagram-7-live-chat-apoteker--notifikasi)

---

## 1. Peta Arsitektur Global Alur Bisnis Apotek Hadinata

Semua pemesanan melalui satu saluran online web khusus **obat non-resep** dengan dua opsi pembayaran (**Midtrans 30 Menit** dan **COD Tunai via Kurir**), tanpa modul POS offline (`iPos 4.0` eksternal) dan tanpa fitur retur.

```mermaid
flowchart TD
    User(["Pelanggan"]) --> Ktg["Katalog Obat Non-Resep"]
    Ktg --> Cart["Keranjang Belanja (CartItems)"]
    Cart --> Chk["Checkout + GPS Sampit + Peringatan Tanpa Retur/Batal Setelah Lunas"]
    Chk --> Pay{"Metode Pembayaran?"}
    Pay -- "Midtrans (Batas 30 Menit)" --> Reserve["Tahan Stok FEFO (reserved_stock) + payment_deadline"]
    Reserve --> PaidCheck{"Lunas <= 30 Menit?"}
    PaidCheck -- "Ya" --> PaidOrder["Status: paid (Kunci Batal Sepihak)"]
    PaidCheck -- "Lewat 30 Menit" --> Expire["Status: expired + Lepas reserved_stock"]
    Pay -- "COD Tunai Kurir" --> CodPending["Potong Stok FEFO Langsung (Status: pending)"]
    PaidOrder --> AdminACC["Admin ACC Pesanan (processing)"]
    CodPending --> AdminACC
    AdminACC --> ShiftWave["Jadwalkan ke DeliveryBatches Shift 1 (07-11) / Shift 2 (13-16) + Hitung route_order"]
    ShiftWave --> CourierAvail{"Ada Kurir 'Sudah di Apotek'?"}
    CourierAvail -- "Tidak" --> WaitCourier["Wave status: waiting_courier"]
    CourierAvail -- "Ya" --> WaveReady["Wave status: ready -> Kurir Ambil Paket (on_delivery)"]
    WaveReady --> Deliver{"Hasil Pengantaran"}
    Deliver -- "Tiba (delivered)" --> Complete["Orders: completed + COD menjadi paid"]
    Deliver -- "Gagal (failed)" --> Restock["fefoRestock: Pulihkan Stok Batch + StockLogs"]
```

---

## 2. Matriks Penelusuran 20 Tabel ERD

| No | Nama Tabel ERD | Model File | Peran dalam Sistem |
| :---: | :--- | :--- | :--- |
| 1 | `Users` | `user.js` | Aktor 3 Role (`admin`, `user`, `kurir`) & `courier_status` |
| 2 | `PasswordResetTokens` | `passwordResetToken.js` | Token pemulihan sandi berbatas 30 menit |
| 3 | `CustomerAddresses` | `customerAddress.js` | Buku alamat tujuan pengiriman Sampit |
| 4 | `Categories` | `category.js` | Klasifikasi kategori obat |
| 5 | `Medicines` | `medicine.js` | Master katalog obat (`is_non_prescription`) |
| 6 | `MedicineBatches` | `medicineBatch.js` | Kloter stok (`stock`, `reserved_stock`, `expiry_date`) |
| 7 | `StockLogs` | `stockLog.js` | Audit mutasi `stock_in`, `stock_out`, `reservation`, `release_reservation` |
| 8 | `CartItems` | `cartItem.js` | Keranjang belanja aktif pelanggan |
| 9 | `Orders` | `order.js` | Header transaksi online & `payment_deadline` |
| 10 | `OrderItems` | `orderItem.js` | Baris item obat dalam pesanan |
| 11 | `OrderItemBatches` | `orderItemBatch.js` | Jejak pemotongan/reservasi per kloter FEFO |
| 12 | `Payments` | `payment.js` | Pembayaran `MIDTRANS` / `QRIS` / `COD` (tanpa `CASH`) |
| 13 | `Shippings` | `shipping.js` | Detail kirim, koordinat, jarak, `route_order` terdekat |
| 14 | `DeliveryBatches` | `deliveryBatch.js` | Gelombang Shift 1/2 (`wave_number`, `dispatch_trigger`, `capacity: 15`) |
| 15 | `OrderStatusHistories` | `orderStatusHistory.js` | Riwayat transisi status pesanan |
| 16 | `ChatRooms` | `chatRoom.js` | Ruang Live Chat pelanggan ↔ apoteker |
| 17 | `ChatMessages` | `chatMessage.js` | Pesan teks konsultasi obat non-resep |
| 18 | `Notifications` | `notification.js` | Notifikasi pesanan, kedaluwarsa, dan chat |
| 19 | `SystemSettings` | `systemSetting.js` | Pengaturan ongkir, koordinat Sampit, jam shift, batas Midtrans 30m |
| 20 | `ActivityLogs` | `activityLog.js` | Jejak audit aksi admin & sistem |

---

## 3. Activity Diagram 1: Autentikasi RBAC & Lupa / Reset Password

```mermaid
flowchart TD
    Start(["Pengguna"]) --> Choice{"Aksi Auth?"}
    Choice -- "Registrasi" --> Reg["Input Data -> Kunci role='user' & Hash Bcrypt -> Users"]
    Choice -- "Login" --> Log["Verifikasi Email & Bcrypt -> JWT + courier_status"]
    Choice -- "Lupa Password" --> Forgot["POST /api/auth/forgot-password -> Simpan PasswordResetTokens (TTL 30m)"]
    Forgot --> Reset["POST /api/auth/reset-password -> Validasi Token & Belum Dipakai"]
    Reset --> UpdatePass["Update Password Hash Users & Set used_at Token"]
```

---

## 4. Activity Diagram 2: Belanja Katalog Non-Resep, Checkout, Midtrans 30 Menit & COD

```mermaid
flowchart TD
    C1(["Pelanggan"]) --> C2["Lihat Obat Non-Resep (expiry_date >= hari ini)"]
    C2 --> C3["Checkout: Pilih Alamat, GPS, & Metode Bayar + Baca Peringatan"]
    C3 --> C4{"Metode Bayar?"}
    C4 -- "Midtrans" --> C5["Pindah Stok FEFO ke reserved_stock + payment_deadline (+30m)"]
    C5 --> C6["Status: pending_payment -> Redirect Midtrans Snap"]
    C6 --> C7["Pelanggan Membayar -> Webhook/Verify -> Status: paid (Menunggu ACC)"]
    C4 -- "COD" --> C8["Potong Stok Fisik FEFO Langsung -> Status: pending (Menunggu ACC)"]
```

---

## 5. Activity Diagram 3: Pembatalan Terkunci & Auto-Expire Midtrans 30 Menit

```mermaid
flowchart TD
    S1(["Trigger: Scheduler 60s / Pelanggan Klik Batal"]) --> S2{"Permintaan Batal Pelanggan?"}
    S2 -- "Sudah paid / processing+" --> S3["Tolak: Pesanan Sudah Lunas/Diproses Tidak Dapat Dibatalkan"]
    S2 -- "Belum paid & Masih pending" --> S4["Ubah cancelled + Lepas reserved_stock / Restock FEFO"]
    S5(["Cek Midtrans > 30 Menit"]) --> S6["Ubah expired + Kembalikan reserved_stock ke MedicineBatches"]
```

---

## 6. Activity Diagram 4: Admin ACC & Penjadwalan Gelombang Shift 1 / Shift 2 Sampit

```mermaid
flowchart TD
    A1(["Admin"]) --> A2["Review Pesanan (paid Midtrans atau pending COD)"]
    A2 --> A3["Klik ACC (order_status = processing)"]
    A3 --> A4{"Evaluasi Jam Saat Ini (WIB)"}
    A4 -- "07:00 - 11:00" --> S1["Target: Shift 1 Hari Ini"]
    A4 -- "11:00 - 16:00" --> S2["Target: Shift 2 (13:00 - 16:00) Hari Ini"]
    A4 -- "> 16:00 atau < 07:00" --> S3["Target: Shift 1 Berikutnya (07:00 - 11:00)"]
    S1 & S2 & S3 --> Wave["Masukkan ke DeliveryBatches Aktif (max 15 / timer 30m) + Urutkan route_order Terdekat"]
```

---

## 7. Activity Diagram 5: Pengantaran Kurir Internal, Toggle Status, & Rute Terdekat

```mermaid
flowchart TD
    K1(["Kurir Internal"]) --> K2["Toggle Status: Sudah di Apotek (available) <-> Sedang di Jalan (on_delivery)"]
    K2 --> K3["Lihat Gelombang Siap Antar & Daftar Paket Terurut route_order #1, #2..."]
    K3 --> K4["Ambil Gelombang (claim) / Paket Individu -> Shippings: shipping & Kurir: on_delivery"]
    K4 --> K5["Antar ke Alamat via Google Maps / WhatsApp"]
    K5 --> K6{"Hasil?"}
    K6 -- "Berhasil (delivered)" --> K7["Jika COD: Tagih Tunai & Set paid -> Order completed & Wave done"]
    K6 -- "Gagal (failed)" --> K8["Catat Alasan -> Panggil fefoRestock() Pulihkan Stok Batch Asal"]
```

---

## 8. Activity Diagram 6: Manajemen Kloter FEFO & Tab Inventory Kadaluwarsa

```mermaid
flowchart TD
    M1(["Admin"]) --> M2["Tambah Obat Non-Resep & Input Kloter Batch FEFO"]
    M2 --> M3["Pantau Tab Urutan FEFO & Tab Inventory Kadaluwarsa"]
    M3 --> M4["GET /api/medicines/expired-batches: Pisahkan Batch Kadaluwarsa dari Katalog Jual"]
```

---

## 9. Activity Diagram 7: Live Chat Apoteker & Notifikasi

```mermaid
flowchart TD
    L1(["Pelanggan / Admin"]) --> L2["Kirim Pesan pada ChatRooms"]
    L2 --> L3["Simpan ChatMessages & Kirim Notifications Real-Time"]
