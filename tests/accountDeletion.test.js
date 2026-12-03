import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {
  authenticateCustomerPassword,
  processAccountDeletionRequest,
  processGoogleAuth,
} from '../src/controllers/customerAuth.controller.js';
import { purgeExpiredDeletedAccounts } from '../src/services/accountDeletion.service.js';

const FUTURE_SCHEDULE = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
const PAST_SCHEDULE = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

test('processAccountDeletionRequest menolak konfirmasi selain HAPUS dan menolak bila masih ada pesanan aktif', async () => {
  await assert.rejects(
    () =>
      processAccountDeletionRequest(
        { userId: 10, password: '', confirmationText: 'batal' },
        { dbQuery: async () => ({ rowCount: 0, rows: [] }) }
      ),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () =>
      processAccountDeletionRequest(
        { userId: 10, password: '', confirmationText: 'HAPUS' },
        {
          dbQuery: async (sql) => {
            if (/FROM users/i.test(sql)) {
              return {
                rowCount: 1,
                rows: [
                  {
                    id: 10,
                    name: 'Zer Ryn',
                    email: 'zewryn11@gmail.com',
                    role: 'customer',
                    is_active: true,
                    password_hash: null,
                    auth_provider: 'google',
                    deletion_scheduled_at: null,
                  },
                ],
              };
            }
            return { rowCount: 1, rows: [{ active_count: 1 }] };
          },
        }
      ),
    (err) => err.statusCode === 409
  );
});

test('processAccountDeletionRequest menjadwalkan hapus 30 hari dengan validasi password untuk akun lokal dan tanpa password untuk akun Google', async () => {
  const localHash = await bcrypt.hash('rahasia123', 4);

  await assert.rejects(
    () =>
      processAccountDeletionRequest(
        { userId: 11, password: 'salah', confirmationText: 'HAPUS' },
        {
          dbQuery: async () => ({
            rowCount: 1,
            rows: [
              {
                id: 11,
                role: 'customer',
                is_active: true,
                password_hash: localHash,
                auth_provider: 'local',
                deletion_scheduled_at: null,
              },
            ],
          }),
        }
      ),
    (err) => err.statusCode === 401
  );

  const scheduledRes = await processAccountDeletionRequest(
    { userId: 10, password: '', confirmationText: 'hapus' },
    {
      dbQuery: async (sql) => {
        if (/FROM users/i.test(sql)) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 10,
                role: 'customer',
                is_active: true,
                password_hash: null,
                auth_provider: 'google',
                deletion_scheduled_at: null,
              },
            ],
          };
        }
        if (/FROM orders/i.test(sql)) {
          return { rowCount: 1, rows: [{ active_count: 0 }] };
        }
        return {
          rowCount: 1,
          rows: [
            {
              id: 10,
              email: 'zewryn11@gmail.com',
              deletion_requested_at: new Date().toISOString(),
              deletion_scheduled_at: FUTURE_SCHEDULE,
            },
          ],
        };
      },
    }
  );

  assert.equal(scheduledRes.grace_period_days, 30);
  assert.equal(scheduledRes.deletion_scheduled_at, FUTURE_SCHEDULE);
});

test('authenticateCustomerPassword membatalkan hapus akun jika login < 30 hari dengan password valid, namun tidak membatalkan jika password salah', async () => {
  const localHash = await bcrypt.hash('rahasia123', 4);
  let updateCalledWithWrongPw = false;

  await assert.rejects(
    () =>
      authenticateCustomerPassword(
        { email: 'pelanggan@gmail.com', password: 'password-salah' },
        {
          dbQuery: async (sql) => {
            if (/UPDATE users/i.test(sql)) {
              updateCalledWithWrongPw = true;
            }
            return {
              rowCount: 1,
              rows: [
                {
                  id: 21,
                  name: 'Pelanggan Uji',
                  email: 'pelanggan@gmail.com',
                  role: 'customer',
                  is_active: false,
                  password_hash: localHash,
                  deletion_scheduled_at: FUTURE_SCHEDULE,
                },
              ],
            };
          },
        }
      ),
    (err) => err.statusCode === 401
  );
  assert.equal(updateCalledWithWrongPw, false);

  let cancelledViaUpdate = false;
  const okLogin = await authenticateCustomerPassword(
    { email: 'pelanggan@gmail.com', password: 'rahasia123' },
    {
      dbQuery: async (sql) => {
        if (/SELECT/i.test(sql)) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 21,
                name: 'Pelanggan Uji',
                email: 'pelanggan@gmail.com',
                role: 'customer',
                is_active: false,
                password_hash: localHash,
                deletion_scheduled_at: FUTURE_SCHEDULE,
              },
            ],
          };
        }
        cancelledViaUpdate = /deletion_scheduled_at\s*=\s*NULL/i.test(sql);
        return {
          rowCount: 1,
          rows: [
            {
              id: 21,
              name: 'Pelanggan Uji',
              email: 'pelanggan@gmail.com',
              role: 'customer',
              auth_provider: 'local',
              deletion_requested_at: null,
              deletion_scheduled_at: null,
              created_at: new Date().toISOString(),
            },
          ],
        };
      },
    }
  );

  assert.equal(cancelledViaUpdate, true);
  assert.equal(okLogin.deletion_cancelled, true);
  assert.equal(okLogin.user.deletion_scheduled_at, null);
});

test('processGoogleAuth membatalkan hapus akun otomatis saat login Google dalam masa tunggu < 30 hari', async () => {
  let resetSqlExecuted = false;
  const res = await processGoogleAuth(
    { credential: 'valid-token', mode: 'login' },
    {
      verifyToken: async () => ({
        googleSub: 'sub-999',
        email: 'zewryn11@gmail.com',
        name: 'Zer Ryn',
        avatarUrl: 'https://lh3.googleusercontent.com/avatar',
      }),
      dbQuery: async (sql) => {
        if (/SELECT/i.test(sql)) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 30,
                name: 'Zer Ryn',
                email: 'zewryn11@gmail.com',
                role: 'customer',
                is_active: false,
                google_sub: 'sub-999',
                auth_provider: 'google',
                avatar_url: null,
                deletion_requested_at: new Date().toISOString(),
                deletion_scheduled_at: FUTURE_SCHEDULE,
                created_at: new Date().toISOString(),
              },
            ],
          };
        }
        resetSqlExecuted = /deletion_scheduled_at\s*=\s*NULL/i.test(sql);
        return {
          rowCount: 1,
          rows: [
            {
              id: 30,
              name: 'Zer Ryn',
              email: 'zewryn11@gmail.com',
              role: 'customer',
              auth_provider: 'google',
              avatar_url: 'https://lh3.googleusercontent.com/avatar',
              deletion_requested_at: null,
              deletion_scheduled_at: null,
              created_at: new Date().toISOString(),
            },
          ],
        };
      },
    }
  );

  assert.equal(res.httpStatus, 200);
  assert.equal(resetSqlExecuted, true);
  assert.equal(res.payload.data.deletion_cancelled, true);
});

test('login setelah masa tunggu >= 30 hari menghapus akun permanen just-in-time dan menolak login', async () => {
  const localHash = await bcrypt.hash('rahasia123', 4);
  let deletedFromPasswordFlow = false;

  await assert.rejects(
    () =>
      authenticateCustomerPassword(
        { email: 'expired@gmail.com', password: 'rahasia123' },
        {
          dbQuery: async (sql) => {
            if (/SELECT/i.test(sql)) {
              return {
                rowCount: 1,
                rows: [
                  {
                    id: 50,
                    role: 'customer',
                    is_active: false,
                    password_hash: localHash,
                    deletion_scheduled_at: PAST_SCHEDULE,
                  },
                ],
              };
            }
            if (/DELETE FROM users/i.test(sql)) {
              deletedFromPasswordFlow = true;
            }
            return { rowCount: 1, rows: [] };
          },
        }
      ),
    (err) => err.statusCode === 401
  );
  assert.equal(deletedFromPasswordFlow, true);

  let deletedFromGoogleFlow = false;
  const googleRes = await processGoogleAuth(
    { credential: 'valid-token', mode: 'login' },
    {
      verifyToken: async () => ({
        googleSub: 'sub-expired',
        email: 'expired@gmail.com',
        name: 'Expired',
        avatarUrl: null,
      }),
      dbQuery: async (sql) => {
        if (/SELECT/i.test(sql)) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 50,
                role: 'customer',
                is_active: false,
                google_sub: 'sub-expired',
                deletion_scheduled_at: PAST_SCHEDULE,
              },
            ],
          };
        }
        if (/DELETE FROM users/i.test(sql)) {
          deletedFromGoogleFlow = true;
        }
        return { rowCount: 1, rows: [] };
      },
    }
  );

  assert.equal(deletedFromGoogleFlow, true);
  assert.equal(googleRes.httpStatus, 404);
  assert.equal(googleRes.payload.code, 'GOOGLE_ACCOUNT_NOT_REGISTERED');
});

test('purgeExpiredDeletedAccounts hanya menghapus akun customer yang sudah melewati 30 hari', async () => {
  let capturedSql = '';
  const summary = await purgeExpiredDeletedAccounts(async (sql) => {
    capturedSql = sql;
    return {
      rowCount: 2,
      rows: [
        { id: 101, email: 'a@gmail.com' },
        { id: 102, email: 'b@gmail.com' },
      ],
    };
  });

  assert.match(capturedSql, /DELETE FROM users/i);
  assert.match(capturedSql, /role = 'customer'/i);
  assert.match(capturedSql, /deletion_scheduled_at <= NOW\(\)/i);
  assert.equal(summary.deletedCount, 2);
});
