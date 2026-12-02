import { Router } from 'express';
import { createOrder, getOrderByCode } from '../controllers/order.controller.js';
import { optionalAuth } from '../middlewares/authMiddleware.js';

const router = Router();

router.post('/', optionalAuth, createOrder);
router.get('/:orderCode', getOrderByCode);

export default router;
