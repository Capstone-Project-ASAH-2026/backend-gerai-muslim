import { checkDatabaseHealth } from '../config/db.js';
import { env } from '../config/env.js';

/**
 * Mengembalikan status kesehatan API Express.js beserta status koneksi database.
 */
export async function getHealth(_req, res) {
  const database = await checkDatabaseHealth();

  res.status(200).json({
    status: 'ok',
    message: 'Backend Express.js berjalan dengan baik',
    environment: env.nodeEnv,
    database,
    timestamp: new Date().toISOString(),
  });
}
