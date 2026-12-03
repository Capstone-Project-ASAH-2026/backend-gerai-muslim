import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  ANALYTICS_CSV_HEADERS,
  buildOrdersCsv,
  buildOrdersExcelBuffer,
} from '../src/services/orderExport.service.js';

const SAMPLE_ROWS = [
  {
    order_id: 'GM-20261202-11A8C5',
    channel: 'website',
    order_date: '2026-12-02',
    customer_name: 'Alvin Laia',
    tracking_number: 'JNE-11223344',
    product_name: 'Seri 5 Jagoan Tereliye Tere Liye',
    category: 'Komik, Novel & Bacaan Anak',
    quantity: 1,
    gross_amount: 105000,
    order_status: 'Diproses',
  },
  {
    order_id: 'GM-20261202-CE06A3',
    channel: 'website',
    order_date: '2026-12-02',
    customer_name: 'Alvin Laia',
    tracking_number: 'JNE-05060811',
    product_name: 'Seri 5 Jagoan Tereliye Tere Liye',
    category: 'Komik, Novel & Bacaan Anak',
    quantity: 1,
    gross_amount: 105000,
    order_status: 'Selesai',
  },
];

test('buildOrdersExcelBuffer menghasilkan 2 worksheet rapi dengan formula total dan tipe numerik', async () => {
  const buffer = await buildOrdersExcelBuffer(SAMPLE_ROWS);
  assert.ok(Buffer.isBuffer(buffer));
  assert.ok(buffer.length > 0);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  assert.equal(workbook.worksheets.length, 2);
  const reportSheet = workbook.getWorksheet('Laporan Penjualan');
  const analyticsSheet = workbook.getWorksheet('Data Analitik (8 Kolom)');

  assert.ok(reportSheet);
  assert.ok(analyticsSheet);

  assert.equal(reportSheet.getCell('A1').value, 'LAPORAN TRANSAKSI WEBSITE — GERAI MUSLIM');
  assert.equal(reportSheet.getCell('A5').value, 2); // 2 pesanan unik
  assert.equal(reportSheet.getCell('C5').value, 2); // 2 item terbayar
  assert.equal(reportSheet.getCell('F5').value, 210000); // Total omzet terbayar

  const expectedHeaders = [
    'No',
    'Kode Pesanan',
    'Tanggal',
    'Pelanggan',
    'Produk',
    'Kategori',
    'Qty',
    'Nominal (Rp)',
    'Status',
    'Nomor Resi',
  ];
  expectedHeaders.forEach((title, idx) => {
    assert.equal(reportSheet.getRow(7).getCell(idx + 1).value, title);
  });

  // Verifikasi baris data pertama dan tipe numerik
  assert.equal(reportSheet.getCell('B8').value, 'GM-20261202-11A8C5');
  assert.equal(reportSheet.getCell('F8').value, 'Komik, Novel & Bacaan Anak');
  assert.equal(reportSheet.getCell('G8').value, 1);
  assert.equal(reportSheet.getCell('H8').value, 105000);
  assert.equal(reportSheet.getCell('J8').value, 'JNE-11223344');

  // Verifikasi baris TOTAL pada baris 10
  assert.equal(reportSheet.getCell('A10').value, 'TOTAL KESELURUHAN');
  assert.deepEqual(reportSheet.getCell('G10').value, { formula: 'SUM(G8:G9)', result: 2 });
  assert.deepEqual(reportSheet.getCell('H10').value, { formula: 'SUM(H8:H9)', result: 210000 });

  // Verifikasi Sheet 2 (8 kolom standar Data Science)
  ANALYTICS_CSV_HEADERS.forEach((header, idx) => {
    assert.equal(analyticsSheet.getRow(1).getCell(idx + 1).value, header);
  });
  assert.equal(analyticsSheet.getCell('A2').value, 'GM-20261202-11A8C5');
  assert.equal(analyticsSheet.getCell('F2').value, 1);
  assert.equal(analyticsSheet.getCell('G2').value, 105000);
});

test('buildOrdersExcelBuffer tetap valid saat data kosong', async () => {
  const buffer = await buildOrdersExcelBuffer([]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const reportSheet = workbook.getWorksheet('Laporan Penjualan');
  assert.ok(reportSheet);
  assert.equal(reportSheet.getCell('A5').value, 0);
  assert.equal(reportSheet.getCell('A8').value, 'Belum ada data transaksi pesanan pada website.');
});

test('buildOrdersCsv diawali UTF-8 BOM, memakai CRLF, dan mengamankan koma dalam kategori', () => {
  const csv = buildOrdersCsv(SAMPLE_ROWS);
  assert.ok(csv.startsWith('\uFEFF'));

  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(
    lines[0],
    'order_id,channel,order_date,product_name,category,quantity,gross_amount,order_status'
  );
  assert.equal(
    lines[1],
    'GM-20261202-11A8C5,website,2026-12-02,Seri 5 Jagoan Tereliye Tere Liye,"Komik, Novel & Bacaan Anak",1,105000,Diproses'
  );
});
