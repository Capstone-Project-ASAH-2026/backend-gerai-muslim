import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { logAdminActivity } from '../services/activityLog.service.js';
import { AppError, parseStrictInteger, validateStaffPayload } from '../utils/validators.js';

/**
 * GET /api/admin/staff  (khusus Pemilik Toko)
 */
export async function listStaff(_req, res) {
  const result = await query(
    `SELECT id, name, email, admin_level, is_active, created_at
     FROM users
     WHERE role = 'admin'
     ORDER BY (admin_level = 'owner') DESC, created_at ASC`
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

/**
 * POST /api/admin/staff  { name, email, password }
 * Membuat akun staf pengemasan dengan hak akses terbatas (hanya pesanan).
 */
export async function createStaff(req, res) {
  const data = validateStaffPayload(req.body, { partial: false });
  const passwordHash = await bcrypt.hash(data.password, 10);

  try {
    const result = await query(
      `INSERT INTO users (name, email, password_hash, role, admin_level, is_active)
       VALUES ($1, $2, $3, 'admin', 'staff', TRUE)
       RETURNING id, name, email, admin_level, is_active, created_at`,
      [data.name, data.email, passwordHash]
    );

    await logAdminActivity(req.user, 'staff.create', 'user', result.rows[0].id, { email: data.email });
    res.status(201).json({ status: 'ok', message: `Akun staf ${data.name} berhasil dibuat`, data: result.rows[0] });
  } catch (error) {
    if (error?.code === '23505') {
      throw new AppError('Email sudah terdaftar', 409, [{ field: 'email', message: 'Email sudah digunakan akun lain' }]);
    }
    throw error;
  }
}

/**
 * PATCH /api/admin/staff/:id  { name?, password?, is_active? }
 * Hanya akun berlevel staf yang dapat diubah dari sini; akun pemilik tidak tersentuh.
 */
export async function updateStaff(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID staf tidak valid', 400);

  const data = validateStaffPayload(req.body, { partial: true });

  const existing = await query("SELECT id, admin_level, email FROM users WHERE id = $1 AND role = 'admin' LIMIT 1", [id]);
  if (existing.rowCount === 0) throw new AppError('Akun staf tidak ditemukan', 404);
  if (existing.rows[0].admin_level !== 'staff') {
    throw new AppError('Akun Pemilik Toko tidak dapat diubah dari halaman ini', 403);
  }

  const fields = [];
  const values = [];
  if (data.name !== undefined) {
    values.push(data.name);
    fields.push(`name = $${values.length}`);
  }
  if (data.is_active !== undefined) {
    values.push(data.is_active);
    fields.push(`is_active = $${values.length}`);
  }
  if (data.password !== undefined) {
    values.push(await bcrypt.hash(data.password, 10));
    fields.push(`password_hash = $${values.length}`);
  }
  if (fields.length === 0) throw new AppError('Tidak ada data staf yang diubah', 400);

  fields.push('updated_at = NOW()');
  values.push(id);

  const result = await query(
    `UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length}
     RETURNING id, name, email, admin_level, is_active, created_at`,
    values
  );

  const detail = { email: existing.rows[0].email };
  if (data.is_active !== undefined) detail.is_active = data.is_active;
  if (data.password !== undefined) detail.password_reset = true;
  await logAdminActivity(req.user, 'staff.update', 'user', id, detail);

  res.status(200).json({ status: 'ok', message: 'Akun staf diperbarui', data: result.rows[0] });
}

/**
 * GET /api/admin/activity-logs?limit=100&action=order
 * Riwayat perubahan stok, status pesanan, voucher, dan pengelolaan staf.
 */
export async function listActivityLogs(req, res) {
  const limit = Math.min(300, Math.max(1, parseStrictInteger(req.query.limit) || 100));
  const params = [];
  let where = '';

  const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
  if (action) {
    params.push(`${action}%`);
    where = `WHERE action LIKE $${params.length}`;
  }

  params.push(limit);
  const result = await query(
    `SELECT id, user_id, user_name, action, entity, entity_id, detail, created_at
     FROM admin_activity_logs
     ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${params.length}`,
    params
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}
