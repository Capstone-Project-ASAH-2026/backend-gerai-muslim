import { Router } from 'express';
import healthRoutes from './health.routes.js';
import customerAuthRoutes from './customerAuth.routes.js';
import storefrontRoutes from './storefront.routes.js';
import orderRoutes from './order.routes.js';
import paymentRoutes from './payment.routes.js';
import assistantRoutes from './assistant.routes.js';
import adminRoutes from './admin.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', customerAuthRoutes);
router.use('/', storefrontRoutes);
router.use('/orders', orderRoutes);
router.use('/payments', paymentRoutes);
router.use('/assistant', assistantRoutes);
router.use('/admin', adminRoutes);

export default router;
