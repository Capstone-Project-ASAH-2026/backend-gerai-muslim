import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import {
  optionalAuth,
  requireAdmin,
  requireCustomer,
} from '../src/middlewares/authMiddleware.js';
import {
  AppError,
  validateCustomerProfilePayload,
  validateCustomerRegisterPayload,
} from '../src/utils/validators.js';

test('validateCustomerRegisterPayload menerima data pelanggan valid dan menolak input bermasalah', () => {
  const valid = validateCustomerRegisterPayload({
    name: 'Bunda Fatimah',
    email: '  Fatimah@Example.com ',
    phone: '081234567890',
    password: 'Password123',
  });
  assert.equal(valid.name, 'Bunda Fatimah');
  assert.equal(valid.email, 'fatimah@example.com');
  assert.equal(valid.phone, '081234567890');

  assert.throws(
    () =>
      validateCustomerRegisterPayload({
        name: 'A',
        email: 'email-tidak-valid',
        phone: '0812ABC',
        password: '123',
      }),
    (err) => {
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 400);
      const fields = err.errors.map((e) => e.field);
      assert.ok(fields.includes('name'));
      assert.ok(fields.includes('email'));
      assert.ok(fields.includes('phone'));
      assert.ok(fields.includes('password'));
      return true;
    }
  );
});

test('validateCustomerProfilePayload menormalisasi profil dan menolak nomor HP invalid', () => {
  const valid = validateCustomerProfilePayload({
    name: 'Ummu Umar',
    phone: '+62 812-3456-7890',
    default_address: 'Jl. Margonda No. 12',
    default_city: 'Kota Depok',
    default_postal_code: '16426',
  });
  assert.equal(valid.name, 'Ummu Umar');
  assert.equal(valid.default_city, 'Kota Depok');

  assert.throws(
    () =>
      validateCustomerProfilePayload({
        name: 'Ummu Umar',
        phone: 'nomor-huruf',
      }),
    (err) => err instanceof AppError && err.errors.some((e) => e.field === 'phone')
  );
});

test('isolasi role JWT: token pelanggan lolos requireCustomer namun ditolak 403 pada requireAdmin', () => {
  const customerToken = jwt.sign(
    { id: 10, email: 'pembeli@geraimuslim.id', name: 'Pembeli', role: 'customer' },
    env.jwtSecret
  );

  // Lolos requireCustomer
  const customerReq = { headers: { authorization: `Bearer ${customerToken}` } };
  let customerOk = false;
  requireCustomer(customerReq, {}, (err) => {
    customerOk = !err;
  });
  assert.equal(customerOk, true);
  assert.equal(customerReq.user.id, 10);
  assert.equal(customerReq.user.role, 'customer');

  // Ditolak 403 pada requireAdmin
  let adminErr = null;
  requireAdmin({ headers: { authorization: `Bearer ${customerToken}` } }, {}, (err) => {
    adminErr = err;
  });
  assert.ok(adminErr instanceof AppError);
  assert.equal(adminErr.statusCode, 403);

  // Token admin ditolak 403 pada requireCustomer
  const adminToken = jwt.sign(
    { id: 1, email: 'admin@geraimuslim.id', name: 'Admin', role: 'admin' },
    env.jwtSecret
  );
  let customerErr = null;
  requireCustomer({ headers: { authorization: `Bearer ${adminToken}` } }, {}, (err) => {
    customerErr = err;
  });
  assert.ok(customerErr instanceof AppError);
  assert.equal(customerErr.statusCode, 403);
});

test('optionalAuth membiarkan request tamu tanpa token dan memasang req.user jika token valid', () => {
  const guestReq = { headers: {} };
  let guestNext = false;
  optionalAuth(guestReq, {}, (err) => {
    guestNext = !err;
  });
  assert.equal(guestNext, true);
  assert.equal(guestReq.user, undefined);

  const customerToken = jwt.sign(
    { id: 22, email: 'tamu@example.com', name: 'Tamu Login', role: 'customer' },
    env.jwtSecret
  );
  const authReq = { headers: { authorization: `Bearer ${customerToken}` } };
  let authNext = false;
  optionalAuth(authReq, {}, (err) => {
    authNext = !err;
  });
  assert.equal(authNext, true);
  assert.equal(authReq.user.id, 22);
  assert.equal(authReq.user.role, 'customer');
});
