# Draft Revisi Bagian Laporan Capstone — Apotek Hadinata

Dokumen ini berisi **daftar bagian yang berubah saja** beserta **teks siap salin** berbahasa Indonesia baku agar Anda tidak perlu mengulang penyuntingan laporan yang sudah dirapikan di Google Docs. Semua poin di bawah sudah diselaraskan 100% dengan sistem produksi di `https://apotekhadinata.my.id` serta seluruh file diagram terbaru.

---

## Ringkasan Peta Perubahan

| No. | Bagian Laporan | Isi Lama yang Perlu Diganti | Isi Terbaru yang Sesuai Sistem | File Diagram yang Wajib Diekspor Ulang |
| --- | --- | --- | --- | --- |
| 1 | Registrasi Pelanggan (`AD-P01`) | OTP 5 menit, belum menyebut cek domain email & aturan kata sandi baru | OTP 6 kotak berlaku **2 menit** (kirim ulang 2 menit), cek format + domain aktif email, kata sandi minimal 8 karakter (huruf besar, huruf kecil, angka) | `ACTIVITY_DIAGRAMS_APOTEK_HADINATA.drawio` (Tab `[Pelanggan] 01`) |
| 2 | Lupa & Reset Kata Sandi (`AD-P03`) | Khusus Pelanggan saja, OTP 15 menit, alur belum terpisah 3 tahap | Berlaku untuk **semua peran** (Pelanggan, Admin, Kurir) dengan isolasi peran portal, **3 tahap terpisah**, layar khusus 6 kotak OTP berlaku **2 menit** | `ACTIVITY_DIAGRAMS_APOTEK_HADINATA.drawio` (Tab `[Umum] 03`) |
| 3 | Profil Pelanggan & Kelola Kurir (`AD-P04`, `AD-A07`) | Belum merinci aturan kata sandi baru dan pemeriksaan domain email saat tambah/ubah email kurir | Aturan kata sandi baru dengan daftar pemeriksaan langsung, Admin dapat mengubah email kurir dengan validasi domain aktif, email Admin tetap bersifat baca saja | `ACTIVITY_DIAGRAMS_APOTEK_HADINATA.drawio` (Tab `[Pelanggan] 04` & `[Admin] 07`) |
| 4 | Pantau Obat Kedaluwarsa (`KF-ADM-05`, `AD-A06`) | 3 tingkat peringatan (30/90 hari, Merah/Oranye/Kuning) | **2 kondisi**: Aman (> 30 hari) dan Peringatan (≤ 30 hari, otomatis ditarik dari etalase pelanggan) | `ACTIVITY_DIAGRAMS_APOTEK_HADINATA.drawio` (Tab `[Admin] 06`) |
| 5 | Use Case, ERD, & Class Diagram | Label relasi `<<Include>>`/`<<Extend>>`, tabel/kelas `users` belum memuat kolom penguncian login | Label relasi `«include»`/`«extend»` rapi; `users`/`User` memuat `failed_login_attempts` dan `locked_until`; `User` memiliki `+lupaResetSandi()`; `KurirInternal` memiliki `+ubahProfilSandi()` | `USE_CASE_APOTEK_HADINATA.drawio`, `ERD_APOTEK_HADINATA.xml`, `CLASS_DIAGRAM_APOTEK_HADINATA.xml` |
| 6 | Wireframe & Implementasi Antarmuka (Bab 3 & 4) | Tampilan lama (4 kolom kaki halaman termasuk Kategori, kotak latar hijau di menu aktif, label Terverifikasi, toast keranjang kotak putih) | 3 kolom kaki halaman desktop / 2 kolom seluler tanpa Kategori, kategori seluler 4 kolom, info gerai seluler 2 kolom, menu aktif bersih tanpa kotak, toast keranjang kapsul gelap, logo apotek pada obrolan, gelembung lampiran produk vertikal | Perbarui tangkapan layar / *wireframe* halaman terkait |
| 7 | Penerapan Server (jika disebut di Bab 4) | *Virtual Private Server* Biznet Gio lama | *Virtual Private Server* DomaiNesia Jakarta (`116.212.75.210`), domain `https://apotekhadinata.my.id` dengan sertifikat HTTPS aktif | Tidak ada perubahan diagram |

---

## Bagian A — Kebutuhan Fungsional Autentikasi, Pendaftaran, & Keamanan Akun

Ganti butir kebutuhan fungsional terkait pendaftaran, masuk akun, lupa kata sandi, dan profil di **Bab 3** dengan teks berikut:

### 1. Pendaftaran Akun Pelanggan (`AD-P01`)
> Sistem menyediakan fitur pendaftaran akun pelanggan dengan validasi data diri secara menyeluruh sebelum akun disimpan. Sistem memeriksa kesesuaian format dan keaktifan domain surat elektronik melalui catatan *Mail Exchange*, memvalidasi nomor WhatsApp Indonesia yang belum terdaftar, serta mewajibkan kata sandi baru minimal delapan karakter yang memuat huruf besar, huruf kecil, dan angka. Setelah data dinyatakan sah, sistem mengirimkan kode verifikasi enam angka melalui WhatsApp dengan masa berlaku dua menit, jeda pengiriman ulang dua menit, dan batas maksimal tiga kali pengiriman setiap jam. Pelanggan memasukkan kode verifikasi pada layar khusus enam kotak; apabila cocok dan belum melewati batas waktu, akun disimpan dan pelanggan langsung diarahkan ke beranda etalase obat.

### 2. Masuk Akun Berdasarkan Peran (`AD-P02`, `AD-A01`, `AD-K01`)
> Sistem memisahkan pintu masuk berdasarkan peran pengguna. Pelanggan masuk menggunakan alamat surat elektronik atau nomor WhatsApp beserta kata sandi. Admin dan Kurir Internal masuk menggunakan alamat surat elektronik dan kata sandi melalui portal masing-masing. Untuk mencegah percobaan masuk secara paksa, sistem menerapkan penguncian akun sementara selama lima menit bagi pelanggan serta lima belas menit bagi admin dan kurir setelah lima kali kesalahan kata sandi secara berturut-turut. Pesan kesalahan masuk disesuaikan secara otomatis dengan jenis portal yang digunakan.

### 3. Lupa dan Atur Ulang Kata Sandi Semua Peran (`AD-P03`)
> Sistem menyediakan pemulihan kata sandi berbasis verifikasi WhatsApp untuk seluruh peran pengguna, yaitu Pelanggan, Admin, dan Kurir Internal, melalui tiga tahap terpisah. Pada tahap pertama, pengguna memasukkan nomor WhatsApp terdaftar pada portal perannya; sistem memverifikasi bahwa nomor tersebut sah, berstatus aktif, serta benar-benar terdaftar pada peran portal yang dibuka guna mencegah penyalahgunaan lintas peran. Pada tahap kedua, pengguna memasukkan kode verifikasi enam angka yang diterima melalui WhatsApp pada layar khusus enam kotak dengan masa berlaku dua menit dan jeda kirim ulang dua menit. Setelah kode terverifikasi, pengguna melanjutkan ke tahap ketiga untuk menetapkan kata sandi baru yang memenuhi syarat minimal delapan karakter serta memuat huruf besar, huruf kecil, dan angka sebelum diarahkan kembali ke halaman masuk portal terkait.

---

## Bagian B — Pemantauan Stok dan Obat Kedaluwarsa (`KF-ADM-05` & `AD-A06`)

Ganti narasi yang sebelumnya menyebut batas 30/90 hari atau warna Merah/Oranye/Kuning dengan teks berikut:

> Sistem memantau masa berlaku setiap kloter obat secara otomatis ke dalam dua kondisi, yaitu kondisi Aman untuk kloter dengan sisa masa berlaku lebih dari tiga puluh hari dan kondisi Peringatan untuk kloter dengan sisa masa berlaku tiga puluh hari atau kurang. Seluruh kloter yang memasuki kondisi Peringatan ditarik secara otomatis dari etalase pelanggan agar tidak dapat dipesan. Melalui tab Informasi Stok, Admin dapat menyaring daftar berdasarkan kondisi Aman atau Peringatan, mencetak daftar peringatan untuk pemeriksaan fisik rak, serta menghapus kloter peringatan setelah obat ditarik secara fisik sehingga jumlah stok dinolkan dan tercatat pada riwayat mutasi stok.

---

## Bagian C — Pengelolaan Akun Kurir Internal (`AD-A07`) dan Profil Akun (`AD-P04`)

Ganti narasi pengelolaan akun kurir dan profil di **Bab 3 / Bab 4** dengan teks berikut:

> Admin mengelola akun Kurir Internal melalui menu Pengaturan dengan kemampuan menambah akun kurir baru, memperbarui data nama, alamat surat elektronik, nomor WhatsApp, dan nomor pelat kendaraan, mengatur ulang kata sandi kurir, serta mengaktifkan atau menonaktifkan akun kurir yang tidak sedang menjalankan pengantaran. Setiap penambahan maupun perubahan alamat surat elektronik kurir divalidasi format serta keaktifan domainnya di peladen, sedangkan pembuatan dan pengaturan ulang kata sandi mewajibkan kata sandi minimal delapan karakter yang memuat huruf besar, huruf kecil, dan angka. Pada menu profil, pelanggan dapat mengubah nama lengkap, buku alamat, dan kata sandi dengan alamat surat elektronik serta nomor WhatsApp tetap terjaga; sementara itu, alamat surat elektronik pada akun Admin bersifat hanya baca untuk menjaga keutuhan akun pengelola tunggal.

---

## Bagian D — Pembaruan Keterangan Diagram (`Use Case`, `ERD`, `Class Diagram`, `Activity Diagram`)

Salin poin penyesuaian berikut apabila terdapat paragraf penjelasan gambar pada **Bab 3**:

1. **Use Case Diagram:** Relasi ketergantungan antarfungsi ditampilkan menggunakan notasi `«include»` dan `«extend»`. Fungsi *Lupa & Reset Sandi* memperluas fungsi *Login* yang terhubung ke ketiga aktor sehingga alur pemulihan kata sandi mencakup Pelanggan, Admin, dan Kurir Internal.
2. **Entity Relationship Diagram (ERD):** Entitas `users` dilengkapi atribut `failed_login_attempts` bertipe bilangan bulat dan `locked_until` bertipe tanggal-waktu untuk mencatat jumlah kegagalan masuk serta batas waktu penguncian akun sementara secara persisten di basis data.
3. **Class Diagram:** Kelas induk `User` memuat atribut `failed_login_attempts` dan `locked_until` serta metode `+lupaResetSandi()` yang diwarisi oleh kelas `Pelanggan`, `Admin`, dan `KurirInternal`, sedangkan kelas `KurirInternal` dilengkapi metode `+ubahProfilSandi()`.
4. **Activity Diagram:** Seluruh dua puluh dua diagram aktivitas telah diselaraskan dengan alur sistem berjalan. Gunakan file `ACTIVITY_DIAGRAMS_APOTEK_HADINATA.drawio` dan `ACTIVITY_DIAGRAM_NOTIFIKASI.drawio` sebagai sumber ekspor gambar terbaru, terutama untuk `AD-P01`, `AD-P03`, `AD-P04`, `AD-A06`, dan `AD-A07`.

---

## Bagian E — Penyesuaian Narasi Antarmuka & *Wireframe* (Bab 3 & Bab 4)

Jika di laporan Anda menjelaskan tampilan antarmuka atau menyertakan gambar *wireframe* dan tangkapan layar aplikasi, sesuaikan dengan pembaruan antarmuka berikut:

1. **Formulir dan Validasi Kata Sandi:** Seluruh formulir dibuat ringkas tanpa teks petunjuk berlebih di dalam kolom isian. Daftar pemeriksaan tiga syarat kata sandi dalam bahasa Indonesia muncul otomatis mulai ketikan pertama pada seluruh formulir pembuatan dan perubahan kata sandi baru, dengan tanda centang hijau langsung saat syarat terpenuhi, dan tidak ditampilkan pada halaman masuk akun.
2. **Halaman Verifikasi Kode OTP:** Proses pendaftaran dan pemulihan kata sandi menggunakan tampilan terpisah berisi enam kotak masukan angka dengan satu penghitung waktu kirim ulang selama dua menit.
3. **Tampilan Beranda, Kaki Halaman, dan Perangkat Seluler:** Kaki halaman menampilkan tiga kolom utama pada layar komputer, yaitu informasi gerai, daftar layanan, serta informasi pembayaran dan bantuan, tanpa pengulangan daftar kategori. Pada layar perangkat seluler, pengguliran mendatar dikunci agar tampilan padat, daftar kategori tersusun dalam kisi empat kolom, informasi gerai tersusun dalam dua kolom berdampingan dengan kartu konsultasi di bawahnya, kaki halaman tersusun dalam dua kolom, serta bilah navigasi bawah menandai menu aktif secara bersih melalui perubahan warna ikon dan teks.
4. **Konsultasi dan Notifikasi Keranjang:** Foto profil apoteker pada halaman konsultasi menggunakan logo resmi Apotek Hadinata, gelembung pesan dengan lampiran produk tersusun secara vertikal agar terbaca jelas pada layar sempit, dan pemberitahuan penambahan produk ke keranjang ditampilkan dalam bentuk kapsul ringkas melayang di bagian bawah layar.

---

## Bagian F — Catatan Penerapan Sistem Produksi (Opsional untuk Bab 4)

> Aplikasi web Apotek Hadinata diterapkan secara langsung pada domain `https://apotekhadinata.my.id` menggunakan layanan *Virtual Private Server* berlokasi di Jakarta dengan sistem operasi Ubuntu 24.04. Layanan peladen antarmuka dan proksi balik ditangani oleh Nginx dengan enkripsi HTTPS dari Let's Encrypt, proses antarmuka pemrograman aplikasi dikelola oleh PM2, dan penyimpanan data menggunakan MySQL 8.0. Untuk memastikan peramban selalu memuat pembaruan antarmuka terbaru tanpa tersangkut berkas lama, berkas `index.html` dikonfigurasi dengan tajuk `Cache-Control: no-cache, no-store, must-revalidate`.


---

## Bagian G — Daftar Cek Cepat di Google Docs (hasil pindai laporan terbaru)

Hasil pindai file `CAPSTONE LAP.docx` terbaru di Drive. Hanya butir di bawah ini yang masih tidak sesuai sistem; selain itu sudah sesuai.

### Teks yang masih salah

| Lokasi di laporan | Yang tertulis sekarang | Ganti dengan |
| --- | --- | --- |
| Kebutuhan fungsional registrasi | OTP berlaku 5 menit | OTP 6 angka berlaku **2 menit**, kirim ulang 2 menit (pakai teks Bagian A.1) |
| Kebutuhan fungsional lupa kata sandi | "khusus Pelanggan", OTP 15 menit | **semua peran**, 3 tahap, OTP **2 menit** (pakai teks Bagian A.3) |
| Narasi Gambar 2 | OTP 5 menit | OTP 2 menit |
| Narasi Gambar 4 | "khusus Pelanggan", OTP 15 menit | semua peran, OTP 2 menit |
| Narasi Gambar 17 | penyaring 30/90 hari, status merah/oranye/kuning | 2 kondisi: Aman (> 30 hari) dan Peringatan (≤ 30 hari) (pakai teks Bagian B) |
| Narasi Gambar 52 | karantina 30 hari dan waspada 90 hari | 2 kondisi: Aman dan Peringatan (≤ 30 hari) |
| Narasi Pengantaran Kurir (`AD-K03`) | kirim nota/pemberitahuan selesai ke WA pelanggan | nota lunas digital & notifikasi pesanan selesai tampil langsung di aplikasi web (tanpa kirim nota ke WA) |

Sudah sesuai, jangan diubah: penguncian login 5 menit (Pelanggan) dan 15 menit (Admin/Kurir), Gambar 12, Gambar 20, serta batas laju 30 kali per 15 menit.

### Gambar yang perlu diganti

Diagram (ekspor ulang dari `ACTIVITY_DIAGRAMS_APOTEK_HADINATA.drawio`):
- Gambar 2 (`AD-P01`), Gambar 4 (`AD-P03`), Gambar 5 (`AD-P04`), Gambar 17 (`AD-A06`), diagram Kelola Akun Kurir (`AD-A07`), dan diagram Antar Paket & COD (`AD-K03`).
- Use Case, ERD, dan Class Diagram: ekspor ulang dari file XML/drawio masing-masing.

Wireframe (10 gambar siap pakai di `scratch\wireframe_gen\wireframe`):

| Gambar di laporan | File |
| --- | --- |
| Gambar 26 Beranda | `01-pelanggan-beranda.png` |
| Gambar 30 Pendaftaran | `05-pelanggan-daftar.png` |
| Gambar 31 Lupa Kata Sandi | `06-pelanggan-lupa-sandi.png` |
| Gambar 32 Atur Ulang / Verifikasi OTP | `07-pelanggan-reset-sandi.png` |
| Gambar 39 Konsultasi | `14-pelanggan-konsultasi.png` |
| Gambar 41 Profil Pelanggan | `16-pelanggan-profil-alamat.png` |
| Gambar 44 Lupa Kata Sandi Admin | `19-admin-lupa-sandi.png` |
| Gambar 52 Informasi Stok | `27-admin-informasi-stok.png` |
| Gambar 60 Profil Admin | `35-admin-profil-sandi.png` |
| Gambar 66 Profil Kurir | `41-kurir-profil-modal.png` |

Gambar 69 (Implementasi Beranda) juga perlu tangkapan layar baru dari situs live karena footer tidak lagi memuat kolom Kategori.
