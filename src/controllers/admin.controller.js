import { query } from '../config/db.js';
import { env } from '../config/env.js';
import {
  buildOrdersCsv,
  buildOrdersExcelBuffer,
  mapAnalyticsRow,
} from '../services/orderExport.service.js';
import { logAdminActivity } from '../services/activityLog.service.js';
import { triggerRagProductSync } from '../services/ragProxy.service.js';
import {
  AppError,
  parseBoolean,
  parseStrictInteger,
  slugify,
  validateOrderStatusPayload,
  validateProductPayload,
} from '../utils/validators.js';

/**
 * GET /api/admin/dashboard/summary
 */
export async function getDashboardSummary(_req, res) {
  const [revenueRes, statusRes, productsRes, lowStockRes, recentOrdersRes] = await Promise.all([
    query(
      `SELECT
         COALESCE(SUM(total_amount), 0)::bigint AS total_revenue,
         COUNT(*)::int AS paid_order_count
       FROM orders
       WHERE status IN ('Dibayar', 'Diproses', 'Dikirim', 'Selesai')`
    ),
    query(
      `SELECT status, COUNT(*)::int AS count
       FROM orders
       GROUP BY status`
    ),
    query(
      `SELECT
         COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active_products,
         COUNT(*) FILTER (WHERE is_preorder = TRUE AND is_active = TRUE)::int AS preorder_products
       FROM products`
    ),
    query(
      `SELECT id, name, sku, stock, is_preorder
       FROM products
       WHERE is_active = TRUE AND stock <= 5
       ORDER BY stock ASC, name ASC
       LIMIT 10`
    ),
    query(
      `SELECT id, order_code, customer_name, total_amount, status, payment_status, tracking_number, created_at
       FROM orders
       ORDER BY created_at DESC
       LIMIT 5`
    ),
  ]);

  res.status(200).json({
    status: 'ok',
    data: {
      total_revenue: Number(revenueRes.rows[0]?.total_revenue || 0),
      paid_order_count: revenueRes.rows[0]?.paid_order_count || 0,
      active_products: productsRes.rows[0]?.active_products || 0,
      preorder_products: productsRes.rows[0]?.preorder_products || 0,
      orders_by_status: statusRes.rows,
      low_stock_products: lowStockRes.rows,
      recent_orders: recentOrdersRes.rows,
      analytics_dashboard_url: env.streamlitDashboardUrl || null,
    },
  });
}

/* ==================== CRUD PRODUK ADMIN ==================== */

export async function listAdminProducts(req, res) {
  const conditions = [];
  const params = [];

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length} OR p.publisher ILIKE $${params.length})`);
  }

  const categoryId = parseStrictInteger(req.query.category_id);
  if (categoryId !== null && categoryId > 0) {
    params.push(categoryId);
    conditions.push(`p.category_id = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await query(
    `SELECT
       p.*,
       c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     ${whereClause}
     ORDER BY p.updated_at DESC, p.id DESC`,
    params
  );

  res.status(200).json({ status: 'ok', data: result.rows });
}

export async function createAdminProduct(req, res) {
  const data = validateProductPayload(req.body, { partial: false });
  const slug = data.slug || `${slugify(data.name)}-${Date.now().toString().slice(-4)}`;
  const sku = data.sku || `GM-${Date.now().toString().slice(-6)}`;
  const imageUrl = req.file ? `/uploads/products/${req.file.filename}` : data.image_url || null;

  const result = await query(
    `INSERT INTO products (
       category_id, name, slug, sku, publisher, age_range, book_format,
       price, discount_price, stock, weight_gram, is_preorder, preorder_estimate,
       description, image_url, is_featured, is_active
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     RETURNING *`,
    [
      data.category_id ?? null,
      data.name,
      slug,
      sku,
      data.publisher,
      data.age_range,
      data.book_format ?? null,
      data.price,
      data.discount_price ?? null,
      data.stock,
      data.weight_gram ?? 300,
      data.is_preorder ?? false,
      data.preorder_estimate ?? null,
      data.description,
      imageUrl,
      data.is_featured ?? false,
      data.is_active ?? true,
    ]
  );

  await logAdminActivity(req.user, 'product.create', 'product', result.rows[0].id, {
    sku: result.rows[0].sku,
    stock: result.rows[0].stock,
  });

  void triggerRagProductSync();

  res.status(201).json({
    status: 'ok',
    message: 'Produk berhasil ditambahkan',
    data: result.rows[0],
  });
}

export async function updateAdminProduct(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID produk tidak valid', 400);

  const data = validateProductPayload(req.body, { partial: true });

  const existingRes = await query('SELECT * FROM products WHERE id = $1 LIMIT 1', [id]);
  if (existingRes.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);
  const current = existingRes.rows[0];

  const nextPrice = data.price !== undefined ? data.price : current.price;
  const nextDiscount = data.discount_price !== undefined ? data.discount_price : current.discount_price;
  if (nextDiscount !== null && nextDiscount >= nextPrice) {
    throw new AppError('Data produk tidak valid', 400, [
      { field: 'discount_price', message: 'Harga diskon harus lebih kecil dari harga normal' },
    ]);
  }

  if (req.file) {
    data.image_url = `/uploads/products/${req.file.filename}`;
  }

  const fields = [];
  const values = [];
  for (const [key, value] of Object.entries(data)) {
    values.push(value);
    fields.push(`${key} = $${values.length}`);
  }

  if (fields.length === 0) {
    throw new AppError('Tidak ada data produk yang diubah', 400);
  }

  fields.push('updated_at = NOW()');
  values.push(id);

  const updatedRes = await query(
    `UPDATE products SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
    values
  );

  if (data.stock !== undefined && data.stock !== current.stock) {
    await logAdminActivity(req.user, 'product.stock_change', 'product', id, {
      sku: current.sku,
      from: current.stock,
      to: data.stock,
    });
  }

  void triggerRagProductSync();

  res.status(200).json({
    status: 'ok',
    message: 'Produk berhasil diperbarui',
    data: updatedRes.rows[0],
  });
}

export async function deleteAdminProduct(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID produk tidak valid', 400);

  const deletedRes = await query('DELETE FROM products WHERE id = $1 RETURNING id, name', [id]);
  if (deletedRes.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);

  await logAdminActivity(req.user, 'product.delete', 'product', id, { name: deletedRes.rows[0].name });

  res.status(200).json({
    status: 'ok',
    message: `Produk "${deletedRes.rows[0].name}" berhasil dihapus`,
  });
}

/* ==================== CRUD KATEGORI ADMIN ==================== */

export async function listAdminCategories(_req, res) {
  const result = await query(
    `SELECT c.*, COUNT(p.id)::int AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.name ASC`
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

export async function createAdminCategory(req, res) {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    throw new AppError('Nama kategori wajib diisi', 400, [{ field: 'name', message: 'Nama kategori wajib diisi' }]);
  }

  const slug = typeof req.body?.slug === 'string' && req.body.slug.trim() ? slugify(req.body.slug) : slugify(name);
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : null;
  const sortOrder = parseStrictInteger(req.body?.sort_order) ?? 0;
  const isActive = parseBoolean(req.body?.is_active, true);

  const result = await query(
    `INSERT INTO categories (name, slug, description, sort_order, is_active)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [name, slug, description, sortOrder, isActive]
  );

  res.status(201).json({ status: 'ok', message: 'Kategori berhasil ditambahkan', data: result.rows[0] });
}

export async function updateAdminCategory(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID kategori tidak valid', 400);

  const existing = await query('SELECT * FROM categories WHERE id = $1 LIMIT 1', [id]);
  if (existing.rowCount === 0) throw new AppError('Kategori tidak ditemukan', 404);
  const current = existing.rows[0];

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : current.name;
  if (!name) throw new AppError('Nama kategori tidak boleh kosong', 400);

  const slug =
    typeof req.body?.slug === 'string' && req.body.slug.trim() ? slugify(req.body.slug) : current.slug;
  const description = req.body?.description !== undefined ? String(req.body.description || '').trim() : current.description;
  const sortOrder = req.body?.sort_order !== undefined ? (parseStrictInteger(req.body.sort_order) ?? current.sort_order) : current.sort_order;
  const isActive = req.body?.is_active !== undefined ? parseBoolean(req.body.is_active, current.is_active) : current.is_active;

  const result = await query(
    `UPDATE categories
     SET name = $1, slug = $2, description = $3, sort_order = $4, is_active = $5, updated_at = NOW()
     WHERE id = $6
     RETURNING *`,
    [name, slug, description, sortOrder, isActive, id]
  );

  res.status(200).json({ status: 'ok', message: 'Kategori berhasil diperbarui', data: result.rows[0] });
}

export async function deleteAdminCategory(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID kategori tidak valid', 400);

  const result = await query('DELETE FROM categories WHERE id = $1 RETURNING id, name', [id]);
  if (result.rowCount === 0) throw new AppError('Kategori tidak ditemukan', 404);

  res.status(200).json({ status: 'ok', message: `Kategori "${result.rows[0].name}" berhasil dihapus` });
}

/* ==================== CRUD BANNER ADMIN ==================== */

export async function listAdminBanners(_req, res) {
  const result = await query('SELECT * FROM banners ORDER BY sort_order ASC, id ASC');
  res.status(200).json({ status: 'ok', data: result.rows });
}

export async function createAdminBanner(req, res) {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (!title) {
    throw new AppError('Judul banner wajib diisi', 400, [{ field: 'title', message: 'Judul banner wajib diisi' }]);
  }

  const subtitle = typeof req.body?.subtitle === 'string' ? req.body.subtitle.trim() : null;
  const imageUrl = req.file ? `/uploads/banners/${req.file.filename}` : (req.body?.image_url || null);
  const targetUrl = typeof req.body?.target_url === 'string' && req.body.target_url.trim() ? req.body.target_url.trim() : '/catalog';
  const sortOrder = parseStrictInteger(req.body?.sort_order) ?? 0;
  const isActive = parseBoolean(req.body?.is_active, true);

  const result = await query(
    `INSERT INTO banners (title, subtitle, image_url, target_url, sort_order, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [title, subtitle, imageUrl, targetUrl, sortOrder, isActive]
  );

  res.status(201).json({ status: 'ok', message: 'Banner promo berhasil ditambahkan', data: result.rows[0] });
}

export async function updateAdminBanner(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID banner tidak valid', 400);

  const existing = await query('SELECT * FROM banners WHERE id = $1 LIMIT 1', [id]);
  if (existing.rowCount === 0) throw new AppError('Banner tidak ditemukan', 404);
  const current = existing.rows[0];

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : current.title;
  if (!title) throw new AppError('Judul banner tidak boleh kosong', 400);

  const subtitle = req.body?.subtitle !== undefined ? String(req.body.subtitle || '').trim() : current.subtitle;
  const imageUrl = req.file ? `/uploads/banners/${req.file.filename}` : (req.body?.image_url !== undefined ? req.body.image_url : current.image_url);
  const targetUrl = req.body?.target_url !== undefined ? String(req.body.target_url || '/catalog').trim() : current.target_url;
  const sortOrder = req.body?.sort_order !== undefined ? (parseStrictInteger(req.body.sort_order) ?? current.sort_order) : current.sort_order;
  const isActive = req.body?.is_active !== undefined ? parseBoolean(req.body.is_active, current.is_active) : current.is_active;

  const result = await query(
    `UPDATE banners
     SET title = $1, subtitle = $2, image_url = $3, target_url = $4, sort_order = $5, is_active = $6, updated_at = NOW()
     WHERE id = $7
     RETURNING *`,
    [title, subtitle, imageUrl, targetUrl, sortOrder, isActive, id]
  );

  res.status(200).json({ status: 'ok', message: 'Banner promo berhasil diperbarui', data: result.rows[0] });
}

export async function deleteAdminBanner(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID banner tidak valid', 400);

  const result = await query('DELETE FROM banners WHERE id = $1 RETURNING id, title', [id]);
  if (result.rowCount === 0) throw new AppError('Banner tidak ditemukan', 404);

  res.status(200).json({ status: 'ok', message: `Banner "${result.rows[0].title}" berhasil dihapus` });
}

/* ==================== MANAJEMEN PESANAN ADMIN ==================== */

export async function listAdminOrders(req, res) {
  const conditions = [];
  const params = [];

  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  if (status) {
    params.push(status);
    conditions.push(`o.status = $${params.length}`);
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(o.order_code ILIKE $${params.length} OR o.customer_name ILIKE $${params.length} OR o.customer_phone ILIKE $${params.length})`);
  }

  if (req.query.has_preorder === 'true') {
    conditions.push('EXISTS (SELECT 1 FROM order_items po WHERE po.order_id = o.id AND po.is_preorder_snapshot = TRUE)');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await query(
    `SELECT
       o.*,
       COUNT(oi.id)::int AS item_count,
       COUNT(oi.id) FILTER (WHERE oi.is_preorder_snapshot = TRUE)::int AS preorder_item_count
     FROM orders o
     LEFT JOIN order_items oi ON oi.order_id = o.id
     ${whereClause}
     GROUP BY o.id
     ORDER BY o.created_at DESC`,
    params
  );

  res.status(200).json({ status: 'ok', data: result.rows });
}

export async function getAdminOrderDetail(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID pesanan tidak valid', 400);

  const orderRes = await query('SELECT * FROM orders WHERE id = $1 LIMIT 1', [id]);
  if (orderRes.rowCount === 0) throw new AppError('Pesanan tidak ditemukan', 404);

  const [itemsRes, logsRes] = await Promise.all([
    query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id ASC', [id]),
    query('SELECT id, transaction_id, transaction_status, payment_type, gross_amount, signature_valid, received_at FROM payment_logs WHERE order_id = $1 ORDER BY received_at DESC', [id]),
  ]);

  res.status(200).json({
    status: 'ok',
    data: {
      ...orderRes.rows[0],
      items: itemsRes.rows,
      payment_logs: logsRes.rows,
    },
  });
}

export async function updateAdminOrderStatus(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID pesanan tidak valid', 400);

  const { status, tracking_number: trackingNumber } = validateOrderStatusPayload(req.body);

  const existing = await query('SELECT * FROM orders WHERE id = $1 LIMIT 1', [id]);
  if (existing.rowCount === 0) throw new AppError('Pesanan tidak ditemukan', 404);
  const current = existing.rows[0];

  const nextTracking = trackingNumber ?? current.tracking_number;
  if (status === 'Dikirim' && !nextTracking) {
    throw new AppError('Nomor resi wajib diisi untuk status Dikirim', 400, [
      { field: 'tracking_number', message: 'Nomor resi wajib diisi sebelum mengubah status menjadi Dikirim' },
    ]);
  }

  const shippedAt = status === 'Dikirim' ? (current.shipped_at || new Date()) : current.shipped_at;
  const completedAt = status === 'Selesai' ? (current.completed_at || new Date()) : current.completed_at;
  const paidAt = status === 'Dibayar' ? (current.paid_at || new Date()) : current.paid_at;

  const result = await query(
    `UPDATE orders
     SET status = $1,
         tracking_number = $2,
         processed_by = $3,
         paid_at = $4,
         shipped_at = $5,
         completed_at = $6,
         updated_at = NOW()
     WHERE id = $7
     RETURNING *`,
    [status, nextTracking, req.user.id, paidAt, shippedAt, completedAt, id]
  );

  if (status !== current.status) {
    await logAdminActivity(req.user, 'order.status_change', 'order', id, {
      order_code: current.order_code,
      from: current.status,
      to: status,
    });
  }

  res.status(200).json({
    status: 'ok',
    message: `Status pesanan berhasil diubah menjadi ${status}`,
    data: result.rows[0],
  });
}

/* ==================== EKSPOR ANALITIK MULTI-KANAL ==================== */

export async function exportOrdersForAnalytics(req, res) {
  const result = await query(
    `SELECT
       o.order_code AS order_id,
       'website' AS channel,
       TO_CHAR(o.created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS order_date,
       o.customer_name,
       o.tracking_number,
       oi.product_name_snapshot AS product_name,
       COALESCE(c.name, 'Lainnya') AS category,
       oi.quantity,
       oi.line_total AS gross_amount,
       o.status AS order_status
     FROM order_items oi
     INNER JOIN orders o ON o.id = oi.order_id
     LEFT JOIN products p ON p.id = oi.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     ORDER BY o.created_at DESC, oi.id ASC`
  );

  const format = typeof req.query.format === 'string' ? req.query.format.trim().toLowerCase() : 'json';

  if (format === 'xlsx' || format === 'excel') {
    const buffer = await buildOrdersExcelBuffer(result.rows);
    const todayWib = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="gerai-muslim-laporan-pesanan-${todayWib}.xlsx"`
    );
    return res.status(200).send(buffer);
  }

  if (format === 'csv') {
    const csvContent = buildOrdersCsv(result.rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="gerai-muslim-website-orders.csv"');
    return res.status(200).send(csvContent);
  }

  return res.status(200).json({
    status: 'ok',
    data: result.rows.map(mapAnalyticsRow),
  });
}
