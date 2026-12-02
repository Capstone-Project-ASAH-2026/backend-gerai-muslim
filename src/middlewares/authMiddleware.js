import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/validators.js';

/**
 * Middleware autentikasi dan otorisasi JWT untuk endpoint Dashboard Admin.
 */
export function requireAdmin(req, _res, next) {
  const authHeader = req.headers?.authorization || '';

  if (!authHeader.startsWith('Bearer ')) {
    return next(new AppError('Akses ditolak. Silakan login sebagai admin terlebih dahulu.', 401));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Token autentikasi tidak ditemukan.', 401));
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
