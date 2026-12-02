import { closePool } from '../config/db.js';
import { runMigration } from './migrate.js';
import { runSeed } from './seed.js';

/**
 * Menjalankan migrasi skema lalu seeding data awal secara berurutan.
 */
async function setupDatabase() {
  try {
    await runMigration();
    await runSeed();
  } finally {
    await closePool();
  }
}

setupDatabase().catch((error) => {
  console.error('Setup database gagal:', error.message);
  process.exitCode = 1;
});
