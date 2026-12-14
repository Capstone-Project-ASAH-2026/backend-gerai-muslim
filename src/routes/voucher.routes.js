import { Router } from 'express';
import { previewVoucher } from '../controllers/voucher.controller.js';

const router = Router();

router.post('/validate', previewVoucher);

export default router;
