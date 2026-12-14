import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AppError,
  parseChartRange,
  validateStaffPayload,
} from '../src/utils/validators.js';
import {
  buildProductSpec,
  buildTemplateCaption,
  extractMentionedPrices,
  findUnverifiedPrices,
  generateProductCaption,
} from '../src/services/captionAssistant.service.js';

const product = {
  name: 'Seri Doa Harian Anak',
  publisher: 'Penerbit Cahaya',
  age_range: '4-6 Tahun',
  book_format: 'Hardcover',
  price: 85000,
  discount_price: 76500,
  stock: 12,
  is_preorder: false,
  preorder_estimate: null,
  description: 'Kumpulan doa harian dengan ilustrasi berwarna untuk anak.',
};

test('parseChartRange hanya menerima 7 atau 30 hari', () => {
  assert.equal(parseChartRange('30'), 30);
  assert.equal(parseChartRange('7'), 7);
  assert.equal(parseChartRange('90'), 7);
  assert.equal(parseChartRange(undefined), 7);
});

test('validateStaffPayload memvalidasi akun staf', () => {
  const ok = validateStaffPayload({ name: ' Siti ', email: 'Siti@Mail.com', password: 'rahasia123' });
  assert.deepEqual(ok, { name: 'Siti', email: 'siti@mail.com', password: 'rahasia123' });

  assert.throws(
    () => validateStaffPayload({ name: 'S', email: 'x', password: 'pendek' }),
    (err) => {
      assert.ok(err instanceof AppError);
      const fields = err.errors.map((e) => e.field);
      assert.ok(fields.includes('name') && fields.includes('email') && fields.includes('password'));
      return true;
    }
  );

  // Partial: password kosong berarti tidak diganti
  assert.deepEqual(validateStaffPayload({ is_active: false, password: '' }, { partial: true }), { is_active: false });
});

test('extractMentionedPrices membaca berbagai penulisan harga', () => {
  assert.deepEqual(extractMentionedPrices('Hanya Rp 85.000 saja!').sort(), [85000]);
  assert.deepEqual(extractMentionedPrices('Rp76.500 atau Rp 1.250.000').sort((a, b) => a - b), [76500, 1250000]);
  assert.deepEqual(extractMentionedPrices('cuma 50rb, bonus 20k').sort((a, b) => a - b), [20000, 50000]);
  assert.deepEqual(extractMentionedPrices('Diskon 10% hari ini'), []);
});

test('findUnverifiedPrices menandai harga karangan dan meloloskan harga asli', () => {
  const spec = buildProductSpec(product);
  assert.deepEqual(findUnverifiedPrices('Harga spesial Rp76.500, normal Rp85.000', spec), []);
  assert.deepEqual(findUnverifiedPrices('Cuma Rp 50.000 saja', spec), [50000]);
});

test('buildTemplateCaption memakai harga asli dan sesuai kanal', () => {
  const spec = buildProductSpec(product);
  const tiktok = buildTemplateCaption(spec, 'tiktok');
  const wa = buildTemplateCaption(spec, 'whatsapp');
  const web = buildTemplateCaption(spec, 'web');

  for (const text of [tiktok, wa, web]) {
    assert.match(text, /Seri Doa Harian Anak/);
    assert.deepEqual(findUnverifiedPrices(text, spec), []);
    assert.match(text, /Rp76\.500/);
  }
  assert.match(tiktok, /#GeraiMuslim/);
  assert.match(wa, /Assalamu'alaikum/);
  assert.doesNotMatch(web, /#GeraiMuslim/);
});

test('buildTemplateCaption menjelaskan status Pre-Order dan stok kosong tanpa mengarang', () => {
  const po = buildTemplateCaption(
    buildProductSpec({ ...product, discount_price: null, is_preorder: true, preorder_estimate: 'Estimasi kirim Januari 2027' }),
    'web'
  );
  assert.match(po, /Pre-Order/);
  assert.match(po, /Januari 2027/);
  assert.doesNotMatch(po, /normal/);

  const empty = buildTemplateCaption(buildProductSpec({ ...product, stock: 0 }), 'web');
  assert.match(empty, /Stok sedang kosong/);
});

test('generateProductCaption menolak kanal tidak valid dan jatuh ke template tanpa AI-Service', async () => {
  await assert.rejects(() => generateProductCaption(product, 'instagram'), (err) => err instanceof AppError);

  const result = await generateProductCaption(product, 'whatsapp');
  assert.equal(result.source, 'template');
  assert.ok(result.warning);
  assert.match(result.caption, /Rp76\.500/);
});
