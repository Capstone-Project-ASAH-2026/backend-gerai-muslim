import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/validators.js';

function extractBearerToken(req) {
  const authHeader = req.headers?.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

/**
 * Middleware autentikasi dan otorisasi JWT untuk endpoint Dashboard Admin.
 */
export function requireAdmin(req, _res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    return next(new AppError('Akses ditolak. Silakan login sebagai admin terlebih dahulu.', 401));
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    if (decoded.role !== 'admin') {
      return next(new AppError('Anda tidak memiliki hak akses admin.', 403));
    }

    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
      level: decoded.level || 'owner',
    };

    return next();
  } catch {
    return next(new AppError('Token autentikasi tidak valid atau sudah kedaluwarsa.', 401));
  }
}

/**
 * Memastikan akun admin/staf masih aktif dan memakai level terbaru dari database, sehingga
 * penonaktifan staf atau perubahan hak akses berlaku seketika (tidak menunggu token kedaluwarsa).
 */
export async function ensureAdminActive(req, _res, next) {
  try {
    const result = await query(
      "SELECT is_active, admin_level FROM users WHERE id = $1 AND role = 'admin' LIMIT 1",
      [req.user.id]
    );
    const row = result.rows[0];
    if (!row || !row.is_active) {
      return next(new AppError('Akun admin tidak aktif. Hubungi Pemilik Toko.', 401));
    }
    req.user.level = row.admin_level || 'owner';
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Membatasi endpoint tertentu hanya untuk Pemilik Toko (staf pengemasan tidak boleh mengakses).
 */
export function requireOwner(req, _res, next) {
  if (req.user?.level !== 'owner') {
    return next(new AppError('Fitur ini hanya tersedia untuk Pemilik Toko.', 403));
  }
  return next();
}

/**
 * Middleware autentikasi JWT khusus akun pelanggan storefront.
 */
export function requireCustomer(req, _res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    return next(new AppError('Silakan masuk ke akun pelanggan Anda terlebih dahulu.', 401));
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    if (decoded.role !== 'customer') {
      return next(new AppError('Endpoint ini khusus untuk akun pelanggan.', 403));
    }

    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
    };

    return next();
  } catch {
    return next(new AppError('Sesi login pelanggan tidak valid atau sudah kedaluwarsa.', 401));
  }
}

/**
 * Middleware autentikasi opsional (misalnya pada checkout agar pelanggan yang login
 * otomatis terhubung ke pesanannya, sementara pembeli tamu tetap bisa checkout).
 */
export function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
    };
  } catch {
    req.user = undefined;
  }

  return next();
}
