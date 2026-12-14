import { query } from '../config/db.js';
import { AppError, parseStrictInteger, validateStockAlertPayload } from '../utils/validators.js';

const WISHLIST_COLUMNS = `
  p.id, p.name, p.slug, p.publisher, p.age_range, p.price, p.discount_price,
  COALESCE(p.discount_price, p.price) AS effective_price,
  p.stock, p.is_preorder, p.image_url,
  (SELECT ROUND(AVG(rv.rating)::numeric, 1)::float FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS avg_rating,
  (SELECT COUNT(*)::int FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS review_count`;

function mapForeignKeyError(error) {
  if (error?.code === '23503') {
    return new AppError('Akun pelanggan tidak ditemukan. Silakan masuk kembali.', 401);
  }
  return error;
}

/**
 * GET /api/auth/wishlist
 */
export async function getWishlist(req, res) {
  const result = await query(
    `SELECT ${WISHLIST_COLUMNS}, w.created_at AS saved_at
     FROM wishlists w
     INNER JOIN products p ON p.id = w.product_id
     WHERE w.user_id = $1 AND p.is_active = TRUE
     ORDER BY w.created_at DESC`,
    [req.user.id]
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

/**
 * POST /api/auth/wishlist  { product_id }
 */
export async function addToWishlist(req, res) {
  const productId = parseStrictInteger(req.body?.product_id);
  if (productId === null || productId <= 0) {
    throw new AppError('ID produk tidak valid', 400);
  }

  const product = await query('SELECT id FROM products WHERE id = $1 AND is_active = TRUE LIMIT 1', [productId]);
  if (product.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);

  try {
    await query(
      'INSERT INTO wishlists (user_id, product_id) VALUES ($1, $2) ON CONFLICT (user_id, product_id) DO NOTHING',
      [req.user.id, productId]
    );
  } catch (error) {
    throw mapForeignKeyError(error);
  }

  res.status(201).json({ status: 'ok', message: 'Buku disimpan ke wishlist', data: { product_id: productId } });
}

/**
 * DELETE /api/auth/wishlist/:productId
 */
export async function removeFromWishlist(req, res) {
  const productId = parseStrictInteger(req.params.productId);
  if (productId === null || productId <= 0) {
    throw new AppError('ID produk tidak valid', 400);
  }

  await query('DELETE FROM wishlists WHERE user_id = $1 AND product_id = $2', [req.user.id, productId]);
  res.status(200).json({ status: 'ok', message: 'Buku dihapus dari wishlist', data: { product_id: productId } });
}

/**
 * POST /api/products/:id/stock-alert  { email?, phone? }
 * Titip email / No. WA pada produk stok kosong agar dikabari saat restock.
 */
export async function createStockAlert(req, res) {
  const productId = parseStrictInteger(req.params.id);
  if (productId === null || productId <= 0) {
    throw new AppError('ID produk tidak valid', 400);
  }

  const body = { ...req.body };
  if (!body.email && !body.phone && req.user?.role === 'customer' && req.user.email) {
    body.email = req.user.email;
  }
  const { email, phone } = validateStockAlertPayload(body);

  const productRes = await query(
    'SELECT id, name, stock FROM products WHERE id = $1 AND is_active = TRUE LIMIT 1',
    [productId]
  );
  if (productRes.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);

  const product = productRes.rows[0];
  if (product.stock > 0) {
    throw new AppError('Buku ini sedang tersedia, Anda bisa langsung memesannya.', 409);
  }

  const duplicate = await query(
    `SELECT id FROM stock_alerts
     WHERE product_id = $1 AND notified_at IS NULL
       AND (($2::text IS NOT NULL AND LOWER(email) = $2) OR ($3::text IS NOT NULL AND phone = $3))
     LIMIT 1`,
    [productId, email, phone]
  );

  if (duplicate.rowCount === 0) {
    const userId = req.user?.role === 'customer' ? req.user.id : null;
    try {
      await query(
        'INSERT INTO stock_alerts (product_id, user_id, email, phone) VALUES ($1, $2, $3, $4)',
        [productId, userId, email, phone]
      );
    } catch (error) {
      if (error?.code === '23503' && userId) {
        await query('INSERT INTO stock_alerts (product_id, email, phone) VALUES ($1, $2, $3)', [productId, email, phone]);
      } else {
        throw error;
      }
    }
  }

  res.status(201).json({
    status: 'ok',
    message: `Terima kasih! Kami akan mengabari Anda saat "${product.name}" kembali tersedia.`,
  });
}
