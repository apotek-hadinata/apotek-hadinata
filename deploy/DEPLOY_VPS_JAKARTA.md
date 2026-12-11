# Panduan Deploy Cepat — VPS Region Jakarta (Ubuntu 22.04 / 24.04)

Panduan ini untuk satu VPS Jakarta (mis. **Biznet Gio NEO Lite** atau **IDCloudHost**, minimal **2 GB RAM**) yang menjalankan **Frontend (Nginx) + Backend (Node.js 22 + PM2) + MySQL 8 + folder `uploads/`** pada satu server yang sama.

---

## 1. Persiapan Awal (Sebelum SSH)
1. Sewa VPS **Region Jakarta**, OS **Ubuntu 24.04 LTS** (atau 22.04 LTS), minimal **2 GB RAM**.
2. *(Disarankan)* Beli domain murah `.my.id` (~Rp 20rb/tahun), lalu buat DNS **A Record**:
   - `@` → `<IP_VPS_KAMU>`
   - `www` → `<IP_VPS_KAMU>`
3. Pastikan kode terbaru sudah di-push ke Git (GitLab/GitHub).

---

## 2. Install Node.js 22, MySQL 8, Nginx, PM2, & Certbot
Masuk ke VPS lewat SSH (`ssh root@<IP_VPS_KAMU>`), lalu jalankan:

```bash
apt update && apt upgrade -y
apt install -y curl git nginx mysql-server ufw certbot python3-certbot-nginx

# Install Node.js 22 LTS & PM2
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
npm install -g pm2

# Buka firewall hanya untuk SSH, HTTP, HTTPS
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
```

---

## 3. Buat Database MySQL Khusus
```bash
mysql -e "CREATE DATABASE IF NOT EXISTS apotek CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -e "CREATE USER IF NOT EXISTS 'apotek_user'@'localhost' IDENTIFIED BY 'GANTI_PASSWORD_DB_KUAT';"
mysql -e "GRANT ALL PRIVILEGES ON apotek.* TO 'apotek_user'@'localhost';"
mysql -e "FLUSH PRIVILEGES;"
```

---

## 4. Clone Proyek & Jalankan Backend (PM2)
```bash
mkdir -p /var/www
cd /var/www
git clone <URL_REPO_GIT_KAMU> apotek-hadinata
cd /var/www/apotek-hadinata/backend

npm ci --omit=dev
cp .env.example .env
nano .env
```

Isi minimal `backend/.env` di server (buat `JWT_SECRET` acak lewat `openssl rand -hex 32`):
```env
PORT=3000
NODE_ENV=production

DB_USERNAME=apotek_user
DB_PASSWORD=GANTI_PASSWORD_DB_KUAT
DB_NAME=apotek
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DIALECT=mysql

JWT_SECRET=ISI_HASIL_OPENSSL_RAND_HEX_32
JWT_EXPIRES_IN=7d

MIDTRANS_IS_PRODUCTION=false
MIDTRANS_SERVER_KEY=ISI_SERVER_KEY_SANDBOX_MIDTRANS
MIDTRANS_CLIENT_KEY=ISI_CLIENT_KEY_SANDBOX_MIDTRANS

FRONTEND_URL=https://domainkamu.my.id
CORS_ORIGIN=https://domainkamu.my.id,https://www.domainkamu.my.id
```

Jalankan migrasi, seeder data awal, dan nyalakan backend permanen dengan PM2:
```bash
npm run db:migrate
npm run db:seed
pm2 start server.js --name apotek-api
pm2 save
pm2 startup
```

Cek cepat backend:
```bash
curl http://127.0.0.1:3000/health
```
Harus mengembalikan `"status":"ok","database":"connected"`.

---

## 5. Build Frontend & Aktifkan Nginx
File `frontend/.env.production` sudah disiapkan dengan `VITE_API_BASE_URL=/api`, sehingga semua request API & foto `/uploads/` otomatis lewat domain yang sama.

```bash
cd /var/www/apotek-hadinata/frontend
npm ci
npm run build

# Pasang konfigurasi Nginx
cp /var/www/apotek-hadinata/deploy/nginx-apotek-hadinata.conf /etc/nginx/sites-available/apotek-hadinata
nano /etc/nginx/sites-available/apotek-hadinata
# Ganti "domainkamu.my.id" menjadi domain milikmu (atau IP VPS jika belum pakai domain)

ln -sf /etc/nginx/sites-available/apotek-hadinata /etc/nginx/sites-enabled/apotek-hadinata
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
```

---

## 6. Pasang HTTPS Gratis (Jika Sudah Pakai Domain)
```bash
certbot --nginx -d domainkamu.my.id -d www.domainkamu.my.id
```

---

## 7. Sambungkan Webhook Midtrans Sandbox
Di Dashboard Midtrans Sandbox → **Settings → Payment → Notification URL**, isi:
```text
https://domainkamu.my.id/api/webhooks/midtrans
```

---

## 8. Cara Update Cepat di Masa Depan
```bash
cd /var/www/apotek-hadinata
git pull
cd backend && npm ci --omit=dev && npm run db:migrate && pm2 restart apotek-api
cd ../frontend && npm ci && npm run build
```
