-- Skema Basis Data PostgreSQL — Platform E-Commerce Mandiri Gerai Muslim (A26-CS237)

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'admin',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(140) NOT NULL UNIQUE,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name VARCHAR(220) NOT NULL,
  slug VARCHAR(240) NOT NULL UNIQUE,
  sku VARCHAR(80) NOT NULL UNIQUE,
  publisher VARCHAR(120) NOT NULL,
  age_range VARCHAR(60) NOT NULL,
  book_format VARCHAR(80),
  price INTEGER NOT NULL CHECK (price > 0),
  discount_price INTEGER CHECK (discount_price IS NULL OR (discount_price > 0 AND discount_price < price)),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  weight_gram INTEGER NOT NULL DEFAULT 300 CHECK (weight_gram > 0),
  is_preorder BOOLEAN NOT NULL DEFAULT FALSE,
  preorder_estimate VARCHAR(120),
  description TEXT NOT NULL,
  image_url TEXT,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS banners (
  id SERIAL PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  subtitle TEXT,
  image_url TEXT,
  target_url VARCHAR(255) NOT NULL DEFAULT '/catalog',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(60) NOT NULL UNIQUE,
  customer_name VARCHAR(140) NOT NULL,
  customer_phone VARCHAR(30) NOT NULL,
  customer_email VARCHAR(160),
  shipping_address TEXT NOT NULL,
  city VARCHAR(120) NOT NULL,
  postal_code VARCHAR(20),
  subtotal_amount INTEGER NOT NULL CHECK (subtotal_amount >= 0),
  shipping_amount INTEGER NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  status VARCHAR(40) NOT NULL DEFAULT 'Menunggu pembayaran',
  payment_status VARCHAR(40) NOT NULL DEFAULT 'pending',
  payment_gateway_ref VARCHAR(120),
  snap_token VARCHAR(255),
  snap_redirect_url TEXT,
  tracking_number VARCHAR(120),
  notes TEXT,
  processed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ,
  shipped_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name_snapshot VARCHAR(220) NOT NULL,
  unit_price_snapshot INTEGER NOT NULL CHECK (unit_price_snapshot > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total INTEGER NOT NULL CHECK (line_total > 0),
  is_preorder_snapshot BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS payment_logs (
  id SERIAL PRIMARY KEY,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  order_code VARCHAR(60) NOT NULL,
  transaction_id VARCHAR(120),
  transaction_status VARCHAR(60) NOT NULL,
  payment_type VARCHAR(60),
  gross_amount INTEGER,
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  raw_payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_age_range ON products(age_range);
CREATE INDEX IF NOT EXISTS idx_products_publisher ON products(publisher);
CREATE INDEX IF NOT EXISTS idx_products_active_preorder ON products(is_active, is_preorder);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_logs_order_id ON payment_logs(order_id);

-- Migrasi idempoten v1.1.0: Profil & akun pelanggan storefront serta relasi pesanan pelanggan
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(30);
ALTER TABLE users ADD COLUMN IF NOT EXISTS default_address TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS default_city VARCHAR(120);
ALTER TABLE users ADD COLUMN IF NOT EXISTS default_postal_code VARCHAR(20);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);

-- Migrasi idempoten: Login & Daftar dengan Akun Google (OAuth 2.0 ID Token)
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub VARCHAR(120);
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(30) NOT NULL DEFAULT 'local';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;

-- Migrasi idempoten: Penghapusan akun pelanggan dengan masa tunggu 30 hari
ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_scheduled_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_users_deletion_scheduled ON users(deletion_scheduled_at) WHERE deletion_scheduled_at IS NOT NULL;

-- ============================================================================
-- Migrasi idempoten v3.3.0 — GELOMBANG 1: Quick-Win Operasional & Konversi
-- ============================================================================

-- NF-AD-03 / NF-FE-04: Voucher & kupon promo website
CREATE TABLE IF NOT EXISTS vouchers (
  id SERIAL PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  description VARCHAR(200),
  discount_type VARCHAR(10) NOT NULL CHECK (discount_type IN ('percent', 'nominal')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  min_purchase INTEGER NOT NULL DEFAULT 0 CHECK (min_purchase >= 0),
  quota INTEGER CHECK (quota IS NULL OR quota > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS voucher_code VARCHAR(40);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);

-- NF-FE-03: Pendaftaran mitra (sekolah / reseller) dari halaman /kemitraan
CREATE TABLE IF NOT EXISTS partner_applications (
  id SERIAL PRIMARY KEY,
  contact_name VARCHAR(120) NOT NULL,
  organization_name VARCHAR(160) NOT NULL,
  partner_type VARCHAR(60) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  email VARCHAR(160),
  city VARCHAR(120) NOT NULL,
  message TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'Baru',
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_partner_applications_status ON partner_applications(status);

-- Log aktivitas admin (dipakai impor stok, edit cepat, status pesanan, dan Multi-Admin)
CREATE TABLE IF NOT EXISTS admin_activity_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name VARCHAR(120),
  action VARCHAR(60) NOT NULL,
  entity VARCHAR(40),
  entity_id VARCHAR(60),
  detail JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_created_at ON admin_activity_logs(created_at DESC);

-- ============================================================================
-- Migrasi idempoten v3.3.0 — GELOMBANG 2: Kepercayaan Pembeli & Retensi Stok Kosong
-- ============================================================================

-- NF-FE-01: Wishlist pelanggan
CREATE TABLE IF NOT EXISTS wishlists (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, product_id)
);

-- NF-FE-01 / NF-AD-04: Titip kontak "Ingatkan Saya Saat Stok Ada" (sekaligus data permintaan untuk Admin)
CREATE TABLE IF NOT EXISTS stock_alerts (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  email VARCHAR(160),
  phone VARCHAR(30),
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_stock_alerts_product_pending ON stock_alerts(product_id) WHERE notified_at IS NULL;

-- NF-FE-02: Ulasan & rating pembeli terverifikasi (satu ulasan per pelanggan per produk)
CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_reviews_product_visible ON reviews(product_id) WHERE is_hidden = FALSE;

-- NF-FE-06: Batal order mandiri (selama status Menunggu pembayaran)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- ============================================================================
-- Migrasi idempoten v3.3.0 — GELOMBANG 3: Konten Edukasi, Analitik Visual & AI Tambahan
-- ============================================================================

-- NF-FE-05: Galeri multi-foto produk (sampul belakang, halaman dalam, dsb.)
CREATE TABLE IF NOT EXISTS product_images (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id, sort_order);

-- NF-FE-07: Artikel & Panduan Memilih Buku per Usia (/panduan). body = blok konten JSON
-- (heading | paragraph | products yang disematkan sebagai kartu produk di dalam bacaan)
CREATE TABLE IF NOT EXISTS articles (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  age_range VARCHAR(60) NOT NULL,
  excerpt TEXT NOT NULL,
  body JSONB NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO articles (slug, title, age_range, excerpt, body, sort_order)
VALUES
  ('memilih-buku-bayi-balita-0-3-tahun', 'Memilih Buku untuk Bayi dan Balita (0–3 Tahun)', '0-3 Tahun', 'Panduan singkat memilih buku pertama si kecil: bentuk, gambar, dan cara membacakannya dengan nyaman.', $gmjson$[{"type": "paragraph", "text": "Di usia 0–3 tahun, buku adalah mainan pertama yang mengenalkan anak pada bunyi, warna, dan kata. Anda tidak perlu menunggu anak bisa duduk tenang; membacakan buku sejak dini adalah cara sederhana menumbuhkan kedekatan sekaligus kebiasaan mencintai bacaan."}, {"type": "heading", "text": "Pilih bentuk yang ramah tangan kecil"}, {"type": "paragraph", "text": "Buku berbahan tebal (board book) dengan sudut membulat lebih tahan lama saat dipegang, dibolak-balik, bahkan dijatuhkan. Pilih gambar besar, jelas, dan tidak terlalu ramai, dengan kalimat pendek yang mudah diulang-ulang."}, {"type": "heading", "text": "Isi yang cocok untuk keluarga muslim"}, {"type": "paragraph", "text": "Doa harian pendek, pengenalan huruf hijaiyah, nama-nama benda di sekitar, hingga kisah akhlak yang sangat sederhana adalah tema yang pas. Mulailah dari satu tema, lalu tambah bertahap mengikuti minat anak."}, {"type": "heading", "text": "Cara membacakan yang menyenangkan"}, {"type": "paragraph", "text": "Cukup 5–10 menit, di waktu yang rileks seperti sebelum tidur. Biarkan anak menunjuk gambar, meniru bunyi, atau membalik halaman sendiri. Jika ia kehilangan minat, berhenti dan ulangi esok hari tanpa memaksa."}, {"type": "products", "age_range": "0-3 Tahun", "limit": 3, "title": "Buku pilihan untuk usia 0–3 tahun"}]$gmjson$::jsonb, 1),
  ('memilih-buku-anak-tk-paud-4-6-tahun', 'Memilih Buku untuk Anak TK/PAUD (4–6 Tahun)', '4-6 Tahun', 'Usia 4–6 tahun penuh rasa ingin tahu. Ini cara memilih buku yang menguatkan kosakata, akhlak, dan kecintaan pada cerita.', $gmjson$[{"type": "paragraph", "text": "Anak usia 4–6 tahun mulai mengikuti alur cerita, banyak bertanya \"kenapa\", dan senang meniru tokoh yang disukainya. Buku yang tepat membantu menjawab rasa ingin tahu itu sekaligus menanamkan nilai baik dengan cara yang menyenangkan."}, {"type": "heading", "text": "Cerita pendek dengan gambar yang bercerita"}, {"type": "paragraph", "text": "Pilih buku dengan alur sederhana, tokoh yang dekat dengan keseharian anak, dan ilustrasi yang ikut menjelaskan cerita. Gambar yang kaya detail mengajak anak menebak dan bercerita ulang dengan kata-katanya sendiri."}, {"type": "heading", "text": "Tema yang sering dibutuhkan"}, {"type": "paragraph", "text": "Kisah akhlak (jujur, berbagi, sabar), pengenalan rukun iman dan Islam dengan bahasa ringan, kisah para nabi versi anak, serta buku aktivitas seperti mewarnai dan menghubungkan titik untuk melatih motorik halus."}, {"type": "heading", "text": "Bacalah bersama, lalu ngobrol"}, {"type": "paragraph", "text": "Setelah selesai membaca, ajukan satu-dua pertanyaan terbuka seperti \"Menurutmu tokoh itu perasaannya bagaimana?\". Obrolan singkat ini lebih berharga daripada menghafal isi cerita."}, {"type": "products", "age_range": "4-6 Tahun", "limit": 3, "title": "Buku pilihan untuk usia 4–6 tahun"}]$gmjson$::jsonb, 2),
  ('memilih-buku-anak-sd-7-12-tahun', 'Memilih Buku untuk Anak Usia SD (7–12 Tahun)', '7-12 Tahun', 'Saat anak mulai membaca mandiri, buku yang tepat menjaga semangatnya. Simak cara memilih bacaan sesuai kemampuan dan minatnya.', $gmjson$[{"type": "paragraph", "text": "Usia SD adalah masa anak mulai membaca sendiri. Tantangannya bukan hanya \"bisa membaca\", tetapi menjaga agar membaca tetap terasa menyenangkan, bukan sekadar tugas."}, {"type": "heading", "text": "Sesuaikan dengan kemampuan, bukan hanya usia"}, {"type": "paragraph", "text": "Ajak anak membaca satu halaman di toko atau di rumah. Jika terlalu banyak kata yang sulit, pilih bacaan yang sedikit lebih mudah dahulu agar ia percaya diri. Naikkan tingkat kesulitannya perlahan."}, {"type": "heading", "text": "Variasikan jenis bacaan"}, {"type": "paragraph", "text": "Seri cerita bersambung, kisah sirah dan tokoh teladan, buku sains populer, hingga kumpulan doa dan adab harian memberi pengalaman membaca yang berbeda. Biarkan anak ikut memilih agar ia merasa memiliki bacaannya."}, {"type": "heading", "text": "Jadikan membaca kebiasaan keluarga"}, {"type": "paragraph", "text": "Sediakan waktu membaca bersama setelah salat atau sebelum tidur, dan biarkan anak melihat Anda juga membaca. Contoh nyata sering lebih kuat daripada nasihat."}, {"type": "products", "age_range": "7-12 Tahun", "limit": 3, "title": "Buku pilihan untuk usia 7–12 tahun"}]$gmjson$::jsonb, 3),
  ('memilih-buku-remaja-13-tahun-ke-atas', 'Memilih Buku untuk Remaja (13 Tahun ke Atas)', '13+ Tahun', 'Remaja butuh bacaan yang menghargai kecerdasannya. Berikut cara memilih buku yang relevan dengan dunia mereka.', $gmjson$[{"type": "paragraph", "text": "Remaja mulai mempertanyakan banyak hal dan ingin diperlakukan sebagai pembaca yang matang. Bacaan yang menggurui biasanya ditinggalkan, sedangkan bacaan yang jujur dan relevan lebih mudah diterima."}, {"type": "heading", "text": "Mulai dari minat mereka"}, {"type": "paragraph", "text": "Tanyakan topik yang sedang digemari: motivasi, persahabatan, sejarah, atau pengembangan diri. Dari sana, carikan buku bernuansa Islami yang membahas topik serupa dengan bahasa yang tidak kaku."}, {"type": "heading", "text": "Beri ruang memilih"}, {"type": "paragraph", "text": "Ajak remaja memilih sendiri dari beberapa pilihan yang sudah Anda saring. Rasa memiliki atas pilihannya meningkatkan peluang buku itu benar-benar dibaca sampai habis."}, {"type": "products", "age_range": "13+ Tahun", "limit": 3, "title": "Buku pilihan untuk remaja"}]$gmjson$::jsonb, 4),
  ('buku-parenting-dan-panduan-untuk-orang-tua-guru', 'Buku Parenting dan Panduan untuk Orang Tua & Guru', 'Parenting & Umum', 'Bukan hanya anak yang perlu bacaan. Orang tua dan guru juga butuh referensi untuk mendampingi tumbuh kembang anak.', $gmjson$[{"type": "paragraph", "text": "Mendampingi anak adalah proses belajar yang tidak pernah selesai. Buku parenting dan panduan pendidikan membantu orang tua serta guru menemukan cara baru ketika cara lama terasa buntu."}, {"type": "heading", "text": "Pilih sesuai kebutuhan saat ini"}, {"type": "paragraph", "text": "Jika sedang menghadapi tantangan tertentu, misalnya membangun rutinitas ibadah, mengelola emosi anak, atau menumbuhkan minat baca, cari buku yang fokus pada satu topik itu agar langsung bisa dipraktikkan."}, {"type": "heading", "text": "Satu ide, satu minggu"}, {"type": "paragraph", "text": "Alih-alih mencoba semua saran sekaligus, pilih satu ide dari buku dan jalankan selama seminggu. Catat apa yang berubah, lalu lanjutkan atau ganti pendekatan."}, {"type": "products", "age_range": "Parenting & Umum", "limit": 3, "title": "Buku pilihan untuk orang tua & guru"}]$gmjson$::jsonb, 5)
ON CONFLICT (slug) DO NOTHING;

-- NF-AD-08: Multi-Admin (Owner vs Staf). Admin yang sudah ada otomatis menjadi 'owner'.
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_level VARCHAR(20) NOT NULL DEFAULT 'owner';
