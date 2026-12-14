import { AppError, parseStrictInteger } from '../utils/validators.js';

export const MAX_IMPORT_ROWS = 2000;

const SKU_HEADERS = new Set(['sku', 'kode', 'kodesku', 'kodeproduk', 'skuproduk']);
const STOCK_HEADERS = new Set(['stok', 'stock', 'stokbaru', 'jumlahstok', 'stoknyata']);

function normalizeHeader(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Mem-parsing teks CSV (pemisah koma atau titik koma, mendukung tanda kutip ganda).
 */
export function parseCsvText(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function cellToPlain(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (value instanceof Date) return value.toISOString();
    if ('result' in value) return cellToPlain(value.result);
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if ('text' in value) return cellToPlain(value.text);
    return '';
  }
  return value;
}

/**
 * Membaca berkas .xlsx (sheet pertama) menjadi matriks baris.
 */
export async function parseXlsxBuffer(buffer) {
  const mod = await import('exceljs');
  const ExcelJS = mod.default || mod;
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new AppError('Berkas Excel tidak dapat dibaca. Pastikan formatnya .xlsx yang valid.', 400, [
      { field: 'file', message: 'Berkas Excel rusak atau bukan format .xlsx' },
    ]);
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const matrix = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = [];
    for (let c = 1; c <= row.cellCount; c += 1) {
      values.push(cellToPlain(row.getCell(c).value));
    }
    matrix.push(values);
  });
  return matrix;
}

/**
 * Menentukan format berkas unggahan lalu mengembalikan matriks baris.
 */
export async function parseStockFile(file) {
  const name = String(file?.originalname || '').toLowerCase();
  if (name.endsWith('.csv')) {
    return parseCsvText(file.buffer.toString('utf8'));
  }
  if (name.endsWith('.xlsx')) {
    return parseXlsxBuffer(file.buffer);
  }
  throw new AppError('Format berkas harus .xlsx atau .csv', 400, [
    { field: 'file', message: 'Gunakan berkas Excel (.xlsx) atau CSV (.csv)' },
  ]);
}

/**
 * Mengubah matriks baris menjadi daftar {sku, stock} valid + daftar baris bermasalah.
 * Kolom wajib: SKU dan Stok (nama kolom fleksibel, urutan bebas).
 */
export function normalizeStockRows(matrix) {
  const rows = Array.isArray(matrix) ? matrix.filter((r) => Array.isArray(r)) : [];
  if (rows.length === 0) {
    throw new AppError('Berkas kosong. Isi minimal satu baris data stok.', 400, [
      { field: 'file', message: 'Berkas tidak berisi data' },
    ]);
  }

  const header = rows[0].map(normalizeHeader);
  const skuIndex = header.findIndex((h) => SKU_HEADERS.has(h));
  const stockIndex = header.findIndex((h) => STOCK_HEADERS.has(h));

  if (skuIndex === -1 || stockIndex === -1) {
    throw new AppError('Kolom wajib tidak ditemukan. Baris pertama harus memuat kolom "sku" dan "stok".', 400, [
      { field: 'file', message: 'Gunakan header kolom: sku dan stok' },
    ]);
  }

  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new AppError(`Maksimal ${MAX_IMPORT_ROWS} baris per unggahan`, 400, [
      { field: 'file', message: `Berkas berisi ${dataRows.length} baris, melebihi batas ${MAX_IMPORT_ROWS}` },
    ]);
  }

  const bySku = new Map();
  const errors = [];

  dataRows.forEach((cells, index) => {
    const rowNumber = index + 2;
    const rawSku = String(cellToPlain(cells[skuIndex]) ?? '').trim();
    const rawStock = cellToPlain(cells[stockIndex]);
    const stockIsEmpty = rawStock === '' || rawStock === null || rawStock === undefined;

    if (!rawSku && stockIsEmpty) return; // baris kosong

    if (!rawSku) {
      errors.push({ row: rowNumber, sku: '', message: 'SKU kosong' });
      return;
    }

    const stockText = typeof rawStock === 'string' ? rawStock.trim().replace(/\.0+$/, '') : rawStock;
    const stock = parseStrictInteger(stockText);
    if (stock === null || stock < 0) {
      errors.push({ row: rowNumber, sku: rawSku, message: 'Stok harus bilangan bulat 0 atau lebih' });
      return;
    }

    if (bySku.has(rawSku.toLowerCase())) {
      errors.push({
        row: bySku.get(rawSku.toLowerCase()).row,
        sku: rawSku,
        message: `SKU muncul lagi di baris ${rowNumber}; nilai terakhir yang dipakai`,
      });
    }
    bySku.set(rawSku.toLowerCase(), { row: rowNumber, sku: rawSku, stock });
  });

  return { rows: Array.from(bySku.values()), errors };
}

function csvEscape(value) {
  const text = String(value ?? '');
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Membangun CSV template (pemisah titik koma agar langsung rapi di Excel lokal Indonesia).
 */
export function buildStockTemplateCsv(products) {
  const lines = ['sku;nama_produk;stok'];
  for (const p of products) {
    lines.push([csvEscape(p.sku), csvEscape(p.name), csvEscape(p.stock)].join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
