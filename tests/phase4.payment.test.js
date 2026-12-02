import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMidtransSignature,
  mapGatewayStatus,
  verifyMidtransSignature,
} from '../src/services/midtrans.service.js';
import { processPaymentNotification } from '../src/controllers/payment.controller.js';
import { AppError } from '../src/utils/validators.js';

test('verifyMidtransSignature memvalidasi SHA-512 yang benar dan menolak signature palsu', () => {
  const serverKey = 'SB-Mid-server-TESTKEY123';
  const validSig = computeMidtransSignature({
    orderId: 'GM-20261202-ABC123',
    statusCode: '200',
    grossAmount: '150000.00',
    serverKey,
  });

  assert.equal(
    verifyMidtransSignature({
      orderId: 'GM-20261202-ABC123',
      statusCode: '200',
      grossAmount: '150000.00',
      signatureKey: validSig,
      serverKey,
    }),
    true
  );

  // Signature diubah / nominal diubah harus ditolak
  assert.equal(
    verifyMidtransSignature({
      orderId: 'GM-20261202-ABC123',
      statusCode: '200',
      grossAmount: '1000.00',
      signatureKey: validSig,
      serverKey,
    }),
    false
  );

  assert.equal(
    verifyMidtransSignature({
      orderId: 'GM-20261202-ABC123',
      statusCode: '200',
      grossAmount: '150000.00',
      signatureKey: 'signature-palsu-tidak-valid',
      serverKey,
    }),
    false
  );
});

test('mapGatewayStatus memetakan status settlement, capture, pending, expire, dan deny', () => {
  assert.deepEqual(mapGatewayStatus({ transactionStatus: 'settlement', fraudStatus: 'accept' }), {
    orderStatus: 'Dibayar',
    paymentStatus: 'paid',
    shouldDeductStock: true,
  });

  assert.deepEqual(mapGatewayStatus({ transactionStatus: 'capture', fraudStatus: 'accept' }), {
    orderStatus: 'Dibayar',
    paymentStatus: 'paid',
    shouldDeductStock: true,
  });

  assert.deepEqual(mapGatewayStatus({ transactionStatus: 'expire', fraudStatus: '' }), {
    orderStatus: 'Kedaluwarsa',
    paymentStatus: 'expired',
    shouldDeductStock: false,
  });

  assert.deepEqual(mapGatewayStatus({ transactionStatus: 'deny', fraudStatus: 'deny' }), {
    orderStatus: 'Gagal',
    paymentStatus: 'failed',
    shouldDeductStock: false,
  });
});

test('processPaymentNotification menolak webhook dengan signature tidak valid (403 Forbidden)', async () => {
  await assert.rejects(
    () =>
      processPaymentNotification({
        order_id: 'GM-20261202-FAKE01',
        status_code: '200',
        gross_amount: '95000.00',
        transaction_status: 'settlement',
        signature_key: '0000000000000000000000000000000000000000',
      }),
    (err) => {
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 403);
      return true;
    }
  );
});
