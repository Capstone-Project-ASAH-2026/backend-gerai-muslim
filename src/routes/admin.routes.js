import { Router } from 'express';
import { getCurrentAdmin, loginAdmin } from '../controllers/auth.controller.js';
import {
  createAdminBanner,
  createAdminCategory,
  createAdminProduct,
  deleteAdminBanner,
  deleteAdminCategory,
  deleteAdminProduct,
  exportOrdersForAnalytics,
  getAdminOrderDetail,
  getDashboardSummary,
  listAdminBanners,
  listAdminCategories,
  listAdminOrders,
  listAdminProducts,
  updateAdminBanner,
  updateAdminCategory,
  updateAdminOrderStatus,
  updateAdminProduct,
} from '../controllers/admin.controller.js';
import {
  downloadStockTemplate,
  importStockFile,
  quickUpdateAdminProduct,
} from '../controllers/productInventory.controller.js';
import {
  createAdminVoucher,
  deleteAdminVoucher,
  listAdminVouchers,
  updateAdminVoucher,
} from '../controllers/voucher.controller.js';
import { listAdminPartners, updateAdminPartner } from '../controllers/partner.controller.js';
import { listRestockRequests, markRestockNotified } from '../controllers/restock.controller.js';
import { getDashboardCharts } from '../controllers/analytics.controller.js';
import { createProductCaption } from '../controllers/caption.controller.js';
import {
  deleteAdminReview,
  listAdminCustomers,
  listAdminReviews,
  setAdminReviewHidden,
} from '../controllers/adminCommunity.controller.js';
import {
  addProductImages,
  deleteProductImage,
  listProductImages,
} from '../controllers/productGallery.controller.js';
import { createStaff, listActivityLogs, listStaff, updateStaff } from '../controllers/staff.controller.js';
import { ensureAdminActive, requireAdmin, requireOwner } from '../middlewares/authMiddleware.js';
import {
  uploadBannerImage,
  uploadProductGallery,
  uploadProductImage,
  uploadSpreadsheet,
} from '../middlewares/uploadMiddleware.js';

const router = Router();

// Endpoint login admin publik
router.post('/auth/login', loginAdmin);

// Semua endpoint admin di bawah ini wajib autentikasi JWT admin
router.use(requireAdmin, ensureAdminActive);

router.get('/auth/me', getCurrentAdmin);

// Pesanan — dapat diakses Pemilik Toko maupun Staf Pengemasan (NF-AD-08)
router.get('/orders', listAdminOrders);
router.get('/orders/:id', getAdminOrderDetail);
router.patch('/orders/:id/status', updateAdminOrderStatus);

// Seluruh endpoint di bawah ini khusus Pemilik Toko (staf pengemasan hanya mengelola pesanan)
router.use(requireOwner);

router.get('/dashboard/summary', getDashboardSummary);
router.get('/dashboard/charts', getDashboardCharts);

// Produk
router.get('/products', listAdminProducts);
router.post('/products', uploadProductImage, createAdminProduct);
router.put('/products/:id', uploadProductImage, updateAdminProduct);
router.delete('/products/:id', deleteAdminProduct);

// Quick-Edit Stok Inline & Impor Massal Excel/CSV (NF-AD-02)
router.patch('/products/:id/quick', quickUpdateAdminProduct);
router.get('/products/bulk-stock/template', downloadStockTemplate);
router.post('/products/bulk-stock', uploadSpreadsheet, importStockFile);

// Galeri Multi-Foto & Asisten Caption Promosi (NF-FE-05, NF-AD-06)
router.get('/products/:id/images', listProductImages);
router.post('/products/:id/images', uploadProductGallery, addProductImages);
router.delete('/products/:id/images/:imageId', deleteProductImage);
router.post('/products/:id/caption', createProductCaption);

// Kategori
router.get('/categories', listAdminCategories);
router.post('/categories', createAdminCategory);
router.put('/categories/:id', updateAdminCategory);
router.delete('/categories/:id', deleteAdminCategory);

// Banner
router.get('/banners', listAdminBanners);
router.post('/banners', uploadBannerImage, createAdminBanner);
router.put('/banners/:id', uploadBannerImage, updateAdminBanner);
router.delete('/banners/:id', deleteAdminBanner);

// Voucher & Kupon Promo (NF-AD-03)
router.get('/vouchers', listAdminVouchers);
router.post('/vouchers', createAdminVoucher);
router.put('/vouchers/:id', updateAdminVoucher);
router.delete('/vouchers/:id', deleteAdminVoucher);

// Pendaftar Mitra Sekolah & Reseller (NF-FE-03)
router.get('/partners', listAdminPartners);
router.patch('/partners/:id', updateAdminPartner);

// Permintaan Restock / Produk Kosong Paling Dicari (NF-AD-04)
router.get('/restock-requests', listRestockRequests);
router.post('/restock-requests/:productId/notified', markRestockNotified);

// Pelanggan, Mitra & Moderasi Ulasan (NF-AD-07)
router.get('/customers', listAdminCustomers);
router.get('/reviews', listAdminReviews);
router.patch('/reviews/:id', setAdminReviewHidden);
router.delete('/reviews/:id', deleteAdminReview);

// Multi-Admin (Owner vs Staf) & Log Aktivitas (NF-AD-08)
router.get('/staff', listStaff);
router.post('/staff', createStaff);
router.patch('/staff/:id', updateStaff);
router.get('/activity-logs', listActivityLogs);

// Analitik Multi-Kanal
router.get('/analytics/orders-export', exportOrdersForAnalytics);

export default router;
