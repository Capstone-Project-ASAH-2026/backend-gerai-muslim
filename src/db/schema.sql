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
