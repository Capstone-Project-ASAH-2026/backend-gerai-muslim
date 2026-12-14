import { randomBytes } from 'node:crypto';
import { getClient, query } from '../config/db.js';
import { env } from '../config/env.js';
import { createSnapTransaction, isMidtransConfigured } from '../services/midtrans.service.js';
import { assertVoucherUsable } from '../services/voucher.service.js';
import { AppError, phonesMatch, validateOrderPayload } from '../utils/validators.js';

function generateOrderCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `GM-${y}${m}${d}-${suffix}`;
}

/**
 * POST /api/orders
 * Memvalidasi keranjang & data pengiriman, mengecek stok, membuat pesanan,
 * lalu membangkitkan transaksi Midtrans Sandbox (atau mode simulasi lokal).
 */
export async function createOrder(req, res) {
  const payload = validateOrderPayload(req.body);

  const mergedMap = new Map();
  for (const item of payload.items) {
    mergedMap.set(item.product_id, (mergedMap.get(item.product_id) || 0) + item.quantity);
  }
  const productIds = Array.from(mergedMap.keys());

  const client = await getClient();
  let createdOrder = null;
  const preparedItems = [];

  try {
    await client.query('BEGIN');

    const productsRes = await client.query(
      `SELECT id, name, price, discount_price, stock, is_preorder, is_active
       FROM products
       WHERE id = ANY($1::int[])
       FOR UPDATE`,
      [productIds]
    );

    const productMap = new Map(productsRes.rows.map((p) => [p.id, p]));
    const stockErrors = [];
    let subtotalAmount = 0;

    for (const [productId, qty] of mergedMap.entries()) {
      const product = productMap.get(productId);
      if (!product || !product.is_active) {
        stockErrors.push({
          field: 'items',
          message: `Produk dengan ID ${productId} tidak tersedia`,
        });
        continue;
      }

      if (qty > product.stock) {
        stockErrors.push({
          field: 'items',
          message: `Jumlah "${product.name}" melebihi stok tersedia (sisa stok: ${product.stock})`,
        });
        continue;
      }

      const unitPrice = product.discount_price ?? product.price;
      const lineTotal = unitPrice * qty;
      subtotalAmount += lineTotal;

      preparedItems.push({
        product_id: product.id,
        product_name_snapshot: product.name,
        unit_price_snapshot: unitPrice,
        quantity: qty,
        line_total: lineTotal,
        is_preorder_snapshot: product.is_preorder,
      });
    }

    if (stockErrors.length > 0) {
      await client.query('ROLLBACK');
      throw new AppError('Sebagian produk pada keranjang tidak memenuhi ketentuan stok', 400, stockErrors);
    }

    // Voucher promo: divalidasi ulang di backend (aktif, masa berlaku, kuota, minimal belanja)
    let voucherCode = null;
    let discountAmount = 0;
    if (payload.voucher_code) {
      const voucherRes = await client.query('SELECT * FROM vouchers WHERE code = $1 FOR UPDATE', [payload.voucher_code]);
      const evaluation = assertVoucherUsable(voucherRes.rows[0], subtotalAmount);
      voucherCode = voucherRes.rows[0].code;
      discountAmount = evaluation.discount;
      await client.query('UPDATE vouchers SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1', [
        voucherRes.rows[0].id,
      ]);
    }

    const shippingAmount = 0;
    const totalAmount = subtotalAmount - discountAmount + shippingAmount;
    const orderCode = generateOrderCode();
    const customerUserId = req.user?.role === 'customer' ? req.user.id : null;

    const orderInsert = await client.query(
      `INSERT INTO orders (
         order_code, user_id, customer_name, customer_phone, customer_email,
         shipping_address, city, postal_code, subtotal_amount,
         shipping_amount, total_amount, status, payment_status, notes,
         voucher_code, discount_amount
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Menunggu pembayaran', 'pending', $12, $13, $14)
       RETURNING id, order_code, user_id, customer_name, customer_phone, customer_email,
                 shipping_address, city, postal_code, subtotal_amount, shipping_amount,
                 total_amount, status, payment_status, tracking_number, notes,
                 voucher_code, discount_amount, created_at`,
      [
        orderCode,
        customerUserId,
        payload.customer_name,
        payload.customer_phone,
        payload.customer_email,
        payload.shipping_address,
        payload.city,
        payload.postal_code,
        subtotalAmount,
        shippingAmount,
        totalAmount,
        payload.notes,
        voucherCode,
        discountAmount,
      ]
    );

    createdOrder = orderInsert.rows[0];

    for (const item of preparedItems) {
      await client.query(
        `INSERT INTO order_items (
           order_id, product_id, product_name_snapshot,
           unit_price_snapshot, quantity, line_total, is_preorder_snapshot
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          createdOrder.id,
          item.product_id,
          item.product_name_snapshot,
          item.unit_price_snapshot,
          item.quantity,
          item.line_total,
          item.is_preorder_snapshot,
        ]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Abaikan jika rollback sudah dijalankan
    }
    throw error;
  } finally {
    client.release();
  }

  // Bangkitkan token pembayaran Payment Gateway Sandbox di luar transaksi DB utama
  let paymentMeta = {
    mode: isMidtransConfigured() ? 'midtrans_sandbox' : 'local_sandbox',
    snap_token: null,
    snap_redirect_url: null,
    warning: null,
  };

  try {
    const snap = await createSnapTransaction({ order: createdOrder, items: preparedItems });
    paymentMeta = { ...snap, warning: null };
    await query(
      'UPDATE orders SET snap_token = $1, snap_redirect_url = $2, updated_at = NOW() WHERE id = $3',
      [snap.snap_token, snap.snap_redirect_url, createdOrder.id]
    );
  } catch (gatewayError) {
    paymentMeta.warning =
      gatewayError instanceof Error
        ? `Pesanan tersimpan, namun gagal menghubungi Midtrans Sandbox: ${gatewayError.message}`
        : 'Pesanan tersimpan, namun gagal menghubungi Midtrans Sandbox';
  }

  res.status(201).json({
    status: 'ok',
    message: 'Pesanan berhasil dibuat dengan status Menunggu pembayaran',
    data: {
      ...createdOrder,
      snap_token: paymentMeta.snap_token,
      snap_redirect_url: paymentMeta.snap_redirect_url,
      payment_mode: paymentMeta.mode,
      midtrans_client_key: env.midtransClientKey || null,
      payment_warning: paymentMeta.warning,
      items: preparedItems,
    },
  });
}

/**
 * GET /api/orders/:orderCode
 * Pelacakan status pesanan, status pembayaran, item, dan nomor resi berdasarkan kode pesanan.
 */
export async function getOrderByCode(req, res) {
  const orderCode = typeof req.params.orderCode === 'string' ? req.params.orderCode.trim() : '';
  if (!orderCode) {
    throw new AppError('Kode pesanan wajib diisi', 400);
  }

  const orderRes = await query(
    `SELECT
       id, order_code, customer_name, city, subtotal_amount, shipping_amount,
       voucher_code, discount_amount, total_amount, status, payment_status, snap_token, snap_redirect_url,
       tracking_number, notes, paid_at, shipped_at, completed_at, created_at
     FROM orders
     WHERE order_code = $1
     LIMIT 1`,
    [orderCode]
  );

  if (orderRes.rowCount === 0) {
    throw new AppError('Pesanan tidak ditemukan', 404);
  }

  const order = orderRes.rows[0];
  const itemsRes = await query(
    `SELECT
       id, product_id, product_name_snapshot, unit_price_snapshot,
       quantity, line_total, is_preorder_snapshot
     FROM order_items
     WHERE order_id = $1
     ORDER BY id ASC`,
    [order.id]
  );

  res.status(200).json({
    status: 'ok',
    data: {
      ...order,
      payment_mode: isMidtransConfigured() ? 'midtrans_sandbox' : 'local_sandbox',
      items: itemsRes.rows,
    },
  });
}

/**
 * POST /api/orders/:orderCode/cancel
 * Batal order mandiri selama status masih Menunggu pembayaran. Pemilik akun cukup login;
 * pembeli tamu memverifikasi dengan nomor HP pemesan. Kuota voucher yang terpakai dikembalikan.
 * Catatan: stok baru dikurangi saat pembayaran terkonfirmasi, jadi pesanan yang belum dibayar
 * tidak pernah menahan stok dan stok tetap utuh setelah pembatalan.
 */
export async function cancelOrder(req, res) {
  const orderCode = typeof req.params.orderCode === 'string' ? req.params.orderCode.trim() : '';
  if (!orderCode) {
    throw new AppError('Kode pesanan wajib diisi', 400);
  }

  const client = await getClient();
  let cancelled = null;

  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT id, order_code, user_id, customer_phone, status, payment_status, voucher_code
       FROM orders
       WHERE order_code = $1
       FOR UPDATE`,
      [orderCode]
    );

    if (orderRes.rowCount === 0) {
      throw new AppError('Pesanan tidak ditemukan', 404);
    }
    const order = orderRes.rows[0];

    const isOwner = req.user?.role === 'customer' && order.user_id !== null && order.user_id === req.user.id;
    if (!isOwner) {
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
      if (!phone) {
        throw new AppError('Masukkan nomor HP pemesan untuk membatalkan pesanan ini', 403, [
          { field: 'phone', message: 'Nomor HP pemesan wajib diisi' },
        ]);
      }
      if (!phonesMatch(phone, order.customer_phone)) {
        throw new AppError('Nomor HP tidak cocok dengan data pesanan', 403, [
          { field: 'phone', message: 'Nomor HP tidak cocok dengan pesanan ini' },
        ]);
      }
    }

    if (order.status !== 'Menunggu pembayaran' || order.payment_status !== 'pending') {
      throw new AppError(
        `Pesanan tidak dapat dibatalkan karena berstatus "${order.status}". Hubungi admin bila memerlukan bantuan.`,
        409
      );
    }

    const updateRes = await client.query(
      `UPDATE orders
       SET status = 'Dibatalkan', payment_status = 'cancelled', cancelled_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING id, order_code, status, payment_status, cancelled_at`,
      [order.id]
    );
    cancelled = updateRes.rows[0];

    if (order.voucher_code) {
      await client.query(
        'UPDATE vouchers SET used_count = GREATEST(used_count - 1, 0), updated_at = NOW() WHERE code = $1',
        [order.voucher_code]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Abaikan jika rollback sudah dijalankan
    }
    throw error;
  } finally {
    client.release();
  }

  res.status(200).json({ status: 'ok', message: 'Pesanan berhasil dibatalkan', data: cancelled });
}
