import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AppError,
  phonesMatch,
  validateReviewPayload,
  validateStockAlertPayload,
} from '../src/utils/validators.js';
import { maskReviewerName, summarizeRatings } from '../src/services/review.service.js';

test('maskReviewerName menyamarkan nama belakang pembeli', () => {
  assert.equal(maskReviewerName('Siti Aisyah Putri'), 'Siti A.');
  assert.equal(maskReviewerName('  budi  '), 'budi');
  assert.equal(maskReviewerName(''), 'Pembeli');
  assert.equal(maskReviewerName(null), 'Pembeli');
});

test('summarizeRatings menghitung rata-rata, jumlah, dan sebaran bintang', () => {
  const summary = summarizeRatings([5, 5, 4, 3, '5', 9, 0, 'x']);
  assert.equal(summary.count, 5);
  assert.equal(summary.average, 4.4);
  assert.deepEqual(summary.distribution, { 1: 0, 2: 0, 3: 1, 4: 1, 5: 3 });
  assert.deepEqual(summarizeRatings([]), { count: 0, average: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
});

test('validateReviewPayload menerima rating 1-5 dan menolak input salah', () => {
  const valid = validateReviewPayload({ product_id: '12', rating: '5', comment: '  Bagus sekali  ' });
  assert.deepEqual(valid, { product_id: 12, rating: 5, comment: 'Bagus sekali' });
  assert.equal(validateReviewPayload({ product_id: 3, rating: 1 }).comment, null);

  for (const rating of [0, 6, 'abc', 4.5, undefined]) {
    assert.throws(
      () => validateReviewPayload({ product_id: 3, rating }),
      (err) => err instanceof AppError && err.errors.some((e) => e.field === 'rating')
    );
  }
  assert.throws(
    () => validateReviewPayload({ product_id: 0, rating: 5 }),
    (err) => err.errors.some((e) => e.field === 'product_id')
  );
  assert.throws(
    () => validateReviewPayload({ product_id: 3, rating: 5, comment: 'x'.repeat(1001) }),
    (err) => err.errors.some((e) => e.field === 'comment')
  );
});

test('validateStockAlertPayload mewajibkan minimal email atau No. WA yang valid', () => {
  assert.deepEqual(validateStockAlertPayload({ email: ' Ibu@Mail.COM ' }), { email: 'ibu@mail.com', phone: null });
  assert.deepEqual(validateStockAlertPayload({ phone: '0852-2774-4877' }), { email: null, phone: '0852-2774-4877' });

  assert.throws(
    () => validateStockAlertPayload({}),
    (err) => err instanceof AppError && err.errors[0].field === 'contact'
  );
  assert.throws(
    () => validateStockAlertPayload({ email: 'bukan-email', phone: 'abc' }),
    (err) => {
      const fields = err.errors.map((e) => e.field);
      assert.ok(fields.includes('email'));
      assert.ok(fields.includes('phone'));
      return true;
    }
  );
});

test('phonesMatch mengabaikan format dan awalan 0 / +62', () => {
  assert.equal(phonesMatch('0852-2774-4877', '+62 852 2774 4877'), true);
  assert.equal(phonesMatch('085227744877', '6285227744877'), true);
  assert.equal(phonesMatch('085227744877', '085227744878'), false);
  assert.equal(phonesMatch('', ''), false);
  assert.equal(phonesMatch('123', '123'), false);
});
