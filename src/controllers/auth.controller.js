import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/validators.js';

/**
 * POST /api/admin/auth/login
 * Memverifikasi kredensial admin dan menerbitkan JWT Bearer token.
 */
export async function loginAdmin(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const errors = [];
  if (!email) errors.push({ field: 'email', message: 'Email wajib diisi' });
  if (!password) errors.push({ field: 'password', message: 'Kata sandi wajib diisi' });

  if (errors.length > 0) {
    throw new AppError('Email dan kata sandi wajib diisi', 400, errors);
  }

  const result = await query(
    `SELECT id, name, email, password_hash, role, is_active, admin_level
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

  if (user.role !== 'admin') {
    throw new AppError('Akun ini tidak memiliki hak akses admin', 403);
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role, level: user.admin_level || 'owner' },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  res.status(200).json({
    status: 'ok',
    message: 'Login admin berhasil',
    data: {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        admin_level: user.admin_level || 'owner',
      },
    },
  });
}

/**
 * GET /api/admin/auth/me
 * Mengembalikan profil admin yang sedang login berdasarkan token JWT.
 */
export async function getCurrentAdmin(req, res) {
  const result = await query(
    `SELECT id, name, email, role, admin_level, is_active, created_at
     FROM users
     WHERE id = $1 AND is_active = TRUE
     LIMIT 1`,
    [req.user.id]
  );

  if (result.rowCount === 0) {
    throw new AppError('Akun admin tidak ditemukan atau tidak aktif', 401);
  }

  res.status(200).json({
    status: 'ok',
    data: result.rows[0],
  });
}
