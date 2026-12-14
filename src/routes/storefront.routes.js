import { Router } from 'express';
import {
  getBanners,
  getCategories,
  getProductBySlug,
  getProductFilters,
  getProducts,
} from '../controllers/storefront.controller.js';
import { createStockAlert } from '../controllers/engagement.controller.js';
import { listProductReviews } from '../controllers/review.controller.js';
import { optionalAuth } from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/banners', getBanners);
router.get('/categories', getCategories);
router.get('/products/filters', getProductFilters);
router.get('/products', getProducts);
router.get('/products/:slug', getProductBySlug);
router.get('/products/:slug/reviews', listProductReviews);
router.post('/products/:id/stock-alert', optionalAuth, createStockAlert);

export default router;
