import { Router } from 'express';
import {
  getCustomerOrders,
  getCustomerProfile,
  loginCustomer,
  registerCustomer,
  updateCustomerProfile,
} from '../controllers/customerAuth.controller.js';
import { requireCustomer } from '../middlewares/authMiddleware.js';

const router = Router();

router.post('/register', registerCustomer);
router.post('/login', loginCustomer);
router.get('/me', requireCustomer, getCustomerProfile);
router.put('/me', requireCustomer, updateCustomerProfile);
router.get('/orders', requireCustomer, getCustomerOrders);

export default router;
