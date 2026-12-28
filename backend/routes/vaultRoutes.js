import express from 'express';
import * as vault from '../controllers/vaultController.js';
import { handle } from '../lib/http.js';
import { ipLimit } from '../lib/limiter.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();
const strict = ipLimit(30, 5);

router.get('/links/:token', strict, handle(vault.getLink));
router.post('/links/:token/send', strict, handle(vault.sendLink));
router.post('/links/:token/verify', strict, handle(vault.verifyLink));

router.use(protect);
router.get('/', handle(vault.getVault));
router.post('/init', handle(vault.initVault));
router.post('/items', handle(vault.saveItem));
router.delete('/items/:id', handle(vault.deleteItem));
router.post('/templates', handle(vault.createTemplate));
router.get('/ai', handle(vault.aiStatus));
router.post('/ai/key', handle(vault.aiKey));
router.post('/ai/open', handle(vault.aiOpen));
router.post('/ai/close', handle(vault.aiClose));

export default router;
