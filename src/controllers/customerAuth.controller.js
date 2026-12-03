import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { ACCOUNT_DELETION_GRACE_DAYS } from '../services/accountDeletion.service.js';
import { isGoogleAuthConfigured, verifyGoogleIdToken } from '../services/googleAuth.service.js';
import {
  AppError,
  validateCustomerProfilePayload,
  validateCustomerRegisterPayload,
} from '../utils/validators.js';

const CUSTOMER_SELECT_COLUMNS =
  'id, name, email, phone, default_address, default_city, default_postal_code, role, auth_provider, avatar_url, deletion_requested_at, deletion_scheduled_at, created_at';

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
    deletion_requested_at: row.deletion_requested_at || null,
    deletion_scheduled_at: row.deletion_scheduled_at || null,
    created_at: row.created_at,
  };
}

function isDeletionExpired(user) {
  if (!user?.deletion_scheduled_at) return false;
  return new Date(user.deletion_scheduled_at).getTime() <= Date.now();
}

function isWithinDeletionGrace(user) {
  if (!user?.deletion_scheduled_at) return false;
  return new Date(user.deletion_scheduled_at).getTime() > Date.now();
}

async function deleteExpiredCustomerAccount(dbQuery, userId) {
  await dbQuery(`DELETE FROM users WHERE id = $1 AND role = 'customer'`, [userId]);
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
    `SELECT id, role, deletion_scheduled_at FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [payload.email]
  );

  if (existing.rowCount > 0) {
    const existingUser = existing.rows[0];
    if (existingUser.role === 'customer' && isDeletionExpired(existingUser)) {
      await deleteExpiredCustomerAccount(query, existingUser.id);
    } else if (existingUser.role === 'customer' && isWithinDeletionGrace(existingUser)) {
      throw new AppError(
        'Email ini sedang dalam masa tunggu penghapusan 30 hari. Silakan masuk (login) untuk membatalkan penghapusan dan mengaktifkan kembali akun Anda.',
        409,
        [{ field: 'email', message: 'Akun dalam masa tunggu penghapusan' }]
      );
    } else {
      throw new AppError('Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.', 409, [
        { field: 'email', message: 'Email sudah terdaftar' },
      ]);
    }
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
 * Logika inti verifikasi login email + kata sandi pelanggan.
 * Jika akun sedang dalam masa tunggu hapus < 30 hari dan kredensial valid, penghapusan dibatalkan otomatis.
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

  let user = result.rows[0];
  if (!user) {
    throw new AppError('Email atau kata sandi salah', 401);
  }

  if (user.role === 'customer' && isDeletionExpired(user)) {
    await deleteExpiredCustomerAccount(dbQuery, user.id);
    throw new AppError('Email atau kata sandi salah', 401);
  }

  const hasPendingDeletion = user.role === 'customer' && isWithinDeletionGrace(user);
  if (!user.is_active && !hasPendingDeletion) {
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

  let deletionCancelled = false;
  if (hasPendingDeletion) {
    const cancelRes = await dbQuery(
      `UPDATE users
       SET deletion_requested_at = NULL,
           deletion_scheduled_at = NULL,
           is_active = TRUE,
           updated_at = NOW()
       WHERE id = $1 AND role = 'customer'
       RETURNING ${CUSTOMER_SELECT_COLUMNS}`,
      [user.id]
    );
    if (cancelRes.rows?.[0]) {
      user = cancelRes.rows[0];
    }
    deletionCancelled = true;
  }

  const token = signCustomerToken(user);
  return { token, user: serializeCustomer(user), deletion_cancelled: deletionCancelled };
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
    message: data.deletion_cancelled
      ? 'Selamat datang kembali! Pengajuan penghapusan akun Anda telah dibatalkan otomatis.'
      : 'Login berhasil',
    data,
  });
}

/**
 * Logika inti Masuk / Daftar dengan Akun Google sesuai mode:
 * - mode='login': hanya mengizinkan akun customer yang sudah terdaftar; jika belum terdaftar kembalikan 404 GOOGLE_ACCOUNT_NOT_REGISTERED.
 * - mode='register': membuat akun baru jika belum terdaftar (201) atau langsung masuk jika sudah terdaftar (200).
 * - Jika masih dalam masa tunggu hapus (<30 hari), langsung membatalkan penghapusan akun otomatis.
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

  if (user && user.role === 'customer' && isDeletionExpired(user)) {
    await deleteExpiredCustomerAccount(dbQuery, user.id);
    user = null;
  }

  if (user) {
    const hasPendingDeletion = user.role === 'customer' && isWithinDeletionGrace(user);

    if (!user.is_active && !hasPendingDeletion) {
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

    if (hasPendingDeletion || needsLinkOrAvatarUpdate) {
      const updatedRes = await dbQuery(
        `UPDATE users
         SET deletion_requested_at = NULL,
             deletion_scheduled_at = NULL,
             is_active = TRUE,
             google_sub = COALESCE(google_sub, $1),
             avatar_url = COALESCE($2, avatar_url),
             updated_at = NOW()
         WHERE id = $3
         RETURNING ${CUSTOMER_SELECT_COLUMNS}`,
        [googleProfile.googleSub, googleProfile.avatarUrl, user.id]
      );
      if (updatedRes.rows?.[0]) {
        user = updatedRes.rows[0];
      }
    }

    const token = signCustomerToken(user);
    return {
      httpStatus: 200,
      payload: {
        status: 'ok',
        message: hasPendingDeletion
          ? 'Selamat datang kembali! Pengajuan penghapusan akun Anda telah dibatalkan otomatis.'
          : normalizedMode === 'register'
          ? 'Akun Google Anda sudah terdaftar. Anda langsung masuk ke akun Gerai Muslim.'
          : 'Login dengan Google berhasil.',
        data: {
          token,
          user: serializeCustomer(user),
          is_new_user: false,
          deletion_cancelled: hasPendingDeletion,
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
        deletion_cancelled: false,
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
 * Logika inti pengajuan hapus akun pelanggan dengan masa tunggu 30 hari.
 */
export async function processAccountDeletionRequest(
  { userId, password, confirmationText },
  deps = {}
) {
  const dbQuery = deps.dbQuery || query;
  const normalizedConfirm = String(confirmationText || '').trim().toUpperCase();

  if (normalizedConfirm !== 'HAPUS') {
    throw new AppError('Ketik kata HAPUS untuk mengonfirmasi penghapusan akun.', 400, [
      { field: 'confirmation_text', message: 'Ketik HAPUS untuk konfirmasi' },
    ]);
  }

  const userRes = await dbQuery(
    `SELECT id, name, email, role, is_active, password_hash, auth_provider, deletion_scheduled_at
     FROM users
     WHERE id = $1 AND role = 'customer'
     LIMIT 1`,
    [userId]
  );

  const user = userRes.rows[0];
  if (!user || !user.is_active || user.deletion_scheduled_at) {
    throw new AppError('Akun pelanggan tidak ditemukan atau sedang tidak aktif.', 401);
  }

  if (user.password_hash) {
    const rawPassword = typeof password === 'string' ? password : '';
    if (!rawPassword) {
      throw new AppError('Masukkan kata sandi Anda untuk mengonfirmasi penghapusan akun.', 400, [
        { field: 'password', message: 'Kata sandi wajib diisi' },
      ]);
    }
    const validPassword = await bcrypt.compare(rawPassword, user.password_hash);
    if (!validPassword) {
      throw new AppError('Kata sandi yang Anda masukkan salah.', 401, [
        { field: 'password', message: 'Kata sandi salah' },
      ]);
    }
  }

  const activeOrderRes = await dbQuery(
    `SELECT COUNT(*)::int AS active_count
     FROM orders
     WHERE user_id = $1 AND status IN ('Dibayar', 'Diproses', 'Dikirim')`,
    [userId]
  );

  if (Number(activeOrderRes.rows[0]?.active_count || 0) > 0) {
    throw new AppError(
      'Anda masih memiliki pesanan yang sedang diproses atau dikirim. Selesaikan pesanan terlebih dahulu sebelum mengajukan hapus akun.',
      409
    );
  }

  const updateRes = await dbQuery(
    `UPDATE users
     SET deletion_requested_at = NOW(),
         deletion_scheduled_at = NOW() + INTERVAL '30 days',
         is_active = FALSE,
         updated_at = NOW()
     WHERE id = $1 AND role = 'customer'
     RETURNING id, email, deletion_requested_at, deletion_scheduled_at`,
    [userId]
  );

  const scheduled = updateRes.rows[0];
  return {
    grace_period_days: ACCOUNT_DELETION_GRACE_DAYS,
    deletion_requested_at: scheduled?.deletion_requested_at || null,
    deletion_scheduled_at: scheduled?.deletion_scheduled_at || null,
  };
}

/**
 * POST /api/auth/me/delete-request
 * Mengajukan penghapusan akun pelanggan dengan masa tenggang 30 hari.
 */
export async function requestCustomerAccountDeletion(req, res) {
  const data = await processAccountDeletionRequest({
    userId: req.user.id,
    password: req.body?.password,
    confirmationText: req.body?.confirmation_text,
  });

  res.status(200).json({
    status: 'ok',
    message:
      'Pengajuan penghapusan akun diterima. Akun Anda akan dihapus permanen dalam 30 hari, kecuali Anda masuk kembali sebelum batas waktu tersebut.',
    data,
  });
}

/**
 * GET /api/auth/me
 * Mengembalikan profil lengkap pelanggan yang sedang login.
 */
export async function getCustomerProfile(req, res) {
  const result = await query(
    `SELECT ${CUSTOMER_SELECT_COLUMNS}
     FROM users
     WHERE id = $1 AND role = 'customer' AND is_active = TRUE AND deletion_scheduled_at IS NULL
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
     WHERE id = $6 AND role = 'customer' AND is_active = TRUE AND deletion_scheduled_at IS NULL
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
  const userCheck = await query(
    `SELECT id FROM users
     WHERE id = $1 AND role = 'customer' AND is_active = TRUE AND deletion_scheduled_at IS NULL
     LIMIT 1`,
    [req.user.id]
  );
  if (userCheck.rowCount === 0) {
    throw new AppError('Akun pelanggan tidak ditemukan atau tidak aktif', 401);
  }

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
