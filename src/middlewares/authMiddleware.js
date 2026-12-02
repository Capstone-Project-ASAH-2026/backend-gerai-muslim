import jwt from 'jsonwebtoken';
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
    };

    return next();
  } catch {
    return next(new AppError('Token autentikasi tidak valid atau sudah kedaluwarsa.', 401));
  }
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
