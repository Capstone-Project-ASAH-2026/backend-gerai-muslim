import { AppError } from '../utils/validators.js';

/**
 * Menormalkan kode voucher yang diketik pembeli (spasi dibuang, huruf kapital).
 */
export function normalizeVoucherCode(raw) {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

function formatRupiahPlain(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

/**
 * Menghitung potongan voucher dari subtotal (murni, tanpa akses database).
 * Potongan tidak pernah membuat total bayar menjadi 0 (gateway menolak transaksi Rp 0).
 */
export function calculateVoucherDiscount(voucher, subtotal) {
  const base = Math.max(0, Math.floor(Number(subtotal) || 0));
  const raw =
    voucher.discount_type === 'percent'
      ? Math.floor((base * Number(voucher.discount_value)) / 100)
      : Number(voucher.discount_value);
  return Math.max(0, Math.min(raw, base - 1));
}

/**
 * Memeriksa kelayakan voucher: aktif, masa berlaku, kuota, dan minimal belanja.
 * Dipakai ulang oleh pratinjau checkout dan oleh pembuatan pesanan (validasi final di backend).
 */
export function evaluateVoucher(voucher, subtotal, now = new Date()) {
  if (!voucher) {
    return { valid: false, discount: 0, message: 'Kode voucher tidak ditemukan' };
  }
  if (!voucher.is_active) {
    return { valid: false, discount: 0, message: 'Kode voucher sedang tidak aktif' };
  }

  const startsAt = voucher.starts_at ? new Date(voucher.starts_at) : null;
  const endsAt = voucher.ends_at ? new Date(voucher.ends_at) : null;

  if (startsAt && now < startsAt) {
    return { valid: false, discount: 0, message: 'Voucher ini belum berlaku' };
  }
  if (endsAt && now > endsAt) {
    return { valid: false, discount: 0, message: 'Masa berlaku voucher sudah berakhir' };
  }
  if (voucher.quota !== null && voucher.quota !== undefined && Number(voucher.used_count) >= Number(voucher.quota)) {
    return { valid: false, discount: 0, message: 'Kuota voucher sudah habis' };
  }
  if (Number(subtotal) < Number(voucher.min_purchase || 0)) {
    return {
      valid: false,
      discount: 0,
      message: `Minimal belanja ${formatRupiahPlain(voucher.min_purchase)} untuk memakai voucher ini`,
    };
  }

  const discount = calculateVoucherDiscount(voucher, subtotal);
  if (discount <= 0) {
    return { valid: false, discount: 0, message: 'Voucher tidak memberikan potongan untuk belanja ini' };
  }

  return { valid: true, discount, message: 'Voucher berhasil diterapkan' };
}

/**
 * Menjamin pemanggil mendapat AppError terstruktur bila voucher tidak layak dipakai.
 */
export function assertVoucherUsable(voucher, subtotal, now = new Date()) {
  const evaluation = evaluateVoucher(voucher, subtotal, now);
  if (!evaluation.valid) {
    throw new AppError('Voucher tidak dapat digunakan', 400, [
      { field: 'voucher_code', message: evaluation.message },
    ]);
  }
  return evaluation;
}
