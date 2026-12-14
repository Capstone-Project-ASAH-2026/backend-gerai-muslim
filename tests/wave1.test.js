import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AppError,
  parseVoucherDate,
  validateOrderPayload,
  validatePartnerPayload,
  validateVoucherPayload,
} from '../src/utils/validators.js';
import {
  assertVoucherUsable,
  calculateVoucherDiscount,
  evaluateVoucher,
  normalizeVoucherCode,
} from '../src/services/voucher.service.js';
import {
  buildStockTemplateCsv,
  normalizeStockRows,
  parseCsvText,
} from '../src/services/stockImport.service.js';

const baseVoucher = {
  code: 'DISKONWEB10',
  discount_type: 'percent',
  discount_value: 10,
  min_purchase: 100000,
  quota: 5,
  used_count: 2,
  starts_at: null,
  ends_at: null,
  is_active: true,
};

test('normalizeVoucherCode merapikan input pembeli', () => {
  assert.equal(normalizeVoucherCode('  diskonweb10 '), 'DISKONWEB10');
  assert.equal(normalizeVoucherCode(undefined), '');
});

test('calculateVoucherDiscount: persen, nominal, dan tidak pernah membuat total menjadi 0', () => {
  assert.equal(calculateVoucherDiscount(baseVoucher, 250000), 25000);
  assert.equal(calculateVoucherDiscount({ discount_type: 'nominal', discount_value: 15000 }, 80000), 15000);
  assert.equal(calculateVoucherDiscount({ discount_type: 'percent', discount_value: 100 }, 50000), 49999);
  assert.equal(calculateVoucherDiscount({ discount_type: 'nominal', discount_value: 99999 }, 40000), 39999);
});

test('evaluateVoucher memvalidasi minimal belanja, kuota, masa berlaku, dan status aktif', () => {
  const now = new Date('2026-12-10T05:00:00Z');

  assert.equal(evaluateVoucher(baseVoucher, 250000, now).valid, true);
  assert.equal(evaluateVoucher(baseVoucher, 250000, now).discount, 25000);

  const belowMin = evaluateVoucher(baseVoucher, 90000, now);
  assert.equal(belowMin.valid, false);
  assert.match(belowMin.message, /Minimal belanja/);

  assert.equal(evaluateVoucher({ ...baseVoucher, used_count: 5 }, 250000, now).valid, false);
  assert.equal(evaluateVoucher({ ...baseVoucher, quota: null, used_count: 999 }, 250000, now).valid, true);
  assert.equal(evaluateVoucher({ ...baseVoucher, is_active: false }, 250000, now).valid, false);
  assert.equal(evaluateVoucher({ ...baseVoucher, starts_at: '2026-12-15T00:00:00Z' }, 250000, now).valid, false);
  assert.equal(evaluateVoucher({ ...baseVoucher, ends_at: '2026-12-01T00:00:00Z' }, 250000, now).valid, false);
  assert.equal(evaluateVoucher(undefined, 250000, now).valid, false);
});

test('assertVoucherUsable melempar AppError pada field voucher_code', () => {
  assert.throws(
    () => assertVoucherUsable({ ...baseVoucher, used_count: 5 }, 250000),
    (err) => {
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 400);
      assert.equal(err.errors[0].field, 'voucher_code');
      return true;
    }
  );
});

test('validateVoucherPayload menerima voucher valid dan menolak input salah', () => {
  const valid = validateVoucherPayload({
    code: ' diskonweb10 ',
    discount_type: 'percent',
    discount_value: '10',
    min_purchase: '100000',
    quota: '50',
    starts_at: '2026-12-01',
    ends_at: '2026-12-31',
  });
  assert.equal(valid.code, 'DISKONWEB10');
  assert.equal(valid.discount_value, 10);
  assert.equal(valid.quota, 50);
  assert.equal(valid.is_active, true);
  assert.equal(valid.starts_at.toISOString(), '2026-11-30T17:00:00.000Z');
  assert.equal(valid.ends_at.toISOString(), '2026-12-31T16:59:59.000Z');

  assert.equal(validateVoucherPayload({ code: 'ABC', discount_type: 'nominal', discount_value: 5000, quota: '' }).quota, null);

  assert.throws(
    () => validateVoucherPayload({ code: 'a b', discount_type: 'persen', discount_value: 0 }),
    (err) => {
      const fields = err.errors.map((e) => e.field);
      assert.ok(fields.includes('code'));
      assert.ok(fields.includes('discount_type'));
      assert.ok(fields.includes('discount_value'));
      return true;
    }
  );

  assert.throws(
    () => validateVoucherPayload({ code: 'OVER', discount_type: 'percent', discount_value: 150 }),
    (err) => err.errors.some((e) => e.field === 'discount_value')
  );

  assert.throws(
    () =>
      validateVoucherPayload({
        code: 'TERBALIK',
        discount_type: 'nominal',
        discount_value: 1000,
        starts_at: '2026-12-20',
        ends_at: '2026-12-10',
      }),
    (err) => err.errors.some((e) => e.field === 'ends_at')
  );
});

test('parseVoucherDate membaca tanggal polos sebagai zona WIB', () => {
  assert.equal(parseVoucherDate(''), null);
  assert.equal(parseVoucherDate('bukan tanggal'), undefined);
  assert.equal(parseVoucherDate('2026-12-31', { endOfDay: true }).toISOString(), '2026-12-31T16:59:59.000Z');
});

test('validateOrderPayload menormalkan voucher_code dan menolak format salah', () => {
  const base = {
    customer_name: 'Ibu Widi',
    customer_phone: '085227744877',
    shipping_address: 'Jl. Curugan No. 90',
    city: 'Depok',
    items: [{ product_id: 1, quantity: 1 }],
  };
  assert.equal(validateOrderPayload({ ...base, voucher_code: ' diskonweb10 ' }).voucher_code, 'DISKONWEB10');
  assert.equal(validateOrderPayload(base).voucher_code, null);
  assert.throws(
    () => validateOrderPayload({ ...base, voucher_code: 'x y!' }),
    (err) => err.errors.some((e) => e.field === 'voucher_code')
  );
});

test('validatePartnerPayload menerima pendaftaran mitra dan menolak data tidak lengkap', () => {
  const valid = validatePartnerPayload({
    contact_name: 'Ustadzah Fatimah',
    organization_name: 'TK Islam Al-Hikmah',
    partner_type: 'Sekolah Islam / TK / PAUD / TPA',
    phone: '0812-3456-7890',
    email: 'Admin@Alhikmah.sch.id',
    city: 'Depok',
  });
  assert.equal(valid.email, 'admin@alhikmah.sch.id');
  assert.equal(valid.message, null);

  assert.throws(
    () => validatePartnerPayload({ contact_name: 'A', partner_type: 'Lainnya', phone: 'abc' }),
    (err) => {
      const fields = err.errors.map((e) => e.field);
      assert.ok(fields.includes('contact_name'));
      assert.ok(fields.includes('organization_name'));
      assert.ok(fields.includes('phone'));
      assert.ok(fields.includes('city'));
      return true;
    }
  );
});

test('parseCsvText mendeteksi pemisah titik koma dan tanda kutip', () => {
  const rows = parseCsvText('\uFEFFsku;nama_produk;stok\r\nGM-001;"Buku; Tauhid ""Anak""";12\r\n');
  assert.deepEqual(rows[0], ['sku', 'nama_produk', 'stok']);
  assert.deepEqual(rows[1], ['GM-001', 'Buku; Tauhid "Anak"', '12']);
});

test('normalizeStockRows memvalidasi SKU & stok, menandai baris bermasalah dan duplikat', () => {
  const { rows, errors } = normalizeStockRows([
    ['SKU', 'Nama', 'Stok Baru'],
    ['GM-001', 'Buku A', '12'],
    ['GM-002', 'Buku B', 'abc'],
    ['', '', ''],
    ['GM-003', 'Buku C', 7],
    ['gm-001', 'Buku A lagi', '20'],
    ['GM-004', 'Buku D', '-3'],
  ]);

  assert.deepEqual(
    rows.map((r) => [r.sku, r.stock]),
    [
      ['gm-001', 20],
      ['GM-003', 7],
    ]
  );
  const messages = errors.map((e) => e.message).join(' | ');
  assert.match(messages, /bilangan bulat/);
  assert.match(messages, /SKU muncul lagi/);
  assert.equal(errors.length, 3);
});

test('normalizeStockRows menolak berkas tanpa kolom sku/stok atau kosong', () => {
  assert.throws(() => normalizeStockRows([['kode', 'jumlah'], ['A', '1']]), AppError);
  assert.throws(() => normalizeStockRows([]), AppError);
});

test('buildStockTemplateCsv memakai pemisah titik koma dan meloloskan karakter khusus', () => {
  const csv = buildStockTemplateCsv([{ sku: 'GM-001', name: 'Buku; "Seru"', stock: 3 }]);
  assert.ok(csv.startsWith('\uFEFFsku;nama_produk;stok'));
  assert.match(csv, /GM-001;"Buku; ""Seru""";3/);
});
