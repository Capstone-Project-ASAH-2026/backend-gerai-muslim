import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import {
  authenticateCustomerPassword,
  processGoogleAuth,
} from '../src/controllers/customerAuth.controller.js';

const MOCK_GOOGLE_PROFILE = {
  googleSub: 'google-sub-123456',
  email: 'bunda.aisyah@gmail.com',
  name: 'Bunda Aisyah',
  avatarUrl: 'https://lh3.googleusercontent.com/a/mock-avatar',
};

test('processGoogleAuth mode login menolak akun Google baru dengan 404 GOOGLE_ACCOUNT_NOT_REGISTERED tanpa INSERT', async () => {
  const queries = [];
  const res = await processGoogleAuth(
    { credential: 'valid-token', mode: 'login' },
    {
      verifyToken: async () => MOCK_GOOGLE_PROFILE,
      dbQuery: async (sql) => {
        queries.push(sql);
        return { rowCount: 0, rows: [] };
      },
    }
  );

  assert.equal(res.httpStatus, 404);
  assert.equal(res.payload.status, 'error');
  assert.equal(res.payload.code, 'GOOGLE_ACCOUNT_NOT_REGISTERED');
  assert.equal(res.payload.data.email, MOCK_GOOGLE_PROFILE.email);
  assert.equal(queries.length, 1);
  assert.doesNotMatch(queries[0], /INSERT INTO/i);
});

test('processGoogleAuth mode register mendaftarkan akun customer baru (201) dengan auth_provider=google dan JWT valid', async () => {
  const queries = [];
  const res = await processGoogleAuth(
    { credential: 'valid-token', mode: 'register' },
    {
      verifyToken: async () => MOCK_GOOGLE_PROFILE,
      dbQuery: async (sql, params) => {
        queries.push({ sql, params });
        if (/SELECT/i.test(sql)) {
          return { rowCount: 0, rows: [] };
        }
        return {
          rowCount: 1,
          rows: [
            {
              id: 88,
              name: params[0],
              email: params[1],
              phone: null,
              default_address: null,
              default_city: null,
              default_postal_code: null,
              role: 'customer',
              auth_provider: 'google',
              avatar_url: params[3],
              created_at: new Date().toISOString(),
            },
          ],
        };
      },
    }
  );

  assert.equal(res.httpStatus, 201);
  assert.equal(res.payload.data.is_new_user, true);
  assert.equal(res.payload.data.user.auth_provider, 'google');
  assert.equal(res.payload.data.user.email, MOCK_GOOGLE_PROFILE.email);

  const decoded = jwt.verify(res.payload.data.token, env.jwtSecret);
  assert.equal(decoded.id, 88);
  assert.equal(decoded.role, 'customer');
  assert.match(queries[1].sql, /INSERT INTO users/i);
});

test('processGoogleAuth mode register langsung meloloskan masuk (200) bila akun Google sudah terdaftar', async () => {
  const res = await processGoogleAuth(
    { credential: 'valid-token', mode: 'register' },
    {
      verifyToken: async () => MOCK_GOOGLE_PROFILE,
      dbQuery: async () => ({
        rowCount: 1,
        rows: [
          {
            id: 42,
            name: 'Bunda Aisyah',
            email: MOCK_GOOGLE_PROFILE.email,
            phone: '081234567890',
            default_address: null,
            default_city: null,
            default_postal_code: null,
            role: 'customer',
            is_active: true,
            google_sub: MOCK_GOOGLE_PROFILE.googleSub,
            auth_provider: 'google',
            avatar_url: MOCK_GOOGLE_PROFILE.avatarUrl,
            created_at: new Date().toISOString(),
          },
        ],
      }),
    }
  );

  assert.equal(res.httpStatus, 200);
  assert.equal(res.payload.data.is_new_user, false);
  assert.equal(res.payload.data.user.id, 42);
});

test('processGoogleAuth mode login menautkan google_sub pada akun customer lama yang sudah terdaftar via email', async () => {
  let updatedSub = null;
  const res = await processGoogleAuth(
    { credential: 'valid-token', mode: 'login' },
    {
      verifyToken: async () => MOCK_GOOGLE_PROFILE,
      dbQuery: async (sql, params) => {
        if (/SELECT/i.test(sql)) {
          return {
            rowCount: 1,
            rows: [
              {
                id: 19,
                name: 'Bunda Aisyah',
                email: MOCK_GOOGLE_PROFILE.email,
                phone: '081299988877',
                default_address: 'Jl. Melati No. 5',
                default_city: 'Depok',
                default_postal_code: '16426',
                role: 'customer',
                is_active: true,
                google_sub: null,
                auth_provider: 'local',
                avatar_url: null,
                created_at: new Date().toISOString(),
              },
            ],
          };
        }
        updatedSub = params[0];
        return {
          rowCount: 1,
          rows: [
            {
              id: 19,
              name: 'Bunda Aisyah',
              email: MOCK_GOOGLE_PROFILE.email,
              phone: '081299988877',
              default_address: 'Jl. Melati No. 5',
              default_city: 'Depok',
              default_postal_code: '16426',
              role: 'customer',
              auth_provider: 'local',
              avatar_url: params[1],
              created_at: new Date().toISOString(),
            },
          ],
        };
      },
    }
  );

  assert.equal(res.httpStatus, 200);
  assert.equal(updatedSub, MOCK_GOOGLE_PROFILE.googleSub);
  assert.equal(res.payload.data.user.avatar_url, MOCK_GOOGLE_PROFILE.avatarUrl);
});

test('processGoogleAuth menolak akun admin dengan status 403 Forbidden', async () => {
  await assert.rejects(
    () =>
      processGoogleAuth(
        { credential: 'valid-token', mode: 'login' },
        {
          verifyToken: async () => ({
            googleSub: 'admin-sub',
            email: 'admin@geraimuslim.id',
            name: 'Admin',
            avatarUrl: null,
          }),
          dbQuery: async () => ({
            rowCount: 1,
            rows: [
              {
                id: 1,
                name: 'Admin Gerai Muslim',
                email: 'admin@geraimuslim.id',
                role: 'admin',
                is_active: true,
                google_sub: null,
              },
            ],
          }),
        }
      ),
    (err) => err.statusCode === 403
  );
});

test('authenticateCustomerPassword menolak akun Google tanpa password_hash dengan 401 ramah', async () => {
  await assert.rejects(
    () =>
      authenticateCustomerPassword(
        { email: MOCK_GOOGLE_PROFILE.email, password: 'sembarang-password' },
        {
          dbQuery: async () => ({
            rowCount: 1,
            rows: [
              {
                id: 88,
                name: 'Bunda Aisyah',
                email: MOCK_GOOGLE_PROFILE.email,
                role: 'customer',
                is_active: true,
                password_hash: null,
              },
            ],
          }),
        }
      ),
    (err) => err.statusCode === 401 && /Google/i.test(err.message)
  );
});
