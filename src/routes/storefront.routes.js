import { Router } from 'express';
import {
  getBanners,
  getCategories,
  getProductBySlug,
  getProductFilters,
  getProducts,
} from '../controllers/storefront.controller.js';

const router = Router();

router.get('/banners', getBanners);
router.get('/categories', getCategories);
router.get('/products/filters', getProductFilters);
router.get('/products', getProducts);
router.get('/products/:slug', getProductBySlug);

export default router;
