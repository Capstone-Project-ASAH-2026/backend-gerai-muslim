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
