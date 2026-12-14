import { query } from '../config/db.js';
import { logAdminActivity } from '../services/activityLog.service.js';
import { generateProductCaption } from '../services/captionAssistant.service.js';
import { AppError, parseStrictInteger } from '../utils/validators.js';

/**
 * POST /api/admin/products/:id/caption  { channel: 'tiktok' | 'whatsapp' | 'web' }
 * Asisten Draft Caption Promosi: memanggil AI-Service dengan spesifikasi buku nyata, tanpa mengarang harga.
 */
export async function createProductCaption(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID produk tidak valid', 400);

  const channel = typeof req.body?.channel === 'string' ? req.body.channel.trim().toLowerCase() : 'whatsapp';

  const result = await query('SELECT * FROM products WHERE id = $1 LIMIT 1', [id]);
  if (result.rowCount === 0) throw new AppError('Produk tidak ditemukan', 404);

  const generated = await generateProductCaption(result.rows[0], channel);

  await logAdminActivity(req.user, 'product.caption', 'product', id, { channel, source: generated.source });
  res.status(200).json({ status: 'ok', data: { channel, ...generated } });
}
