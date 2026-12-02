/**
 * Middleware untuk menangani endpoint yang tidak ditemukan (404).
 */
export function notFoundHandler(req, res) {
  res.status(404).json({
    status: 'error',
    message: `Endpoint tidak ditemukan: ${req.method} ${req.originalUrl}`,
  });
}

/**
 * Middleware error handler global Express.
 */
export function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    status: 'error',
    message: err.message || 'Terjadi kesalahan internal pada server',
  });
}
