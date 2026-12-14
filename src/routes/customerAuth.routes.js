import { Router } from 'express';
import {
  authenticateCustomerWithGoogle,
  getCustomerAuthConfig,
  getCustomerOrders,
  getCustomerProfile,
  loginCustomer,
  registerCustomer,
  requestCustomerAccountDeletion,
  updateCustomerProfile,
} from '../controllers/customerAuth.controller.js';
import { addToWishlist, getWishlist, removeFromWishlist } from '../controllers/engagement.controller.js';
import { listMyReviews, submitReview } from '../controllers/review.controller.js';
import { requireCustomer } from '../middlewares/authMiddleware.js';

const router = Router();

router.get('/config', getCustomerAuthConfig);
router.post('/google', authenticateCustomerWithGoogle);
router.post('/register', registerCustomer);
router.post('/login', loginCustomer);
router.get('/me', requireCustomer, getCustomerProfile);
router.put('/me', requireCustomer, updateCustomerProfile);
router.post('/me/delete-request', requireCustomer, requestCustomerAccountDeletion);
router.get('/orders', requireCustomer, getCustomerOrders);
router.get('/wishlist', requireCustomer, getWishlist);
router.post('/wishlist', requireCustomer, addToWishlist);
router.delete('/wishlist/:productId', requireCustomer, removeFromWishlist);
router.get('/reviews', requireCustomer, listMyReviews);
router.post('/reviews', requireCustomer, submitReview);

export default router;
