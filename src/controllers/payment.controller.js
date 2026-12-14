import { getClient, isDatabaseConfigured, query } from '../config/db.js';
import { env } from '../config/env.js';
import {
  computeMidtransSignature,
  isMidtransConfigured,
  mapGatewayStatus,
  verifyMidtransSignature,
} from '../services/midtrans.service.js';
import { AppError } from '../utils/validators.js';

/**
 * GET /api/payments/config
 * Mengembalikan mode payment gateway aktif (midtrans_sandbox / local_sandbox) dan client key publik.
 */
export function getPaymentConfig(_req, res) {
  res.status(200).json({
    status: 'ok',
    data: {
      mode: isMidtransConfigured() ? 'midtrans_sandbox' : 'local_sandbox',
      client_key: env.midtransClientKey || null,
      is_production: env.midtransIsProduction,
    },
  });
}

/**
 * Inti pemrosesan notifikasi webhook Midtrans / simulasi sandbox dengan verifikasi SHA-512.
 */
export async function processPaymentNotification(payload = {}) {
  const orderId = typeof payload.order_id === 'string' ? payload.order_id.trim() : '';
  const statusCode = payload.status_code !== undefined ? String(payload.status_code).trim() : '';
  const grossAmount = payload.gross_amount !== undefined ? String(payload.gross_amount).trim() : '';
  const signatureKey = typeof payload.signature_key === 'string' ? payload.signature_key.trim() : '';
  const transactionStatus = typeof payload.transaction_status === 'string' ? payload.transaction_status.trim() : '';
  const fraudStatus = typeof payload.fraud_status === 'string' ? payload.fraud_status.trim() : '';
  const transactionId = typeof payload.transaction_id === 'string' ? payload.transaction_id.trim() : null;
  const paymentType = typeof payload.payment_type === 'string' ? payload.payment_type.trim() : null;

  if (!orderId || !statusCode || !grossAmount || !transactionStatus) {
    throw new AppError(
      'Payload notifikasi pembayaran tidak lengkap (order_id, status_code, gross_amount, transaction_status wajib ada)',
      400
    );
  }

  const signatureValid = verifyMidtransSignature({
    orderId,
    statusCode,
    grossAmount,
    signatureKey,
  });

  if (!signatureValid) {
    if (isDatabaseConfigured()) {
      try {
        const ordRes = await query('SELECT id FROM orders WHERE order_code = $1 LIMIT 1', [orderId]);
        await query(
          `INSERT INTO payment_logs (
             order_id, order_code, transaction_id, transaction_status,
             payment_type, gross_amount, signature_valid, raw_payload
           )
           VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7::jsonb)`,
          [
            ordRes.rows[0]?.id ?? null,
            orderId,
            transactionId,
            transactionStatus,
            paymentType,
            Math.round(Number(grossAmount)) || null,
            JSON.stringify(payload),
          ]
        );
      } catch {
        // Tetap tolak 403 meskipun pencatatan log gagal
      }
    }

    throw new AppError('Signature notifikasi pembayaran tidak valid. Status pesanan tidak diubah.', 403);
  }

  const mapped = mapGatewayStatus({ transactionStatus, fraudStatus });
  const client = await getClient();

  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT id, order_code, total_amount, status, payment_status, paid_at
       FROM orders
       WHERE order_code = $1
       FOR UPDATE`,
      [orderId]
    );

    if (orderRes.rowCount === 0) {
      await client.query('ROLLBACK');
      throw new AppError(`Pesanan dengan kode "${orderId}" tidak ditemukan`, 404);
    }

    const order = orderRes.rows[0];

    await client.query(
      `INSERT INTO payment_logs (
         order_id, order_code, transaction_id, transaction_status,
         payment_type, gross_amount, signature_valid, raw_payload
       )
       VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7::jsonb)`,
      [
        order.id,
        order.order_code,
        transactionId,
        transactionStatus,
        paymentType,
        Math.round(Number(grossAmount)) || order.total_amount,
        JSON.stringify(payload),
      ]
    );

    // Idempotensi: jangan turunkan status atau kurangi stok dua kali bila sudah dibayar/diproses/dikirim/selesai
    const alreadyPaidOrAdvanced =
      order.payment_status === 'paid' ||
      order.status === 'Dibatalkan' || // batal mandiri: notifikasi terlambat tidak boleh menghidupkan pesanan lagi
      ['Dibayar', 'Diproses', 'Dikirim', 'Selesai'].includes(order.status);

    let updatedOrder = order;

    if (!alreadyPaidOrAdvanced) {
      if (mapped.shouldDeductStock) {
        const itemsRes = await client.query(
          `SELECT product_id, quantity
           FROM order_items
           WHERE order_id = $1 AND product_id IS NOT NULL`,
          [order.id]
        );

        for (const item of itemsRes.rows) {
          await client.query(
            `UPDATE products
             SET stock = GREATEST(stock - $1, 0), updated_at = NOW()
             WHERE id = $2`,
            [item.quantity, item.product_id]
          );
        }
      }

      const nextPaidAt = mapped.paymentStatus === 'paid' ? (order.paid_at || new Date()) : order.paid_at;
      const updateRes = await client.query(
        `UPDATE orders
         SET status = $1,
             payment_status = $2,
             payment_gateway_ref = COALESCE($3, payment_gateway_ref),
             paid_at = $4,
             updated_at = NOW()
         WHERE id = $5
         RETURNING id, order_code, status, payment_status, payment_gateway_ref, paid_at`,
        [mapped.orderStatus, mapped.paymentStatus, transactionId, nextPaidAt, order.id]
      );
      updatedOrder = updateRes.rows[0];
    }

    await client.query('COMMIT');
    return {
      order: updatedOrder,
      idempotent_skip: alreadyPaidOrAdvanced,
    };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Abaikan jika sudah rollback
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * POST /api/payments/webhook
 * Endpoint penerima notifikasi resmi Midtrans Sandbox (verifikasi SHA-512).
 */
export async function handlePaymentWebhook(req, res) {
  const result = await processPaymentNotification(req.body);
  res.status(200).json({
    status: 'ok',
    message: 'Notifikasi pembayaran berhasil diproses',
    data: result,
  });
}

/**
 * POST /api/payments/sandbox/simulate
 * Endpoint simulasi pembayaran sandbox (non-produksi) yang membangkitkan payload
 * bertanda tangan SHA-512 dan memprosesnya melalui alur webhook yang sama persis.
 */
export async function simulateSandboxPayment(req, res) {
  if (env.nodeEnv === 'production' || env.midtransIsProduction) {
    throw new AppError('Simulasi pembayaran hanya tersedia pada mode sandbox non-produksi', 403);
  }

  const orderCode = typeof req.body?.order_code === 'string' ? req.body.order_code.trim() : '';
  const outcome = typeof req.body?.outcome === 'string' ? req.body.outcome.trim().toLowerCase() : 'paid';
  const paymentType = typeof req.body?.payment_type === 'string' ? req.body.payment_type.trim() : 'qris_sandbox';

  if (!orderCode) {
    throw new AppError('Kode pesanan (order_code) wajib diisi', 400);
  }

  const outcomeMap = {
    paid: { status_code: '200', transaction_status: 'settlement', fraud_status: 'accept' },
    failed: { status_code: '202', transaction_status: 'deny', fraud_status: 'deny' },
    expired: { status_code: '407', transaction_status: 'expire', fraud_status: '' },
  };

  const spec = outcomeMap[outcome];
  if (!spec) {
    throw new AppError('Outcome simulasi harus salah satu dari: paid, failed, atau expired', 400);
  }

  const orderRes = await query(
    'SELECT order_code, total_amount FROM orders WHERE order_code = $1 LIMIT 1',
    [orderCode]
  );

  if (orderRes.rowCount === 0) {
    throw new AppError(`Pesanan "${orderCode}" tidak ditemukan`, 404);
  }

  const grossAmount = `${orderRes.rows[0].total_amount}.00`;
  const signatureKey = computeMidtransSignature({
    orderId: orderCode,
    statusCode: spec.status_code,
    grossAmount,
  });

  const simulatedPayload = {
    order_id: orderCode,
    status_code: spec.status_code,
    gross_amount: grossAmount,
    signature_key: signatureKey,
    transaction_status: spec.transaction_status,
    fraud_status: spec.fraud_status,
    transaction_id: `SIM-${Date.now()}`,
    payment_type: paymentType,
  };

  const result = await processPaymentNotification(simulatedPayload);

  res.status(200).json({
    status: 'ok',
    message: `Simulasi pembayaran (${outcome}) berhasil diproses melalui verifikasi webhook SHA-512`,
    data: result,
  });
}
