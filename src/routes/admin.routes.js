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
import { requireAdmin } from '../middlewares/authMiddleware.js';
import { uploadBannerImage, uploadProductImage } from '../middlewares/uploadMiddleware.js';

const router = Router();

// Endpoint login admin publik
router.post('/auth/login', loginAdmin);

// Semua endpoint admin di bawah ini wajib autentikasi JWT admin
router.use(requireAdmin);

router.get('/auth/me', getCurrentAdmin);
router.get('/dashboard/summary', getDashboardSummary);

// Produk
router.get('/products', listAdminProducts);
router.post('/products', uploadProductImage, createAdminProduct);
router.put('/products/:id', uploadProductImage, updateAdminProduct);
router.delete('/products/:id', deleteAdminProduct);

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

// Pesanan
router.get('/orders', listAdminOrders);
router.get('/orders/:id', getAdminOrderDetail);
router.patch('/orders/:id/status', updateAdminOrderStatus);

// Analitik Multi-Kanal
router.get('/analytics/orders-export', exportOrdersForAnalytics);

export default router;
