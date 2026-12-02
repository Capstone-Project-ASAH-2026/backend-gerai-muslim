import { Router } from 'express';
import { chatWithAssistant, getAssistantStatus } from '../controllers/assistant.controller.js';

const router = Router();

router.get('/status', getAssistantStatus);
router.post('/chat', chatWithAssistant);

export default router;
