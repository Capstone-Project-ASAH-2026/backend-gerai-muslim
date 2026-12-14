import { query } from '../config/db.js';
import {
  AppError,
  PARTNER_STATUSES,
  parseStrictInteger,
  validatePartnerPayload,
} from '../utils/validators.js';

/**
 * POST /api/partners/apply
 * Formulir pendaftaran mitra sekolah/reseller dari halaman /kemitraan.
 */
export async function submitPartnerApplication(req, res) {
  // Honeypot anti-spam: bot mengisi kolom tersembunyi "website"; manusia tidak.
  if (typeof req.body?.website === 'string' && req.body.website.trim() !== '') {
    return res.status(201).json({ status: 'ok', message: 'Pendaftaran mitra berhasil dikirim' });
  }

  const data = validatePartnerPayload(req.body);

  const result = await query(
    `INSERT INTO partner_applications (
       contact_name, organization_name, partner_type, phone, email, city, message
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, status, created_at`,
    [data.contact_name, data.organization_name, data.partner_type, data.phone, data.email, data.city, data.message]
  );

  return res.status(201).json({
    status: 'ok',
    message: 'Terima kasih! Pendaftaran mitra Anda sudah kami terima dan akan dihubungi tim Gerai Muslim.',
    data: result.rows[0],
  });
}

/* ==================== ADMIN: PENDAFTAR MITRA ==================== */

export async function listAdminPartners(req, res) {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const params = [];
  let where = '';
  if (status) {
    params.push(status);
    where = 'WHERE status = $1';
  }

  const result = await query(
    `SELECT * FROM partner_applications ${where} ORDER BY created_at DESC, id DESC`,
    params
  );
  res.status(200).json({ status: 'ok', data: result.rows });
}

export async function updateAdminPartner(req, res) {
  const id = parseStrictInteger(req.params.id);
  if (!id || id <= 0) throw new AppError('ID pendaftar mitra tidak valid', 400);

  const status = typeof req.body?.status === 'string' ? req.body.status.trim() : '';
  if (!PARTNER_STATUSES.includes(status)) {
    throw new AppError('Status pendaftar mitra tidak valid', 400, [
      { field: 'status', message: `Status harus salah satu dari: ${PARTNER_STATUSES.join(', ')}` },
    ]);
  }

  const note = typeof req.body?.admin_note === 'string' && req.body.admin_note.trim() ? req.body.admin_note.trim() : null;

  const result = await query(
    `UPDATE partner_applications
     SET status = $1, admin_note = COALESCE($2, admin_note), updated_at = NOW()
     WHERE id = $3
     RETURNING *`,
    [status, note, id]
  );
  if (result.rowCount === 0) throw new AppError('Pendaftar mitra tidak ditemukan', 404);

  res.status(200).json({ status: 'ok', message: 'Status pendaftar mitra diperbarui', data: result.rows[0] });
}
