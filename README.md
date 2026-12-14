# Backend — Gerai Muslim (`backend-gerai-muslim`)

REST API Express.js & PostgreSQL untuk platform e-commerce mandiri **Toko Buku Anak Islami Gerai Muslim** (Capstone Project Asah 2026 — Tim `A26-CS237`).

## Tech Stack

- **Node.js (ESM)** + **Express 5**
- **PostgreSQL** (`pg`)
- **JWT (`jsonwebtoken`)** + **Bcrypt (`bcryptjs`)** (role terisolasi antara `customer` dan `admin`)
- **Multer** (upload foto produk & banner promo maks 2 MB)
- **ExcelJS** (generator laporan `.xlsx` 2-sheet dan CSV UTF-8 BOM)
- **Midtrans Snap Sandbox** + Verifikasi Webhook SHA-512 (`crypto.timingSafeEqual`)

## Setup & Menjalankan di Lokal

1. Salin berkas konfigurasi contoh dan isi kredensial PostgreSQL/JWT/Midtrans:
   ```bash
   cp .env.example .env
   ```
2. Pasang dependensi dan siapkan skema + data awal:
   ```bash
   npm install
   npm run db:setup
   ```
   *(Opsional)* Impor 117 produk katalog nyata hasil kurasi dari `src/db/scraped_catalog.json`:
   ```bash
   npm run db:import-catalog
   ```
3. Jalankan server pengembangan dan unit test:
   ```bash
   npm run dev
   npm test
   ```

## Ringkasan Endpoint Utama

- **Health:** `GET /api/health`
- **Storefront:** `GET /api/categories`, `GET /api/banners`, `GET /api/products`, `GET /api/products/:slug`
- **Auth Pelanggan:** `POST /api/auth/register`, `POST /api/auth/login`, `GET/PUT /api/auth/me`, `GET /api/auth/orders`
- **Checkout & Tracking:** `POST /api/orders`, `GET /api/orders/:orderCode`
- **Payment Gateway:** `GET /api/payments/config`, `POST /api/payments/webhook`, `POST /api/payments/sandbox/simulate`
- **Proxy Asisten AI (`AI-Service`):** `GET /api/assistant/status`, `POST /api/assistant/chat`
- **Backoffice Admin (`/api/admin/*`):**
  - Auth & Ringkasan: `POST /api/admin/auth/login`, `GET /api/admin/auth/me`, `GET /api/admin/dashboard/summary`
  - CRUD Katalog: `/api/admin/products`, `/api/admin/categories`, `/api/admin/banners`
  - Pesanan & Resi: `GET /api/admin/orders`, `GET /api/admin/orders/:id`, `PATCH /api/admin/orders/:id/status`
  - Ekspor Laporan & Analitik (`Data-Scientist`): `GET /api/admin/analytics/orders-export?format=xlsx|csv|json`

## Fitur Lanjutan (Roadmap Gelombang 1–3)

Seluruh perubahan skema bersifat idempoten. Jalankan `npm run db:migrate` pada database yang sudah berjalan
(menambah tabel `vouchers`, `partner_applications`, `admin_activity_logs`, `wishlists`, `stock_alerts`, `reviews`,
`product_images`, `articles`, kolom `orders.voucher_code`, `orders.discount_amount`, `orders.cancelled_at`, dan
`users.admin_level`). Akun admin yang sudah ada otomatis menjadi **owner**.

**Gelombang 1 — Operasional & Konversi**

- `PATCH /api/admin/products/:id/quick` — edit cepat stok/harga/harga diskon inline.
- `POST /api/admin/products/bulk-stock` (multipart `file`, `.xlsx`/`.csv`, kolom `sku` + `stok`) dan
  `GET /api/admin/products/bulk-stock/template` — impor stok massal.
- `POST /api/vouchers/validate` (pratinjau checkout) dan `voucher_code` pada `POST /api/orders` (validasi final di backend:
  aktif, masa berlaku, kuota, minimal belanja). CRUD admin: `/api/admin/vouchers`.
- `POST /api/partners/apply` (publik) dan `/api/admin/partners` — pendaftaran mitra sekolah/reseller.
- Cetak Label A6 dilakukan di frontend dari `GET /api/admin/orders/:id`.

**Gelombang 2 — Kepercayaan Pembeli & Stok Kosong**

- `GET/POST/DELETE /api/auth/wishlist`, `POST /api/products/:id/stock-alert`.
- `GET /api/products/:slug/reviews`, `GET/POST /api/auth/reviews` (hanya pesanan berstatus Selesai); rata-rata rating
  (`avg_rating`, `review_count`) ikut pada daftar & detail produk.
- `POST /api/orders/:orderCode/cancel` — batal mandiri saat Menunggu pembayaran (pemilik akun, atau pembeli tamu dengan
  nomor HP pemesan). Stok baru dikurangi saat pembayaran terkonfirmasi, jadi pesanan yang belum dibayar tidak menahan
  stok; kuota voucher yang terpakai dikembalikan.
- `GET /api/admin/orders?has_preorder=true`, `GET /api/admin/restock-requests`,
  `POST /api/admin/restock-requests/:productId/notified`.

**Gelombang 3 — Konten, Analitik & AI**

- `GET /api/products/:slug` kini memuat `images` (galeri); admin: `/api/admin/products/:id/images` (maks. 4 foto tambahan).
- `GET /api/articles`, `GET /api/articles/:slug` — Panduan per usia (5 artikel awal di-seed oleh migrasi).
- `GET /api/admin/dashboard/charts?days=7|30` — tren omzet & Top 5 buku terlaris.
- `POST /api/admin/products/:id/caption` — draft caption TikTok/WhatsApp/Website. Memanggil AI-Service
  (`AI_SERVICE_URL`, `AI_SERVICE_CAPTION_PATH`, default `/caption`; kontrak: kirim `{channel, product, rules}`, terima
  `{caption}`). Hasil yang menyebut harga selain harga asli produk ditolak dan diganti template; tanpa AI-Service tetap
  berfungsi memakai template.
- `/api/admin/customers`, `/api/admin/reviews` (sembunyikan/hapus), `/api/admin/staff`, `/api/admin/activity-logs`.
- **Multi-Admin:** level `owner` mengakses semua; level `staff` (staf pengemasan) hanya endpoint pesanan. Akun staf yang
  dinonaktifkan langsung kehilangan akses.
