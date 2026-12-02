import { Router } from 'express';
import { createOrder, getOrderByCode } from '../controllers/order.controller.js';

const router = Router();

router.post('/', createOrder);
router.get('/:orderCode', getOrderByCode);

export default router;
