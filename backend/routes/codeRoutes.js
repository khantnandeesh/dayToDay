import express from 'express';
import * as code from '../controllers/codeController.js';
import { handle } from '../lib/http.js';
import { ipLimit } from '../lib/limiter.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);
router.post('/run', ipLimit(30), handle(code.run));
router.post('/lsp-ticket', ipLimit(30), handle(code.lspTicket));

export default router;
