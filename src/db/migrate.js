import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { closePool, getPool, isDatabaseConfigured } from '../config/db.js';
import { env } from '../config/env.js';

const { Client } = pg;

/**
 * Memastikan database target tersedia, lalu menerapkan skema tabel dari schema.sql.
 */
export async function runMigration() {
  if (!isDatabaseConfigured()) {
    throw new Error(
      'DATABASE_URL pada backend/.env belum diisi. Ganti GANTI_PASSWORD_POSTGRES dengan password PostgreSQL lokal Anda.'
    );
  }

  const targetUrl = new URL(env.databaseUrl);
  const dbName = targetUrl.pathname.replace(/^\//, '');

  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Nama database "${dbName}" tidak valid. Gunakan hanya huruf, angka, dan garis bawah (_).`);
  }

  const adminUrl = new URL(env.databaseUrl);
  adminUrl.pathname = '/postgres';

  const adminClient = new Client({
    connectionString: adminUrl.toString(),
    connectionTimeoutMillis: 3000,
  });

  try {
    await adminClient.connect();
    const existsRes = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);

    if (existsRes.rowCount === 0) {
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      console.log(`Database "${dbName}" berhasil dibuat.`);
    } else {
      console.log(`Database "${dbName}" sudah tersedia.`);
    }
  } finally {
    await adminClient.end();
  }

  const schemaPath = new URL('./schema.sql', import.meta.url);
  const schemaSql = readFileSync(schemaPath, 'utf8');

  await getPool().query(schemaSql);
  console.log('Migrasi skema tabel PostgreSQL (schema.sql) berhasil diterapkan.');
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isMain) {
  runMigration()
    .catch((error) => {
      console.error('Gagal menjalankan migrasi database:', error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}
