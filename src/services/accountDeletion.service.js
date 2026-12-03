import { query } from '../config/db.js';

export const ACCOUNT_DELETION_GRACE_DAYS = 30;
const DEFAULT_PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Menghapus permanen akun pelanggan (role = 'customer') yang masa tunggu 30 harinya sudah berakhir.
 * Tabel orders.user_id memakai ON DELETE SET NULL sehingga catatan transaksi penjualan tetap aman.
 */
export async function purgeExpiredDeletedAccounts(dbQuery = query) {
  const result = await dbQuery(
    `DELETE FROM users
     WHERE role = 'customer'
       AND deletion_scheduled_at IS NOT NULL
       AND deletion_scheduled_at <= NOW()
     RETURNING id, email`
  );

  return {
    deletedCount: result.rowCount || 0,
    deletedUsers: result.rows || [],
  };
}

/**
 * Menjalankan pembersihan awal dan scheduler berkala di background (non-blocking).
 */
export function startAccountDeletionScheduler({ intervalMs = DEFAULT_PURGE_INTERVAL_MS } = {}) {
  const runPurgeSafely = async () => {
    try {
      const { deletedCount } = await purgeExpiredDeletedAccounts();
      if (deletedCount > 0) {
        console.log(`[AccountDeletion] ${deletedCount} akun pelanggan kedaluwarsa (>30 hari) telah dihapus permanen.`);
      }
    } catch (error) {
      console.warn('[AccountDeletion] Pembersihan terjadwal dilewati:', error.message);
    }
  };

  void runPurgeSafely();
  const timer = setInterval(() => {
    void runPurgeSafely();
  }, intervalMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return timer;
}
