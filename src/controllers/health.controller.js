import { env } from '../config/env.js';

/**
 * Mengembalikan status kesehatan API Express.js.
 */
export function getHealth(_req, res) {
  res.status(200).json({
    status: 'ok',
    message: 'Backend Express.js berjalan dengan baik',
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
  });
}
