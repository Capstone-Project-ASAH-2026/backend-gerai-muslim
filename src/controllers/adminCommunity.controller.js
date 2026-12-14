import { query } from '../config/db.js';
import { logAdminActivity } from '../services/activityLog.service.js';
import { AppError, parseBoolean, parseStrictInteger } from '../utils/validators.js';

const PAID_STATUSES = ['Dibayar', 'Diproses', 'Dikirim', 'Selesai'];

/**
 * GET /api/admin/customers?q=&status=pending_deletion
 * Daftar pelanggan: total belanja, jumlah pesanan terbayar, dan status tunggu hapus 30 hari.
 */
export async function listAdminCustomers(req, res) {
  const conditions = ["u.role = 'customer'"];
  const params = [PAID_STATUSES];

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR u.phone ILIKE $${params.length})`);
  }

  if (req.query.status === 'pending_deletion') {
    conditions.push('u.deletion_scheduled_at IS NOT NULL');
  }

  const result = await query(
    `SELECT
       u.id, u.name, u.email, u.phone, u.auth_provider, u.is_active, u.created_at,
       u.deletion_requested_at, u.deletion_scheduled_at,
       COUNT(o.id) FILTER (WHERE o.status = ANY($1::text[]))::int AS paid_order_count,
       COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = ANY($1::text[])), 0)::bigint AS total_spent
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     WHERE ${conditions.join(' AND ')}
     GROUP BY u.id
     ORDER BY u.created_at DESC
     LIMIT 500`,
    params
  );

  res.status(200).json({
    status: 'ok',
    data: result.rows.map((row) => ({ ...row, total_spent: Number(row.total_spent) })),
  });
}

/**
 * GET /api/admin/reviews
 */
export async function listAdminReviews(_req, res) {
  const result = await query(
    `SELECT
       rv.id, rv.rating, rv.comment, rv.is_hidden, rv.created_at,
       p.id AS product_id, p.name AS product_name, p.slug AS product_slug,
       u.name AS reviewer_name, u.email AS reviewer_email
     FROM reviews rv
     INNER JOIN products p ON p.id = rv.product_id
     INNER JOIN users u ON u.id = rv.user_id
     ORDER BY rv.created_at DESC
     LIMIT 300`
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

/**
 * PATCH /api/admin/reviews/:id  { is_hidden }
 */
export async function setAdminReviewHidden(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID ulasan tidak valid', 400);
  if (req.body?.is_hidden === undefined) {
    throw new AppError('Kolom is_hidden wajib diisi', 400, [{ field: 'is_hidden', message: 'Wajib diisi' }]);
  }

  const hidden = parseBoolean(req.body.is_hidden, false);
  const result = await query(
    'UPDATE reviews SET is_hidden = $1, updated_at = NOW() WHERE id = $2 RETURNING id, is_hidden',
    [hidden, id]
  );
  if (result.rowCount === 0) throw new AppError('Ulasan tidak ditemukan', 404);

  await logAdminActivity(req.user, hidden ? 'review.hide' : 'review.show', 'review', id);
  res.status(200).json({
    status: 'ok',
    message: hidden ? 'Ulasan disembunyikan dari publik' : 'Ulasan ditampilkan kembali',
    data: result.rows[0],
  });
}

/**
 * DELETE /api/admin/reviews/:id
 */
export async function deleteAdminReview(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID ulasan tidak valid', 400);

  const result = await query('DELETE FROM reviews WHERE id = $1 RETURNING id', [id]);
  if (result.rowCount === 0) throw new AppError('Ulasan tidak ditemukan', 404);

  await logAdminActivity(req.user, 'review.delete', 'review', id);
  res.status(200).json({ status: 'ok', message: 'Ulasan dihapus' });
}
