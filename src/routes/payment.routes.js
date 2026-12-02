import { Router } from 'express';
import {
  getPaymentConfig,
  handlePaymentWebhook,
  simulateSandboxPayment,
} from '../controllers/payment.controller.js';

const router = Router();

router.get('/config', getPaymentConfig);
router.post('/webhook', handlePaymentWebhook);
router.post('/sandbox/simulate', simulateSandboxPayment);

export default router;
