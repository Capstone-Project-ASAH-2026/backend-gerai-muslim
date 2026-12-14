import { query } from '../config/db.js';
import { AppError } from '../utils/validators.js';

const PRODUCT_CARD_COLUMNS = `
  p.id, p.name, p.slug, p.publisher, p.age_range, p.price, p.discount_price,
  COALESCE(p.discount_price, p.price) AS effective_price,
  p.stock, p.is_preorder, p.image_url,
  (SELECT ROUND(AVG(rv.rating)::numeric, 1)::float FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS avg_rating,
  (SELECT COUNT(*)::int FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS review_count`;

/**
 * GET /api/articles
 */
export async function listArticles(_req, res) {
  const result = await query(
    `SELECT slug, title, age_range, excerpt, updated_at
     FROM articles
     WHERE is_published = TRUE
     ORDER BY sort_order ASC, id ASC`
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

/**
 * GET /api/articles/:slug
 * Mengembalikan isi artikel; blok "products" diisi kartu produk nyata (editorial commerce).
 */
export async function getArticleBySlug(req, res) {
  const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
  if (!slug) throw new AppError('Slug artikel tidak valid', 400);

  const result = await query(
    `SELECT slug, title, age_range, excerpt, body, updated_at
     FROM articles
     WHERE slug = $1 AND is_published = TRUE
     LIMIT 1`,
    [slug]
  );
  if (result.rowCount === 0) throw new AppError('Artikel tidak ditemukan', 404);

  const article = result.rows[0];
  const blocks = Array.isArray(article.body) ? article.body : [];

  const resolved = [];
  for (const block of blocks) {
    if (block?.type !== 'products') {
      resolved.push(block);
      continue;
    }

    const limit = Math.min(6, Math.max(1, Number(block.limit) || 3));
    const productsRes = await query(
      `SELECT ${PRODUCT_CARD_COLUMNS}
       FROM products p
       WHERE p.is_active = TRUE AND p.age_range = $1
       ORDER BY (p.stock > 0) DESC, p.is_featured DESC, p.created_at DESC
       LIMIT $2`,
      [block.age_range || article.age_range, limit]
    );
    resolved.push({ ...block, products: productsRes.rows });
  }

  res.status(200).json({ status: 'ok', data: { ...article, body: resolved } });
}
