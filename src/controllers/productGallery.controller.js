import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query } from '../config/db.js';
import { AppError, parseStrictInteger } from '../utils/validators.js';

export const MAX_GALLERY_IMAGES = 4; // sampul utama + 4 foto tambahan = 5 gambar per produk

const UPLOADS_ROOT = fileURLToPath(new URL('../../uploads', import.meta.url));

async function removeUploadedFiles(files = []) {
  await Promise.all(files.map((file) => unlink(file.path).catch(() => undefined)));
}

async function ensureProductExists(productId) {
  const result = await query('SELECT id FROM products WHERE id = $1 LIMIT 1', [productId]);
  if (result.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);
}

/**
 * GET /api/admin/products/:id/images
 */
export async function listProductImages(req, res) {
  const productId = parseStrictInteger(req.params.id);
  if (!productId || productId <= 0) throw new AppError('ID produk tidak valid', 400);
  await ensureProductExists(productId);

  const result = await query(
    'SELECT id, image_url, sort_order FROM product_images WHERE product_id = $1 ORDER BY sort_order ASC, id ASC',
    [productId]
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

/**
 * POST /api/admin/products/:id/images  (multipart, field "images", maks. 4 foto tambahan per produk)
 */
export async function addProductImages(req, res) {
  const files = Array.isArray(req.files) ? req.files : [];
  const productId = parseStrictInteger(req.params.id);

  try {
    if (!productId || productId <= 0) throw new AppError('ID produk tidak valid', 400);
    await ensureProductExists(productId);

    if (files.length === 0) {
      throw new AppError('Pilih minimal satu foto untuk diunggah', 400, [
        { field: 'images', message: 'Pilih foto JPG, PNG, atau WebP' },
      ]);
    }

    const countRes = await query('SELECT COUNT(*)::int AS total, COALESCE(MAX(sort_order), 0)::int AS max_sort FROM product_images WHERE product_id = $1', [productId]);
    const { total, max_sort: maxSort } = countRes.rows[0];

    if (total + files.length > MAX_GALLERY_IMAGES) {
      throw new AppError(
        `Galeri maksimal ${MAX_GALLERY_IMAGES} foto tambahan (sudah ada ${total}). Hapus foto lama bila ingin mengganti.`,
        400,
        [{ field: 'images', message: `Sisa kuota foto tambahan: ${Math.max(0, MAX_GALLERY_IMAGES - total)}` }]
      );
    }

    const inserted = [];
    for (let index = 0; index < files.length; index += 1) {
      const imageUrl = `/uploads/products/${files[index].filename}`;
      const row = await query(
        'INSERT INTO product_images (product_id, image_url, sort_order) VALUES ($1, $2, $3) RETURNING id, image_url, sort_order',
        [productId, imageUrl, maxSort + index + 1]
      );
      inserted.push(row.rows[0]);
    }

    res.status(201).json({ status: 'ok', message: `${inserted.length} foto galeri ditambahkan`, data: inserted });
  } catch (error) {
    await removeUploadedFiles(files);
    throw error;
  }
}

/**
 * DELETE /api/admin/products/:id/images/:imageId
 */
export async function deleteProductImage(req, res) {
  const productId = parseStrictInteger(req.params.id);
  const imageId = parseStrictInteger(req.params.imageId);
  if (!productId || productId <= 0 || !imageId || imageId <= 0) throw new AppError('ID tidak valid', 400);

  const result = await query(
    'DELETE FROM product_images WHERE id = $1 AND product_id = $2 RETURNING image_url',
    [imageId, productId]
  );
  if (result.rowCount === 0) throw new AppError('Foto galeri tidak ditemukan', 404);

  const imageUrl = result.rows[0].image_url;
  if (typeof imageUrl === 'string' && imageUrl.startsWith('/uploads/products/')) {
    const filePath = path.join(UPLOADS_ROOT, 'products', path.basename(imageUrl));
    await unlink(filePath).catch(() => undefined);
  }

  res.status(200).json({ status: 'ok', message: 'Foto galeri dihapus' });
}
