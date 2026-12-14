import { query } from '../config/db.js';
import { AGE_RANGES, AppError, parseStrictInteger } from '../utils/validators.js';

/**
 * GET /api/banners
 * Mengembalikan daftar banner promo aktif berurutan.
 */
export async function getBanners(_req, res) {
  const result = await query(
    `SELECT id, title, subtitle, image_url, target_url, sort_order
     FROM banners
     WHERE is_active = TRUE
     ORDER BY sort_order ASC, id ASC`
  );

  res.status(200).json({
    status: 'ok',
    data: result.rows,
  });
}

/**
 * GET /api/categories
 * Mengembalikan daftar kategori aktif beserta jumlah produk aktif per kategori.
 */
export async function getCategories(_req, res) {
  const result = await query(
    `SELECT
       c.id,
       c.name,
       c.slug,
       c.description,
       c.sort_order,
       COUNT(p.id)::int AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id AND p.is_active = TRUE
     WHERE c.is_active = TRUE
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.name ASC`
  );

  res.status(200).json({
    status: 'ok',
    data: result.rows,
  });
}

/**
 * GET /api/products/filters
 * Mengembalikan metadata filter dinamis (penerbit, rentang usia, rentang harga).
 */
export async function getProductFilters(_req, res) {
  const [publishersRes, priceRes] = await Promise.all([
    query(
      `SELECT DISTINCT publisher
       FROM products
       WHERE is_active = TRUE AND publisher IS NOT NULL AND TRIM(publisher) <> ''
       ORDER BY publisher ASC`
    ),
    query(
      `SELECT
         COALESCE(MIN(COALESCE(discount_price, price)), 0)::int AS min_price,
         COALESCE(MAX(COALESCE(discount_price, price)), 0)::int AS max_price
       FROM products
       WHERE is_active = TRUE`
    ),
  ]);

  res.status(200).json({
    status: 'ok',
    data: {
      publishers: publishersRes.rows.map((row) => row.publisher),
      age_ranges: AGE_RANGES,
      price_range: priceRes.rows[0] || { min_price: 0, max_price: 0 },
    },
  });
}

/**
 * GET /api/products
 * Katalog produk dengan pencarian, filter kategori/usia/penerbit/status/harga, sorting, dan paginasi.
 */
export async function getProducts(req, res) {
  const conditions = ['p.is_active = TRUE'];
  const params = [];

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q) {
    params.push(`%${q}%`);
    const idx = params.length;
    conditions.push(`(p.name ILIKE $${idx} OR p.description ILIKE $${idx} OR p.publisher ILIKE $${idx} OR p.sku ILIKE $${idx})`);
  }

  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  if (category) {
    const categoryId = parseStrictInteger(category);
    if (categoryId !== null && categoryId > 0) {
      params.push(categoryId);
      conditions.push(`p.category_id = $${params.length}`);
    } else {
      params.push(category);
      conditions.push(`c.slug = $${params.length}`);
    }
  }

  const age = typeof req.query.age === 'string' ? req.query.age.trim() : '';
  if (age) {
    params.push(age);
    conditions.push(`p.age_range = $${params.length}`);
  }

  const publisher = typeof req.query.publisher === 'string' ? req.query.publisher.trim() : '';
  if (publisher) {
    params.push(publisher);
    conditions.push(`LOWER(p.publisher) = LOWER($${params.length})`);
  }

  const status = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
  if (status === 'ready') {
    conditions.push('p.is_preorder = FALSE AND p.stock > 0');
  } else if (status === 'preorder') {
    conditions.push('p.is_preorder = TRUE');
  } else if (status === 'sale') {
    conditions.push('p.discount_price IS NOT NULL AND p.discount_price < p.price');
  }

  const minPrice = parseStrictInteger(req.query.minPrice);
  if (minPrice !== null && minPrice >= 0) {
    params.push(minPrice);
    conditions.push(`COALESCE(p.discount_price, p.price) >= $${params.length}`);
  }

  const maxPrice = parseStrictInteger(req.query.maxPrice);
  if (maxPrice !== null && maxPrice >= 0) {
    params.push(maxPrice);
    conditions.push(`COALESCE(p.discount_price, p.price) <= $${params.length}`);
  }

  if (req.query.featured === 'true') {
    conditions.push('p.is_featured = TRUE');
  }

  const sortKey = typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : 'newest';
  const sortMap = {
    newest: 'p.created_at DESC, p.id DESC',
    price_asc: 'COALESCE(p.discount_price, p.price) ASC, p.id DESC',
    price_desc: 'COALESCE(p.discount_price, p.price) DESC, p.id DESC',
    name_asc: 'p.name ASC',
  };
  const orderBy = sortMap[sortKey] || sortMap.newest;

  const page = Math.max(1, parseStrictInteger(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseStrictInteger(req.query.limit) || 12));
  const offset = (page - 1) * limit;

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    ${whereClause}
  `;

  const countResult = await query(countSql, params);
  const total = countResult.rows[0]?.total || 0;

  const dataParams = [...params, limit, offset];
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const dataSql = `
    SELECT
      p.id,
      p.category_id,
      c.name AS category_name,
      c.slug AS category_slug,
      p.name,
      p.slug,
      p.sku,
      p.publisher,
      p.age_range,
      p.book_format,
      p.price,
      p.discount_price,
      COALESCE(p.discount_price, p.price) AS effective_price,
      p.stock,
      p.weight_gram,
      p.is_preorder,
      p.preorder_estimate,
      p.description,
      p.image_url,
      p.is_featured,
      p.created_at,
      (SELECT ROUND(AVG(rv.rating)::numeric, 1)::float FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS avg_rating,
      (SELECT COUNT(*)::int FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS review_count
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    ${whereClause}
    ORDER BY ${orderBy}
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;

  const dataResult = await query(dataSql, dataParams);

  res.status(200).json({
    status: 'ok',
    data: dataResult.rows,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
}

/**
 * GET /api/products/:slug
 * Detail lengkap satu produk aktif beserta produk terkait.
 */
export async function getProductBySlug(req, res) {
  const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
  if (!slug) {
    throw new AppError('Slug produk tidak valid', 400);
  }

  const productRes = await query(
    `SELECT
       p.id,
       p.category_id,
       c.name AS category_name,
       c.slug AS category_slug,
       p.name,
       p.slug,
       p.sku,
       p.publisher,
       p.age_range,
       p.book_format,
       p.price,
       p.discount_price,
       COALESCE(p.discount_price, p.price) AS effective_price,
       p.stock,
       p.weight_gram,
       p.is_preorder,
       p.preorder_estimate,
       p.description,
       p.image_url,
       p.is_featured,
       p.created_at,
       (SELECT ROUND(AVG(rv.rating)::numeric, 1)::float FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS avg_rating,
       (SELECT COUNT(*)::int FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS review_count
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.slug = $1 AND p.is_active = TRUE
     LIMIT 1`,
    [slug]
  );

  if (productRes.rowCount === 0) {
    throw new AppError('Produk tidak ditemukan', 404);
  }

  const product = productRes.rows[0];

  const relatedRes = await query(
    `SELECT
       p.id,
       p.name,
       p.slug,
       p.publisher,
       p.age_range,
       p.price,
       p.discount_price,
       COALESCE(p.discount_price, p.price) AS effective_price,
       p.stock,
       p.is_preorder,
       p.image_url,
       (SELECT ROUND(AVG(rv.rating)::numeric, 1)::float FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS avg_rating,
       (SELECT COUNT(*)::int FROM reviews rv WHERE rv.product_id = p.id AND rv.is_hidden = FALSE) AS review_count
     FROM products p
     WHERE p.is_active = TRUE AND p.id <> $1
       AND (p.category_id = $2 OR p.age_range = $3)
     ORDER BY
       (p.category_id IS NOT DISTINCT FROM $2 AND p.age_range = $3) DESC,
       (p.age_range = $3) DESC,
       p.is_featured DESC,
       p.created_at DESC
     LIMIT 4`,
    [product.id, product.category_id, product.age_range]
  );

  const imagesRes = await query(
    'SELECT id, image_url FROM product_images WHERE product_id = $1 ORDER BY sort_order ASC, id ASC',
    [product.id]
  );

  res.status(200).json({
    status: 'ok',
    data: {
      ...product,
      images: imagesRes.rows,
      related_products: relatedRes.rows,
    },
  });
}
