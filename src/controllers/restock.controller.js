import { query } from '../config/db.js';
import { logAdminActivity } from '../services/activityLog.service.js';
import { AppError, parseStrictInteger } from '../utils/validators.js';

/**
 * GET /api/admin/restock-requests
 * Panel "Produk Kosong Paling Dicari": produk dengan pendaftar notifikasi stok yang belum dikabari.
 */
export async function listRestockRequests(_req, res) {
  const result = await query(
    `SELECT
       p.id AS product_id, p.name, p.slug, p.sku, p.stock, p.is_preorder,
       COUNT(a.id)::int AS request_count,
       MAX(a.created_at) AS last_requested_at,
       json_agg(
         json_build_object('id', a.id, 'email', a.email, 'phone', a.phone, 'created_at', a.created_at)
         ORDER BY a.created_at ASC
       ) AS contacts
     FROM stock_alerts a
     INNER JOIN products p ON p.id = a.product_id
     WHERE a.notified_at IS NULL
     GROUP BY p.id
     ORDER BY COUNT(a.id) DESC, MAX(a.created_at) DESC
     LIMIT 50`
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

/**
 * POST /api/admin/restock-requests/:productId/notified
 * Menandai seluruh peminat produk sebagai sudah dikabari (mis. lewat WhatsApp).
 */
export async function markRestockNotified(req, res) {
  const productId = parseStrictInteger(req.params.productId);
  if (productId === null || productId <= 0) throw new AppError('ID produk tidak valid', 400);

  const result = await query(
    'UPDATE stock_alerts SET notified_at = NOW() WHERE product_id = $1 AND notified_at IS NULL RETURNING id',
    [productId]
  );

  await logAdminActivity(req.user, 'restock.notified', 'product', productId, { contacts: result.rowCount });
  res.status(200).json({
    status: 'ok',
    message: `${result.rowCount} peminat ditandai sudah dikabari`,
    data: { product_id: productId, notified: result.rowCount },
  });
}
