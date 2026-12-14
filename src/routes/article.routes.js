import { Router } from 'express';
import { getArticleBySlug, listArticles } from '../controllers/article.controller.js';

const router = Router();

router.get('/', listArticles);
router.get('/:slug', getArticleBySlug);

export default router;
