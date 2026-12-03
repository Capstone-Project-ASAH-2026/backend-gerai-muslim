import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { isGoogleAuthConfigured, verifyGoogleIdToken } from '../services/googleAuth.service.js';
import {
  AppError,
  validateCustomerProfilePayload,
  validateCustomerRegisterPayload,
} from '../utils/validators.js';

const CUSTOMER_SELECT_COLUMNS =
  'id, name, email, phone, default_address, default_city, default_postal_code, role, auth_provider, avatar_url, created_at';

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
    auth_provider: row.auth_provider || 'local',
    avatar_url: row.avatar_url || null,
    created_at: row.created_at,
  };
}

/**
 * GET /api/auth/config
 * Mengembalikan konfigurasi autentikasi publik pelanggan (mis. Google Sign-In Client ID).
 */
export async function getCustomerAuthConfig(_req, res) {
  res.status(200).json({
    status: 'ok',
    data: {
      google_enabled: isGoogleAuthConfigured(),
      google_client_id: env.googleClientId || null,
    },
  });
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
    `INSERT INTO users (name, email, phone, password_hash, role, auth_provider, is_active)
     VALUES ($1, $2, $3, $4, 'customer', 'local', TRUE)
     RETURNING ${CUSTOMER_SELECT_COLUMNS}`,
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
 * Logika inti verifikasi login email + kata sandi pelanggan (dipisahkan agar mudah diuji unit).
 */
export async function authenticateCustomerPassword({ email, password }, deps = {}) {
  const dbQuery = deps.dbQuery || query;
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  const errors = [];
  if (!normalizedEmail) errors.push({ field: 'email', message: 'Email wajib diisi' });
  if (!rawPassword) errors.push({ field: 'password', message: 'Kata sandi wajib diisi' });

  if (errors.length > 0) {
    throw new AppError('Email dan kata sandi wajib diisi', 400, errors);
  }

  const result = await dbQuery(
    `SELECT ${CUSTOMER_SELECT_COLUMNS}, password_hash, is_active
     FROM users
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [normalizedEmail]
  );

  const user = result.rows[0];
  if (!user || !user.is_active) {
    throw new AppError('Email atau kata sandi salah', 401);
  }

  if (!user.password_hash) {
    throw new AppError(
      'Akun ini terdaftar menggunakan Google. Silakan klik tombol "Masuk dengan Google" untuk melanjutkan.',
      401
    );
  }

  const isPasswordMatch = await bcrypt.compare(rawPassword, user.password_hash);
  if (!isPasswordMatch) {
    throw new AppError('Email atau kata sandi salah', 401);
  }

  if (user.role !== 'customer') {
    throw new AppError('Akun ini bukan akun pelanggan. Silakan gunakan halaman login yang sesuai.', 403);
  }

  const token = signCustomerToken(user);
  return { token, user: serializeCustomer(user) };
}

/**
 * POST /api/auth/login
 * Memverifikasi kredensial akun pelanggan dan mengembalikan JWT Bearer token.
 */
export async function loginCustomer(req, res) {
  const data = await authenticateCustomerPassword({
    email: req.body?.email,
    password: req.body?.password,
  });

  res.status(200).json({
    status: 'ok',
    message: 'Login berhasil',
    data,
  });
}

/**
 * Logika inti Masuk / Daftar dengan Akun Google sesuai mode:
 * - mode='login': hanya mengizinkan akun customer yang sudah terdaftar; jika belum terdaftar kembalikan 404 GOOGLE_ACCOUNT_NOT_REGISTERED.
 * - mode='register': membuat akun baru jika belum terdaftar (201) atau langsung masuk jika sudah terdaftar (200).
 */
export async function processGoogleAuth({ credential, mode }, deps = {}) {
  const verifyToken = deps.verifyToken || verifyGoogleIdToken;
  const dbQuery = deps.dbQuery || query;
  const normalizedMode = mode === 'register' ? 'register' : 'login';

  const googleProfile = await verifyToken(credential);

  const existingRes = await dbQuery(
    `SELECT ${CUSTOMER_SELECT_COLUMNS}, google_sub, is_active
     FROM users
     WHERE google_sub = $1 OR LOWER(email) = $2
     LIMIT 1`,
    [googleProfile.googleSub, googleProfile.email]
  );

  let user = existingRes.rows[0];

  if (user) {
    if (!user.is_active) {
      throw new AppError('Akun Anda sedang tidak aktif. Silakan hubungi admin toko.', 401);
    }
    if (user.role !== 'customer') {
      throw new AppError(
        'Akun ini bukan akun pelanggan. Silakan gunakan halaman login admin.',
        403
      );
    }

    const needsLinkOrAvatarUpdate =
      !user.google_sub || (googleProfile.avatarUrl && user.avatar_url !== googleProfile.avatarUrl);

    if (needsLinkOrAvatarUpdate) {
      const updatedRes = await dbQuery(
        `UPDATE users
         SET google_sub = COALESCE(google_sub, $1),
             avatar_url = COALESCE($2, avatar_url),
             updated_at = NOW()
         WHERE id = $3
         RETURNING ${CUSTOMER_SELECT_COLUMNS}`,
        [googleProfile.googleSub, googleProfile.avatarUrl, user.id]
      );
      if (updatedRes.rows[0]) {
        user = updatedRes.rows[0];
      }
    }

    const token = signCustomerToken(user);
    return {
      httpStatus: 200,
      payload: {
        status: 'ok',
        message:
          normalizedMode === 'register'
            ? 'Akun Google Anda sudah terdaftar. Anda langsung masuk ke akun Gerai Muslim.'
            : 'Login dengan Google berhasil.',
        data: {
          token,
          user: serializeCustomer(user),
          is_new_user: false,
        },
      },
    };
  }

  if (normalizedMode === 'login') {
    return {
      httpStatus: 404,
      payload: {
        status: 'error',
        code: 'GOOGLE_ACCOUNT_NOT_REGISTERED',
        message: `Akun Google (${googleProfile.email}) belum terdaftar di Gerai Muslim. Silakan daftar terlebih dahulu.`,
        data: {
          name: googleProfile.name,
          email: googleProfile.email,
        },
      },
    };
  }

  const insertRes = await dbQuery(
    `INSERT INTO users (
       name, email, password_hash, role, is_active, google_sub, auth_provider, avatar_url
     )
     VALUES ($1, $2, NULL, 'customer', TRUE, $3, 'google', $4)
     RETURNING ${CUSTOMER_SELECT_COLUMNS}`,
    [googleProfile.name, googleProfile.email, googleProfile.googleSub, googleProfile.avatarUrl]
  );

  const createdUser = insertRes.rows[0];
  const token = signCustomerToken(createdUser);

  return {
    httpStatus: 201,
    payload: {
      status: 'ok',
      message: 'Pendaftaran dengan Google berhasil. Selamat datang di Gerai Muslim!',
      data: {
        token,
        user: serializeCustomer(createdUser),
        is_new_user: true,
      },
    },
  };
}

/**
 * POST /api/auth/google
 * Menangani masuk atau daftar pelanggan menggunakan ID Token Google Identity Services.
 */
export async function authenticateCustomerWithGoogle(req, res) {
  const result = await processGoogleAuth({
    credential: req.body?.credential,
    mode: req.body?.mode,
  });

  return res.status(result.httpStatus).json(result.payload);
}

/**
 * GET /api/auth/me
 * Mengembalikan profil lengkap pelanggan yang sedang login.
 */
export async function getCustomerProfile(req, res) {
  const result = await query(
    `SELECT ${CUSTOMER_SELECT_COLUMNS}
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
     RETURNING ${CUSTOMER_SELECT_COLUMNS}`,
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
