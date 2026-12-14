import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Menentukan apakah kredensial Midtrans Sandbox resmi telah diisi di .env.
 */
export function isMidtransConfigured() {
  return Boolean(env.midtransServerKey) && !env.midtransServerKey.includes('GANTI_');
}

/**
 * Mengembalikan secret key aktif untuk perhitungan/verifikasi signature SHA-512.
 */
export function getPaymentSigningSecret() {
  return isMidtransConfigured() ? env.midtransServerKey : env.paymentSimulationSecret;
}

/**
 * Menghitung signature_key sesuai spesifikasi resmi Midtrans:
 * SHA-512(order_id + status_code + gross_amount + server_key)
 */
export function computeMidtransSignature({ orderId, statusCode, grossAmount, serverKey }) {
  const secret = serverKey ?? getPaymentSigningSecret();
  const raw = `${orderId}${statusCode}${grossAmount}${secret}`;
  return crypto.createHash('sha512').update(raw).digest('hex');
}

/**
 * Memverifikasi signature_key menggunakan perbandingan constant-time (anti timing-attack).
 */
export function verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey, serverKey }) {
  if (!orderId || !statusCode || !grossAmount || !signatureKey) {
    return false;
  }

  const expected = computeMidtransSignature({ orderId, statusCode, grossAmount, serverKey });
  const provided = String(signatureKey).trim().toLowerCase();

  if (expected.length !== provided.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
}

/**
 * Memetakan transaction_status & fraud_status dari Midtrans ke status internal pesanan.
 */
export function mapGatewayStatus({ transactionStatus, fraudStatus }) {
  const tx = String(transactionStatus || '').toLowerCase();
  const fraud = String(fraudStatus || '').toLowerCase();

  if (tx === 'settlement') {
    return { orderStatus: 'Dibayar', paymentStatus: 'paid', shouldDeductStock: true };
  }

  if (tx === 'capture') {
    if (fraud === 'challenge') {
      return { orderStatus: 'Menunggu pembayaran', paymentStatus: 'challenge', shouldDeductStock: false };
    }
    return { orderStatus: 'Dibayar', paymentStatus: 'paid', shouldDeductStock: true };
  }

  if (tx === 'pending') {
    return { orderStatus: 'Menunggu pembayaran', paymentStatus: 'pending', shouldDeductStock: false };
  }

  if (tx === 'expire') {
    return { orderStatus: 'Kedaluwarsa', paymentStatus: 'expired', shouldDeductStock: false };
  }

  if (tx === 'cancel' || tx === 'deny' || tx === 'failure') {
    return { orderStatus: 'Gagal', paymentStatus: 'failed', shouldDeductStock: false };
  }

  return { orderStatus: 'Menunggu pembayaran', paymentStatus: tx || 'pending', shouldDeductStock: false };
}

/**
 * Membuat transaksi pembayaran pada Midtrans Snap Sandbox (atau fallback mode simulasi lokal).
 */
export async function createSnapTransaction({ order, items }) {
  if (!isMidtransConfigured()) {
    return {
      mode: 'local_sandbox',
      snap_token: `LOCAL-SANDBOX-${order.order_code}`,
      snap_redirect_url: null,
    };
  }

  const snapBaseUrl = env.midtransIsProduction
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

  const authHeader = `Basic ${Buffer.from(`${env.midtransServerKey}:`).toString('base64')}`;

  const body = {
    transaction_details: {
      order_id: order.order_code,
      gross_amount: Number(order.total_amount),
    },
    customer_details: {
      first_name: order.customer_name,
      email: order.customer_email || 'pelanggan@geraimuslim.id',
      phone: order.customer_phone,
      shipping_address: {
        first_name: order.customer_name,
        phone: order.customer_phone,
        address: order.shipping_address,
        city: order.city,
        postal_code: order.postal_code || '',
        country_code: 'IDN',
      },
    },
    item_details: [
      ...items.map((item) => ({
        id: String(item.product_id),
        price: Number(item.unit_price_snapshot),
        quantity: Number(item.quantity),
        name: String(item.product_name_snapshot).slice(0, 50),
      })),
      // Potongan voucher dikirim sebagai baris negatif agar total item_details = gross_amount
      ...(Number(order.discount_amount) > 0
        ? [
            {
              id: `VOUCHER-${order.voucher_code || 'PROMO'}`.slice(0, 50),
              price: -Number(order.discount_amount),
              quantity: 1,
              name: `Voucher ${order.voucher_code || 'Promo'}`.slice(0, 50),
            },
          ]
        : []),
    ],
  };

  const response = await fetch(snapBaseUrl, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.token) {
    throw new Error(data?.error_messages?.join('; ') || `Midtrans Snap gagal (HTTP ${response.status})`);
  }

  return {
    mode: 'midtrans_sandbox',
    snap_token: data.token,
    snap_redirect_url: data.redirect_url || null,
  };
}
