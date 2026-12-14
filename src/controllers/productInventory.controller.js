import { getClient, query } from '../config/db.js';
import { logAdminActivity } from '../services/activityLog.service.js';
import { triggerRagProductSync } from '../services/ragProxy.service.js';
import {
  buildStockTemplateCsv,
  normalizeStockRows,
  parseStockFile,
} from '../services/stockImport.service.js';
import { AppError, parseStrictInteger, validateProductPayload } from '../utils/validators.js';

/**
 * PATCH /api/admin/products/:id/quick
 * Edit cepat inline stok / harga / harga diskon langsung dari baris tabel produk.
 */
export async function quickUpdateAdminProduct(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID produk tidak valid', 400);

  const picked = {};
  for (const key of ['stock', 'price', 'discount_price']) {
    if (req.body?.[key] !== undefined) picked[key] = req.body[key];
  }
  if (Object.keys(picked).length === 0) {
    throw new AppError('Tidak ada data stok atau harga yang diubah', 400);
  }

  const data = validateProductPayload(picked, { partial: true });

  const existing = await query('SELECT * FROM products WHERE id = $1 LIMIT 1', [id]);
  if (existing.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);
  const current = existing.rows[0];

  const nextPrice = data.price !== undefined ? data.price : current.price;
  const nextDiscount = data.discount_price !== undefined ? data.discount_price : current.discount_price;
  if (nextDiscount !== null && nextDiscount >= nextPrice) {
    throw new AppError('Data produk tidak valid', 400, [
      { field: 'discount_price', message: 'Harga diskon harus lebih kecil dari harga normal' },
    ]);
  }

  const fields = [];
  const values = [];
  for (const [key, value] of Object.entries(data)) {
    values.push(value);
    fields.push(`${key} = $${values.length}`);
  }
  fields.push('updated_at = NOW()');
  values.push(id);

  const result = await query(
    `UPDATE products SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
    values
  );

  const changes = {};
  for (const key of Object.keys(data)) {
    changes[key] = { from: current[key], to: result.rows[0][key] };
  }
  await logAdminActivity(req.user, 'product.quick_edit', 'product', id, { sku: current.sku, changes });

  void triggerRagProductSync();

  res.status(200).json({ status: 'ok', message: 'Perubahan tersimpan', data: result.rows[0] });
}

/**
 * POST /api/admin/products/bulk-stock
 * Impor Excel/CSV (kolom: sku, stok) untuk memperbarui stok banyak judul sekaligus.
 */
export async function importStockFile(req, res) {
  if (!req.file) {
    throw new AppError('Berkas Excel/CSV wajib diunggah', 400, [
      { field: 'file', message: 'Pilih berkas .xlsx atau .csv terlebih dahulu' },
    ]);
  }

  const matrix = await parseStockFile(req.file);
  const { rows, errors } = normalizeStockRows(matrix);

  const client = await getClient();
  const changes = [];
  const notFound = [];
  let unchanged = 0;

  try {
    await client.query('BEGIN');

    const skus = rows.map((r) => r.sku);
    const found = await client.query(
      `SELECT id, sku, name, stock
       FROM products
       WHERE LOWER(sku) = ANY($1::text[])
       FOR UPDATE`,
      [skus.map((s) => s.toLowerCase())]
    );
    const bySku = new Map(found.rows.map((p) => [p.sku.toLowerCase(), p]));

    for (const row of rows) {
      const product = bySku.get(row.sku.toLowerCase());
      if (!product) {
        notFound.push(row.sku);
        continue;
      }
      if (product.stock === row.stock) {
        unchanged += 1;
        continue;
      }
      await client.query('UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2', [row.stock, product.id]);
      changes.push({ sku: product.sku, name: product.name, before: product.stock, after: row.stock });
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Abaikan jika sudah rollback
    }
    throw error;
  } finally {
    client.release();
  }

  if (changes.length > 0) {
    await logAdminActivity(req.user, 'product.bulk_stock', 'product', null, {
      updated: changes.length,
      unchanged,
      not_found: notFound.length,
      sample: changes.slice(0, 20),
    });
    void triggerRagProductSync();
  }

  res.status(200).json({
    status: 'ok',
    message: `${changes.length} produk diperbarui, ${unchanged} tidak berubah, ${notFound.length} SKU tidak ditemukan`,
    data: {
      total_rows: rows.length,
      updated: changes.length,
      unchanged,
      not_found: notFound,
      invalid: errors,
      changes: changes.slice(0, 200),
    },
  });
}

/**
 * GET /api/admin/products/bulk-stock/template
 * Template CSV berisi seluruh SKU beserta stok saat ini, siap diedit lalu diunggah kembali.
 */
export async function downloadStockTemplate(_req, res) {
  const result = await query('SELECT sku, name, stock FROM products ORDER BY name ASC');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="template-impor-stok-gerai-muslim.csv"');
  res.status(200).send(buildStockTemplateCsv(result.rows));
}
