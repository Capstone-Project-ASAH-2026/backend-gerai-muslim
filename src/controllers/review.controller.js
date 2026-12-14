import { query } from '../config/db.js';
import { maskReviewerName } from '../services/review.service.js';
import { AppError, validateReviewPayload } from '../utils/validators.js';

/**
 * GET /api/products/:slug/reviews
 * Ringkasan rating + daftar ulasan terverifikasi (yang tidak disembunyikan moderator).
 */
export async function listProductReviews(req, res) {
  const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
  if (!slug) throw new AppError('Slug produk tidak valid', 400);

  const productRes = await query('SELECT id FROM products WHERE slug = $1 AND is_active = TRUE LIMIT 1', [slug]);
  if (productRes.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);
  const productId = productRes.rows[0].id;

  const [summaryRes, itemsRes] = await Promise.all([
    query(
      `SELECT rating, COUNT(*)::int AS total
       FROM reviews
       WHERE product_id = $1 AND is_hidden = FALSE
       GROUP BY rating`,
      [productId]
    ),
    query(
      `SELECT rv.id, rv.rating, rv.comment, rv.created_at, u.name AS reviewer_name
       FROM reviews rv
       INNER JOIN users u ON u.id = rv.user_id
       WHERE rv.product_id = $1 AND rv.is_hidden = FALSE
       ORDER BY rv.created_at DESC
       LIMIT 50`,
      [productId]
    ),
  ]);

  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  let count = 0;
  for (const row of summaryRes.rows) {
    distribution[row.rating] = row.total;
    sum += row.rating * row.total;
    count += row.total;
  }

  res.status(200).json({
    status: 'ok',
    data: {
      summary: {
        count,
        average: count === 0 ? 0 : Math.round((sum / count) * 10) / 10,
        distribution,
      },
      items: itemsRes.rows.map((row) => ({
        id: row.id,
        rating: row.rating,
        comment: row.comment,
        created_at: row.created_at,
        reviewer_name: maskReviewerName(row.reviewer_name),
      })),
    },
  });
}

/**
 * GET /api/auth/reviews
 * Ulasan milik pelanggan yang sedang login (untuk menandai buku yang sudah diulas di /account).
 */
export async function listMyReviews(req, res) {
  const result = await query(
    `SELECT id, product_id, rating, comment, is_hidden, created_at, updated_at
     FROM reviews
     WHERE user_id = $1
     ORDER BY updated_at DESC`,
    [req.user.id]
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

/**
 * POST /api/auth/reviews  { product_id, rating, comment? }
 * Hanya pembeli dengan pesanan berstatus Selesai yang memuat produk tersebut. Satu ulasan per produk;
 * mengirim ulang akan memperbarui ulasan sebelumnya.
 */
export async function submitReview(req, res) {
  const data = validateReviewPayload(req.body);

  const purchase = await query(
    `SELECT o.id
     FROM orders o
     INNER JOIN order_items oi ON oi.order_id = o.id
     WHERE o.user_id = $1 AND o.status = 'Selesai' AND oi.product_id = $2
     ORDER BY o.completed_at DESC NULLS LAST, o.id DESC
     LIMIT 1`,
    [req.user.id, data.product_id]
  );

  if (purchase.rowCount === 0) {
    throw new AppError('Ulasan hanya dapat diberikan oleh pembeli dengan pesanan berstatus Selesai.', 403);
  }

  const result = await query(
    `INSERT INTO reviews (product_id, user_id, order_id, rating, comment)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (product_id, user_id)
     DO UPDATE SET rating = EXCLUDED.rating,
                   comment = EXCLUDED.comment,
                   order_id = EXCLUDED.order_id,
                   updated_at = NOW()
     RETURNING id, product_id, rating, comment, is_hidden, created_at, updated_at`,
    [data.product_id, req.user.id, purchase.rows[0].id, data.rating, data.comment]
  );

  res.status(201).json({ status: 'ok', message: 'Terima kasih atas ulasan Anda!', data: result.rows[0] });
}
