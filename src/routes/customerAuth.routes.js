import { Router } from 'express';
import {
  authenticateCustomerWithGoogle,
  getCustomerAuthConfig,
  getCustomerOrders,
  getCustomerProfile,
  loginCustomer,
  registerCustomer,
  updateCustomerProfile,
} from '../controllers/customerAuth.controller.js';
import { requireCustomer } from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/config', getCustomerAuthConfig);
router.post('/google', authenticateCustomerWithGoogle);
router.post('/register', registerCustomer);
router.post('/login', loginCustomer);
router.get('/me', requireCustomer, getCustomerProfile);
router.put('/me', requireCustomer, updateCustomerProfile);
router.get('/orders', requireCustomer, getCustomerOrders);

export default router;
