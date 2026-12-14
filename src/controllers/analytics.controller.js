import { query } from '../config/db.js';
import { parseChartRange } from '../utils/validators.js';

const PAID_STATUSES = ['Dibayar', 'Diproses', 'Dikirim', 'Selesai'];

/**
 * GET /api/admin/dashboard/charts?days=7|30
 * Tren omzet harian (zona waktu WIB) dan Top 5 buku terlaris untuk grafik di Ringkasan Admin.
 */
export async function getDashboardCharts(req, res) {
  const days = parseChartRange(req.query.days);

  const [trendRes, topRes] = await Promise.all([
    query(
      `WITH days AS (
         SELECT generate_series(
           (NOW() AT TIME ZONE 'Asia/Jakarta')::date - ($1::int - 1),
           (NOW() AT TIME ZONE 'Asia/Jakarta')::date,
           INTERVAL '1 day'
         )::date AS d
       )
       SELECT
         TO_CHAR(days.d, 'YYYY-MM-DD') AS date,
         COALESCE(SUM(o.total_amount), 0)::bigint AS revenue,
         COUNT(o.id)::int AS orders
       FROM days
       LEFT JOIN orders o
         ON (COALESCE(o.paid_at, o.created_at) AT TIME ZONE 'Asia/Jakarta')::date = days.d
        AND o.status = ANY($2::text[])
       GROUP BY days.d
       ORDER BY days.d ASC`,
      [days, PAID_STATUSES]
    ),
    query(
      `SELECT
         oi.product_name_snapshot AS name,
         SUM(oi.quantity)::int AS quantity,
         SUM(oi.line_total)::bigint AS revenue
       FROM order_items oi
       INNER JOIN orders o ON o.id = oi.order_id
       WHERE o.status = ANY($2::text[])
         AND (COALESCE(o.paid_at, o.created_at) AT TIME ZONE 'Asia/Jakarta')::date
             >= (NOW() AT TIME ZONE 'Asia/Jakarta')::date - ($1::int - 1)
       GROUP BY oi.product_name_snapshot
       ORDER BY SUM(oi.quantity) DESC, SUM(oi.line_total) DESC
       LIMIT 5`,
      [days, PAID_STATUSES]
    ),
  ]);

  res.status(200).json({
    status: 'ok',
    data: {
      days,
      revenue_trend: trendRes.rows.map((row) => ({
        date: row.date,
        revenue: Number(row.revenue),
        orders: row.orders,
      })),
      top_products: topRes.rows.map((row) => ({
        name: row.name,
        quantity: row.quantity,
        revenue: Number(row.revenue),
      })),
    },
  });
}
