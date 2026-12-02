import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { requireAdmin } from '../src/middlewares/authMiddleware.js';
import {
  AppError,
  isValidPhone,
  slugify,
  validateOrderPayload,
  validateOrderStatusPayload,
  validateProductPayload,
} from '../src/utils/validators.js';

test('slugify mengubah judul produk menjadi slug bersih', () => {
  assert.equal(slugify('Seri Talqin Akhlak Anak (Abunnada)!'), 'seri-talqin-akhlak-anak-abunnada');
});

test('isValidPhone menerima nomor HP Indonesia dan menolak huruf', () => {
  assert.equal(isValidPhone('085227744877'), true);
  assert.equal(isValidPhone('+62 852-2774-4877'), true);
  assert.equal(isValidPhone('0852ABCD4877'), false);
  assert.equal(isValidPhone('12345'), false);
});

test('validateProductPayload menerima data produk valid dan menolak input tidak valid', () => {
  const valid = validateProductPayload({
    name: 'Buku Tauhid Anak',
    publisher: 'Ahlan',
    age_range: '4-6 Tahun',
    description: 'Pengenalan tauhid dasar',
    price: 85000,
    discount_price: 65000,
    stock: 10,
    is_preorder: 'true',
  });
  assert.equal(valid.price, 85000);
  assert.equal(valid.discount_price, 65000);
  assert.equal(valid.stock, 10);
  assert.equal(valid.is_preorder, true);

  assert.throws(
    () =>
      validateProductPayload({
        name: '',
        publisher: 'Ahlan',
        age_range: '4-6 Tahun',
        description: 'Deskripsi',
        price: -1000,
        stock: 'abc',
      }),
    (err) => {
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 400);
      const fields = err.errors.map((e) => e.field);
      assert.ok(fields.includes('name'));
      assert.ok(fields.includes('price'));
      assert.ok(fields.includes('stock'));
      return true;
    }
  );

  assert.throws(
    () =>
      validateProductPayload({
        name: 'Buku Diskon Salah',
        publisher: 'Ahlan',
        age_range: '4-6 Tahun',
        description: 'Deskripsi',
        price: 50000,
        discount_price: 60000,
        stock: 5,
      }),
    (err) => err instanceof AppError && err.errors.some((e) => e.field === 'discount_price')
  );
});

test('validateOrderPayload menolak keranjang kosong, qty <= 0, nomor HP huruf, dan alamat kosong', () => {
  const validOrder = validateOrderPayload({
    customer_name: 'Bunda Aisyah',
    customer_phone: '081234567890',
    shipping_address: 'Jl. Margonda Raya No. 10',
    city: 'Depok',
    items: [{ product_id: 1, quantity: 2 }],
  });
  assert.equal(validOrder.items.length, 1);
  assert.equal(validOrder.items[0].quantity, 2);

  assert.throws(
    () =>
      validateOrderPayload({
        customer_name: 'Bunda',
        customer_phone: '0812ABC67890',
        shipping_address: '',
        city: 'Depok',
        items: [],
      }),
    (err) => {
      assert.ok(err instanceof AppError);
      const fields = err.errors.map((e) => e.field);
      assert.ok(fields.includes('customer_phone'));
      assert.ok(fields.includes('shipping_address'));
      assert.ok(fields.includes('items'));
      return true;
    }
  );

  assert.throws(
    () =>
      validateOrderPayload({
        customer_name: 'Bunda',
        customer_phone: '081234567890',
        shipping_address: 'Depok',
        city: 'Depok',
        items: [{ product_id: 1, quantity: 0 }],
      }),
    (err) => err instanceof AppError && err.errors.some((e) => e.field === 'items[0].quantity')
  );
});

test('validateOrderStatusPayload menolak status Dikirim tanpa nomor resi dan menerima jika ada resi', () => {
  assert.throws(
    () => validateOrderStatusPayload({ status: 'Dikirim', tracking_number: '' }),
    (err) => err instanceof AppError && err.statusCode === 400 && err.errors.some((e) => e.field === 'tracking_number')
  );

  const ok = validateOrderStatusPayload({ status: 'Dikirim', tracking_number: 'JNE123456789' });
  assert.equal(ok.status, 'Dikirim');
  assert.equal(ok.tracking_number, 'JNE123456789');
});

test('requireAdmin menolak akses tanpa token/token salah dan meloloskan token admin valid', () => {
  let capturedErr = null;
  requireAdmin({ headers: {} }, {}, (err) => {
    capturedErr = err;
  });
  assert.ok(capturedErr instanceof AppError);
  assert.equal(capturedErr.statusCode, 401);

  capturedErr = null;
  requireAdmin({ headers: { authorization: 'Bearer token-palsu' } }, {}, (err) => {
    capturedErr = err;
  });
  assert.ok(capturedErr instanceof AppError);
  assert.equal(capturedErr.statusCode, 401);

  const validToken = jwt.sign({ id: 1, email: 'admin@geraimuslim.id', name: 'Admin', role: 'admin' }, env.jwtSecret);
  const req = { headers: { authorization: `Bearer ${validToken}` } };
  let nextCalledClean = false;
  requireAdmin(req, {}, (err) => {
    nextCalledClean = !err;
  });
  assert.equal(nextCalledClean, true);
  assert.equal(req.user.role, 'admin');
});
