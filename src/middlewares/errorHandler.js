import multer from 'multer';
import { AppError } from '../utils/validators.js';

/**
 * Middleware untuk menangani endpoint yang tidak ditemukan (404).
 */
export function notFoundHandler(req, res) {
  res.status(404).json({
    status: 'error',
    message: `Endpoint tidak ditemukan: ${req.method} ${req.originalUrl}`,
  });
}

/**
 * Middleware error handler global Express.
 */
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    const payload = {
      status: 'error',
      message: err.message,
    };
    if (err.errors && err.errors.length > 0) {
      payload.errors = err.errors;
    }
    return res.status(err.statusCode).json(payload);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        status: 'error',
        message: 'Ukuran file gambar melebihi batas maksimal 2 MB',
        errors: [{ field: 'image', message: 'Ukuran file maksimal 2 MB' }],
      });
    }
    return res.status(400).json({
      status: 'error',
      message: `Gagal mengunggah file: ${err.message}`,
    });
  }

  if (err?.message?.includes('DATABASE_URL belum dikonfigurasi')) {
    return res.status(503).json({
      status: 'error',
      message: 'Database belum dikonfigurasi. Mohon lengkapi DATABASE_URL pada backend/.env.',
    });
  }

  if (err?.code === '23505') {
    return res.status(409).json({
      status: 'error',
      message: 'Data duplikat terdeteksi (nilai unik seperti slug, SKU, atau email sudah digunakan).',
    });
  }

  if (err?.code === '22P02' || err?.code === '23503') {
    return res.status(400).json({
      status: 'error',
      message: 'Format parameter atau referensi data tidak valid.',
    });
  }

  const statusCode = err?.statusCode || 500;
  return res.status(statusCode).json({
    status: 'error',
    message: err?.message || 'Terjadi kesalahan internal pada server',
  });
}
