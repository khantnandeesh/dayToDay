import express from 'express';
import * as connect from '../controllers/connectController.js';
import { handle } from '../lib/http.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);
router.get('/request', handle(connect.describe));
router.post('/decide', handle(connect.decide));
router.get('/apps', handle(connect.apps));
router.patch('/apps/:id', handle(connect.changeScopes));
router.delete('/apps/:id', handle(connect.disconnect));

export default router;
