import { query } from '../config/db.js';
import { logAdminActivity } from '../services/activityLog.service.js';
import { evaluateVoucher, normalizeVoucherCode } from '../services/voucher.service.js';
import { AppError, parseStrictInteger, validateVoucherPayload } from '../utils/validators.js';

/**
 * POST /api/vouchers/validate
 * Pratinjau potongan di halaman checkout. Validasi final tetap dijalankan saat pesanan dibuat.
 */
export async function previewVoucher(req, res) {
  const code = normalizeVoucherCode(req.body?.code);
  const subtotal = parseStrictInteger(req.body?.subtotal);

  if (!code) {
    throw new AppError('Kode voucher wajib diisi', 400, [{ field: 'voucher_code', message: 'Masukkan kode voucher' }]);
  }
  if (subtotal === null || subtotal <= 0) {
    throw new AppError('Subtotal belanja tidak valid', 400, [{ field: 'subtotal', message: 'Subtotal harus lebih dari 0' }]);
  }

  const result = await query('SELECT * FROM vouchers WHERE code = $1 LIMIT 1', [code]);
  const voucher = result.rows[0];
  const evaluation = evaluateVoucher(voucher, subtotal);

  if (!evaluation.valid) {
    throw new AppError(evaluation.message, 400, [{ field: 'voucher_code', message: evaluation.message }]);
  }

  res.status(200).json({
    status: 'ok',
    message: evaluation.message,
    data: {
      code: voucher.code,
      description: voucher.description,
      discount_type: voucher.discount_type,
      discount_value: voucher.discount_value,
      discount_amount: evaluation.discount,
    },
  });
}

/* ==================== ADMIN: MANAJEMEN VOUCHER ==================== */

export async function listAdminVouchers(_req, res) {
  const result = await query('SELECT * FROM vouchers ORDER BY created_at DESC, id DESC');
  res.status(200).json({ status: 'ok', data: result.rows });
}

export async function createAdminVoucher(req, res) {
  const data = validateVoucherPayload(req.body, { partial: false });

  try {
    const result = await query(
      `INSERT INTO vouchers (
         code, description, discount_type, discount_value, min_purchase,
         quota, starts_at, ends_at, is_active
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        data.code,
        data.description ?? null,
        data.discount_type,
        data.discount_value,
        data.min_purchase ?? 0,
        data.quota ?? null,
        data.starts_at ?? null,
        data.ends_at ?? null,
        data.is_active ?? true,
      ]
    );

    await logAdminActivity(req.user, 'voucher.create', 'voucher', result.rows[0].id, { code: data.code });
    res.status(201).json({ status: 'ok', message: `Voucher ${data.code} berhasil dibuat`, data: result.rows[0] });
  } catch (error) {
    if (error?.code === '23505') {
      throw new AppError('Kode voucher sudah digunakan', 409, [{ field: 'code', message: 'Kode voucher sudah digunakan' }]);
    }
    throw error;
  }
}

export async function updateAdminVoucher(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID voucher tidak valid', 400);

  const data = validateVoucherPayload(req.body, { partial: true });

  const existing = await query('SELECT * FROM vouchers WHERE id = $1 LIMIT 1', [id]);
  if (existing.rowCount === 0) throw new AppError('Voucher tidak ditemukan', 404);
  const current = existing.rows[0];

  const nextType = data.discount_type ?? current.discount_type;
  const nextValue = data.discount_value ?? current.discount_value;
  if (nextType === 'percent' && nextValue > 100) {
    throw new AppError('Data voucher tidak valid', 400, [{ field: 'discount_value', message: 'Potongan persen maksimal 100' }]);
  }

  const nextQuota = data.quota !== undefined ? data.quota : current.quota;
  if (nextQuota !== null && nextQuota < current.used_count) {
    throw new AppError('Data voucher tidak valid', 400, [
      { field: 'quota', message: `Kuota tidak boleh lebih kecil dari pemakaian saat ini (${current.used_count})` },
    ]);
  }

  const nextStarts = data.starts_at !== undefined ? data.starts_at : current.starts_at;
  const nextEnds = data.ends_at !== undefined ? data.ends_at : current.ends_at;
  if (nextStarts && nextEnds && new Date(nextEnds) <= new Date(nextStarts)) {
    throw new AppError('Data voucher tidak valid', 400, [{ field: 'ends_at', message: 'Tanggal berakhir harus setelah tanggal mulai' }]);
  }

  const fields = [];
  const values = [];
  for (const [key, value] of Object.entries(data)) {
    values.push(value);
    fields.push(`${key} = $${values.length}`);
  }
  if (fields.length === 0) throw new AppError('Tidak ada data voucher yang diubah', 400);

  fields.push('updated_at = NOW()');
  values.push(id);

  const result = await query(
    `UPDATE vouchers SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING *`,
    values
  );

  await logAdminActivity(req.user, 'voucher.update', 'voucher', id, { code: current.code });
  res.status(200).json({ status: 'ok', message: 'Voucher berhasil diperbarui', data: result.rows[0] });
}

export async function deleteAdminVoucher(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID voucher tidak valid', 400);

  const result = await query('DELETE FROM vouchers WHERE id = $1 RETURNING code', [id]);
  if (result.rowCount === 0) throw new AppError('Voucher tidak ditemukan', 404);

  await logAdminActivity(req.user, 'voucher.delete', 'voucher', id, { code: result.rows[0].code });
  res.status(200).json({ status: 'ok', message: `Voucher ${result.rows[0].code} berhasil dihapus` });
}
