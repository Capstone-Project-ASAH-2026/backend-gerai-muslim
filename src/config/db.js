import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

let pool = null;

/**
 * Memeriksa apakah DATABASE_URL telah diisi secara valid (bukan placeholder).
 */
export function isDatabaseConfigured() {
  const url = (env.databaseUrl || '').trim();
  return Boolean(url) && !url.includes('GANTI_PASSWORD_POSTGRES');
}

/**
 * Mengembalikan instance pg.Pool (dibuat secara lazy bila terkonfigurasi).
 */
export function getPool() {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL belum dikonfigurasi pada backend/.env');
  }

  if (!pool) {
    pool = new Pool({
      connectionString: env.databaseUrl,
      connectionTimeoutMillis: 2000,
    });
  }

  return pool;
}

/**
 * Menjalankan kueri SQL dengan parameterized values.
 */
export async function query(text, params = []) {
  return getPool().query(text, params);
}

/**
 * Mengambil client dari pool untuk transaksi SQL manual.
 */
export async function getClient() {
  return getPool().connect();
}

/**
 * Menutup pool koneksi PostgreSQL secara bersih.
 */
export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/**
 * Memeriksa status kesehatan koneksi database untuk endpoint /api/health.
 */
export async function checkDatabaseHealth() {
  if (!isDatabaseConfigured()) {
    return {
      status: 'not_configured',
      detail: 'DATABASE_URL pada backend/.env masih menggunakan placeholder atau kosong',
    };
  }

  try {
    await getPool().query('SELECT 1 AS ok');
    return {
      status: 'connected',
      detail: 'Terhubung ke PostgreSQL',
    };
  } catch (error) {
    return {
      status: 'disconnected',
      detail: error instanceof Error ? error.message : 'Gagal terhubung ke PostgreSQL',
    };
  }
}
