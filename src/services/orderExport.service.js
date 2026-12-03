import ExcelJS from 'exceljs';

export const ANALYTICS_CSV_HEADERS = [
  'order_id',
  'channel',
  'order_date',
  'product_name',
  'category',
  'quantity',
  'gross_amount',
  'order_status',
];

const PAID_STATUS_SET = new Set(['Dibayar', 'Diproses', 'Dikirim', 'Selesai']);

const THIN_BORDER_COLOR = { argb: 'FFE7E5E4' };
const CARD_BORDER_COLOR = { argb: 'FFD6D3D1' };
const FOREST_HEADER_COLOR = { argb: 'FF1B4332' };
const TEAL_HEADER_COLOR = { argb: 'FF0F766E' };

const STATUS_CELL_THEME = {
  Selesai: { fill: 'FFDCFCE7', font: 'FF166534' },
  Dibayar: { fill: 'FFECFDF5', font: 'FF065F46' },
  Diproses: { fill: 'FFE0F2FE', font: 'FF075985' },
  Dikirim: { fill: 'FFE0E7FF', font: 'FF3730A3' },
  'Menunggu pembayaran': { fill: 'FFFEF3C7', font: 'FF92400E' },
  Gagal: { fill: 'FFFFE4E6', font: 'FF9F1239' },
  Kedaluwarsa: { fill: 'FFFFE4E6', font: 'FF9F1239' },
  Dibatalkan: { fill: 'FFFFE4E6', font: 'FF9F1239' },
};

const ALL_THIN_BORDER = {
  top: { style: 'thin', color: THIN_BORDER_COLOR },
  left: { style: 'thin', color: THIN_BORDER_COLOR },
  bottom: { style: 'thin', color: THIN_BORDER_COLOR },
  right: { style: 'thin', color: THIN_BORDER_COLOR },
};

/**
 * Mengamankan nilai field untuk CSV standar RFC 4180.
 */
export function escapeCsvField(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Memetakan baris query menjadi objek tepat 8 kolom skema analitik Data Science.
 */
export function mapAnalyticsRow(row) {
  return {
    order_id: row.order_id ?? '',
    channel: row.channel || 'website',
    order_date: row.order_date ?? '',
    product_name: row.product_name ?? '',
    category: row.category || 'Lainnya',
    quantity: Number(row.quantity || 0),
    gross_amount: Number(row.gross_amount || 0),
    order_status: row.order_status ?? '',
  };
}

/**
 * Membangun string CSV 8 kolom dengan UTF-8 BOM dan CRLF agar rapi saat dibuka di Windows/Excel maupun pandas.
 */
export function buildOrdersCsv(rows = []) {
  const lines = [
    ANALYTICS_CSV_HEADERS.join(','),
    ...rows.map((row) => {
      const mapped = mapAnalyticsRow(row);
      return ANALYTICS_CSV_HEADERS.map((header) => escapeCsvField(mapped[header])).join(',');
    }),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

function formatWibDateTimeLabel(date = new Date()) {
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${formatted} WIB`;
}

function computeSummaryStats(rows) {
  const uniqueOrders = new Set();
  let paidItems = 0;
  let paidRevenue = 0;
  let totalGross = 0;
  let totalQty = 0;

  for (const row of rows) {
    if (row.order_id) {
      uniqueOrders.add(row.order_id);
    }
    const qty = Number(row.quantity || 0);
    const amount = Number(row.gross_amount || 0);
    totalQty += qty;
    totalGross += amount;

    if (PAID_STATUS_SET.has(row.order_status)) {
      paidItems += qty;
      paidRevenue += amount;
    }
  }

  return {
    uniqueOrderCount: uniqueOrders.size,
    paidItems,
    paidRevenue,
    totalGross,
    totalQty,
  };
}

function applyBoxBorder(worksheet, startCol, endCol, startRow, endRow) {
  for (let r = startRow; r <= endRow; r += 1) {
    for (let c = startCol; c <= endCol; c += 1) {
      const cell = worksheet.getCell(r, c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2EDE4' } };
      cell.border = {
        top: r === startRow ? { style: 'thin', color: CARD_BORDER_COLOR } : undefined,
        bottom: r === endRow ? { style: 'thin', color: CARD_BORDER_COLOR } : undefined,
        left: c === startCol ? { style: 'thin', color: CARD_BORDER_COLOR } : undefined,
        right: c === endCol ? { style: 'thin', color: CARD_BORDER_COLOR } : undefined,
      };
    }
  }
}

function populateSalesReportSheet(workbook, rows) {
  const sheet = workbook.addWorksheet('Laporan Penjualan', {
    properties: { tabColor: { argb: 'FF1B4332' } },
    views: [{ state: 'frozen', ySplit: 7 }],
  });

  const stats = computeSummaryStats(rows);

  // Baris 1: Judul Utama
  sheet.mergeCells('A1:J1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'LAPORAN TRANSAKSI WEBSITE — GERAI MUSLIM';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: FOREST_HEADER_COLOR };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 28;

  // Baris 2: Subjudul Waktu Ekspor
  sheet.mergeCells('A2:J2');
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.value = `Diekspor pada: ${formatWibDateTimeLabel()} · Total ${rows.length} item dari ${stats.uniqueOrderCount} pesanan`;
  subtitleCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF57534E' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 18;

  sheet.getRow(3).height = 8;

  // Baris 4-5: Kartu Ringkasan KPI
  const kpiCards = [
    { labelRange: 'A4:B4', valueRange: 'A5:B5', startCol: 1, endCol: 2, label: 'Total Pesanan Unik', value: stats.uniqueOrderCount, numFmt: '#,##0', color: 'FF1C1917' },
    { labelRange: 'C4:E4', valueRange: 'C5:E5', startCol: 3, endCol: 5, label: 'Total Item Terjual (Terbayar)', value: stats.paidItems, numFmt: '#,##0', color: 'FF1C1917' },
    { labelRange: 'F4:H4', valueRange: 'F5:H5', startCol: 6, endCol: 8, label: 'Total Omzet Terbayar', value: stats.paidRevenue, numFmt: '"Rp" #,##0', color: 'FF1B4332' },
    { labelRange: 'I4:J4', valueRange: 'I5:J5', startCol: 9, endCol: 10, label: 'Total Semua Transaksi', value: stats.totalGross, numFmt: '"Rp" #,##0', color: 'FF1C1917' },
  ];

  sheet.getRow(4).height = 18;
  sheet.getRow(5).height = 24;

  for (const card of kpiCards) {
    sheet.mergeCells(card.labelRange);
    sheet.mergeCells(card.valueRange);
    applyBoxBorder(sheet, card.startCol, card.endCol, 4, 5);

    const labelCell = sheet.getCell(card.startCol === 1 ? 'A4' : card.labelRange.split(':')[0]);
    labelCell.value = card.label;
    labelCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF57534E' } };
    labelCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const valueCell = sheet.getCell(card.valueRange.split(':')[0]);
    valueCell.value = card.value;
    valueCell.numFmt = card.numFmt;
    valueCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: card.color } };
    valueCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  }

  sheet.getRow(6).height = 10;

  // Baris 7: Header Tabel 10 Kolom
  const headers = [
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
  const headerAlignments = ['center', 'left', 'center', 'left', 'left', 'left', 'center', 'right', 'center', 'left'];

  const headerRow = sheet.getRow(7);
  headerRow.height = 26;
  headers.forEach((text, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = text;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: FOREST_HEADER_COLOR };
    cell.alignment = { vertical: 'middle', horizontal: headerAlignments[index] };
    cell.border = ALL_THIN_BORDER;
  });

  // Track panjang teks maksimum untuk lebar kolom dinamis
  const maxLengths = headers.map((h) => h.length);

  if (rows.length === 0) {
    sheet.mergeCells('A8:J8');
    const emptyCell = sheet.getCell('A8');
    emptyCell.value = 'Belum ada data transaksi pesanan pada website.';
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF78716C' } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(8).height = 28;
    for (let c = 1; c <= 10; c += 1) {
      sheet.getCell(8, c).border = ALL_THIN_BORDER;
    }
  } else {
    rows.forEach((rawRow, idx) => {
      const rowNum = 8 + idx;
      const qty = Number(rawRow.quantity || 0);
      const amount = Number(rawRow.gross_amount || 0);
      const tracking = rawRow.tracking_number || '-';
      const statusText = rawRow.order_status || '-';
      const values = [
        idx + 1,
        rawRow.order_id || '-',
        rawRow.order_date || '-',
        rawRow.customer_name || '-',
        rawRow.product_name || '-',
        rawRow.category || 'Lainnya',
        qty,
        amount,
        statusText,
        tracking,
      ];

      const row = sheet.getRow(rowNum);
      row.height = 22;
      const rowFillColor = idx % 2 === 1 ? 'FFFAF8F4' : 'FFFFFFFF';

      values.forEach((val, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.value = val;
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1C1917' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFillColor } };
        cell.border = ALL_THIN_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: headerAlignments[colIdx],
          wrapText: colIdx === 4 || colIdx === 5,
        };

        if (colIdx === 6) {
          cell.numFmt = '#,##0';
        } else if (colIdx === 7) {
          cell.numFmt = '"Rp" #,##0';
        } else if (colIdx === 8) {
          const theme = STATUS_CELL_THEME[statusText];
          if (theme) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.fill } };
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: theme.font } };
          } else {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1C1917' } };
          }
        }

        const displayLen = colIdx === 7 ? `Rp ${amount.toLocaleString('id-ID')}`.length : String(val ?? '').length;
        if (displayLen > maxLengths[colIdx]) {
          maxLengths[colIdx] = displayLen;
        }
      });
    });

    // Baris TOTAL KESELURUHAN
    const endDataRow = 7 + rows.length;
    const totalRowNum = endDataRow + 1;
    const totalRow = sheet.getRow(totalRowNum);
    totalRow.height = 24;

    sheet.mergeCells(`A${totalRowNum}:F${totalRowNum}`);
    const totalLabelCell = sheet.getCell(`A${totalRowNum}`);
    totalLabelCell.value = 'TOTAL KESELURUHAN';
    totalLabelCell.font = { name: 'Calibri', size: 10, bold: true, color: FOREST_HEADER_COLOR };
    totalLabelCell.alignment = { vertical: 'middle', horizontal: 'right' };

    const totalQtyCell = sheet.getCell(`G${totalRowNum}`);
    totalQtyCell.value = { formula: `SUM(G8:G${endDataRow})`, result: stats.totalQty };
    totalQtyCell.numFmt = '#,##0';
    totalQtyCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1C1917' } };
    totalQtyCell.alignment = { vertical: 'middle', horizontal: 'center' };

    const totalAmountCell = sheet.getCell(`H${totalRowNum}`);
    totalAmountCell.value = { formula: `SUM(H8:H${endDataRow})`, result: stats.totalGross };
    totalAmountCell.numFmt = '"Rp" #,##0';
    totalAmountCell.font = { name: 'Calibri', size: 10, bold: true, color: FOREST_HEADER_COLOR };
    totalAmountCell.alignment = { vertical: 'middle', horizontal: 'right' };

    for (let c = 1; c <= 10; c += 1) {
      const cell = totalRow.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      cell.border = {
        top: { style: 'medium', color: FOREST_HEADER_COLOR },
        bottom: { style: 'thin', color: CARD_BORDER_COLOR },
        left: { style: 'thin', color: THIN_BORDER_COLOR },
        right: { style: 'thin', color: THIN_BORDER_COLOR },
      };
    }
  }

  sheet.autoFilter = { from: 'A7', to: 'J7' };

  const widthBounds = [
    [6, 8],
    [20, 24],
    [13, 15],
    [18, 28],
    [28, 46],
    [22, 32],
    [8, 10],
    [16, 20],
    [18, 23],
    [18, 24],
  ];

  widthBounds.forEach(([minW, maxW], idx) => {
    const computed = Math.max(minW, Math.min(maxW, maxLengths[idx] + 4));
    sheet.getColumn(idx + 1).width = computed;
  });
}

function populateAnalyticsSheet(workbook, rows) {
  const sheet = workbook.addWorksheet('Data Analitik (8 Kolom)', {
    properties: { tabColor: { argb: 'FF0F766E' } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  ANALYTICS_CSV_HEADERS.forEach((header, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: TEAL_HEADER_COLOR };
    cell.alignment = {
      vertical: 'middle',
      horizontal: header === 'quantity' || header === 'gross_amount' ? 'right' : 'left',
    };
    cell.border = ALL_THIN_BORDER;
  });

  const maxLengths = ANALYTICS_CSV_HEADERS.map((h) => h.length);

  rows.forEach((rawRow, rowIdx) => {
    const mapped = mapAnalyticsRow(rawRow);
    const excelRow = sheet.getRow(2 + rowIdx);
    excelRow.height = 20;

    ANALYTICS_CSV_HEADERS.forEach((key, colIdx) => {
      const val = mapped[key];
      const cell = excelRow.getCell(colIdx + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1C1917' } };
      cell.border = ALL_THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: key === 'quantity' || key === 'gross_amount' ? 'right' : 'left',
      };
      if (key === 'quantity' || key === 'gross_amount') {
        cell.numFmt = '#,##0';
      }
      const len = String(val ?? '').length;
      if (len > maxLengths[colIdx]) {
        maxLengths[colIdx] = len;
      }
    });
  });

  sheet.autoFilter = { from: 'A1', to: 'H1' };
  maxLengths.forEach((len, idx) => {
    sheet.getColumn(idx + 1).width = Math.max(12, Math.min(42, len + 4));
  });
}

/**
 * Menghasilkan buffer file Excel (.xlsx) rapi dengan 2 worksheet:
 * 1) Laporan Penjualan (siap baca untuk admin/owner UMKM)
 * 2) Data Analitik (8 Kolom) (siap olah untuk tim Data Science)
 */
export async function buildOrdersExcelBuffer(rows = []) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Gerai Muslim Admin';
  workbook.created = new Date();

  populateSalesReportSheet(workbook, rows);
  populateAnalyticsSheet(workbook, rows);

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
