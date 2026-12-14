import { query } from '../config/db.js';

/**
 * Mencatat riwayat perubahan oleh admin/staf (stok, status pesanan, voucher, staf).
 * Pencatatan bersifat best-effort: kegagalan log tidak boleh menggagalkan aksi utama.
 */
export async function logAdminActivity(user, action, entity = null, entityId = null, detail = null) {
  try {
    await query(
      `INSERT INTO admin_activity_logs (user_id, user_name, action, entity, entity_id, detail)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        user?.id ?? null,
        user?.name ?? null,
        action,
        entity,
        entityId === null || entityId === undefined ? null : String(entityId),
        detail === null ? null : JSON.stringify(detail),
      ]
    );
  } catch {
    // Abaikan agar operasional toko tetap berjalan
  }
}
