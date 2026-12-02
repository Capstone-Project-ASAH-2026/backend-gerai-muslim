import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import {
  AppError,
  validateCustomerProfilePayload,
  validateCustomerRegisterPayload,
} from '../utils/validators.js';

function signCustomerToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function serializeCustomer(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || null,
    default_address: row.default_address || null,
    default_city: row.default_city || null,
    default_postal_code: row.default_postal_code || null,
    role: row.role,
    created_at: row.created_at,
  };
}

/**
 * POST /api/auth/register
 * Mendaftarkan akun pelanggan baru (role = 'customer') dan langsung mengembalikan JWT.
 */
export async function registerCustomer(req, res) {
  const payload = validateCustomerRegisterPayload(req.body);

  const existing = await query(
    `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [payload.email]
  );

  if (existing.rowCount > 0) {
    throw new AppError('Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.', 409, [
      { field: 'email', message: 'Email sudah terdaftar' },
    ]);
  }

  const passwordHash = await bcrypt.hash(payload.password, 10);

  const insertRes = await query(
    `INSERT INTO users (name, email, phone, password_hash, role, is_active)
     VALUES ($1, $2, $3, $4, 'customer', TRUE)
     RETURNING id, name, email, phone, default_address, default_city, default_postal_code, role, created_at`,
    [payload.name, payload.email, payload.phone, passwordHash]
  );

  const user = insertRes.rows[0];
  const token = signCustomerToken(user);

  res.status(201).json({
    status: 'ok',
    message: 'Pendaftaran akun berhasil. Selamat datang di Gerai Muslim!',
    data: {
      token,
      user: serializeCustomer(user),
    },
  });
}

/**
 * POST /api/auth/login
 * Memverifikasi kredensial akun pelanggan dan mengembalikan JWT Bearer token.
 */
export async function loginCustomer(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const errors = [];
  if (!email) errors.push({ field: 'email', message: 'Email wajib diisi' });
  if (!password) errors.push({ field: 'password', message: 'Kata sandi wajib diisi' });

  if (errors.length > 0) {
    throw new AppError('Email dan kata sandi wajib diisi', 400, errors);
  }

  const result = await query(
    `SELECT id, name, email, phone, default_address, default_city, default_postal_code,
            password_hash, role, is_active, created_at
     FROM users
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [email]
  );

  const user = result.rows[0];
  if (!user || !user.is_active) {
    throw new AppError('Email atau kata sandi salah', 401);
  }

  const isPasswordMatch = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordMatch) {
    throw new AppError('Email atau kata sandi salah', 401);
  }

  if (user.role !== 'customer') {
    throw new AppError('Akun ini bukan akun pelanggan. Silakan gunakan halaman login yang sesuai.', 403);
  }

  const token = signCustomerToken(user);

  res.status(200).json({
    status: 'ok',
    message: 'Login berhasil',
    data: {
      token,
      user: serializeCustomer(user),
    },
  });
}

/**
 * GET /api/auth/me
 * Mengembalikan profil lengkap pelanggan yang sedang login.
 */
export async function getCustomerProfile(req, res) {
  const result = await query(
    `SELECT id, name, email, phone, default_address, default_city, default_postal_code, role, created_at
     FROM users
     WHERE id = $1 AND role = 'customer' AND is_active = TRUE
     LIMIT 1`,
    [req.user.id]
  );

  if (result.rowCount === 0) {
    throw new AppError('Akun pelanggan tidak ditemukan atau tidak aktif', 401);
  }

  res.status(200).json({
    status: 'ok',
    data: serializeCustomer(result.rows[0]),
  });
}

/**
 * PUT /api/auth/me
 * Memperbarui profil dan alamat pengiriman default pelanggan.
 */
export async function updateCustomerProfile(req, res) {
  const payload = validateCustomerProfilePayload(req.body);

  const result = await query(
    `UPDATE users
     SET name = $1,
         phone = $2,
         default_address = $3,
         default_city = $4,
         default_postal_code = $5,
         updated_at = NOW()
     WHERE id = $6 AND role = 'customer' AND is_active = TRUE
     RETURNING id, name, email, phone, default_address, default_city, default_postal_code, role, created_at`,
    [
      payload.name,
      payload.phone,
      payload.default_address,
      payload.default_city,
      payload.default_postal_code,
      req.user.id,
    ]
  );

  if (result.rowCount === 0) {
    throw new AppError('Akun pelanggan tidak ditemukan atau tidak aktif', 404);
  }

  res.status(200).json({
    status: 'ok',
    message: 'Profil akun berhasil diperbarui',
    data: serializeCustomer(result.rows[0]),
  });
}

/**
 * GET /api/auth/orders
 * Mengambil seluruh riwayat pesanan milik pelanggan yang sedang login beserta item-itemnya.
 */
export async function getCustomerOrders(req, res) {
  const ordersRes = await query(
    `SELECT
       id, order_code, customer_name, customer_phone, city,
       subtotal_amount, shipping_amount, total_amount,
       status, payment_status, tracking_number, notes,
       paid_at, shipped_at, completed_at, created_at
     FROM orders
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [req.user.id]
  );

  const orders = ordersRes.rows;
  if (orders.length === 0) {
    res.status(200).json({ status: 'ok', data: [] });
    return;
  }

  const orderIds = orders.map((order) => order.id);
  const itemsRes = await query(
    `SELECT
       id, order_id, product_id, product_name_snapshot,
       unit_price_snapshot, quantity, line_total, is_preorder_snapshot
     FROM order_items
     WHERE order_id = ANY($1::int[])
     ORDER BY id ASC`,
    [orderIds]
  );

  const itemsByOrder = new Map();
  for (const item of itemsRes.rows) {
    if (!itemsByOrder.has(item.order_id)) {
      itemsByOrder.set(item.order_id, []);
    }
    itemsByOrder.get(item.order_id).push(item);
  }

  const enriched = orders.map((order) => ({
    ...order,
    items: itemsByOrder.get(order.id) || [],
  }));

  res.status(200).json({
    status: 'ok',
    data: enriched,
  });
}
