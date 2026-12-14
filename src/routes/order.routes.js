import { Router } from 'express';
import { cancelOrder, createOrder, getOrderByCode } from '../controllers/order.controller.js';
import { optionalAuth } from '../middlewares/authMiddleware.js';

const router = Router();

router.post('/', optionalAuth, createOrder);
router.get('/:orderCode', getOrderByCode);
router.post('/:orderCode/cancel', optionalAuth, cancelOrder);

export default router;
