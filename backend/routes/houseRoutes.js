import express from 'express';
import * as house from '../controllers/houseController.js';
import { handle } from '../lib/http.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);
router.get('/', handle(house.look));
router.patch('/', handle(house.remember));

export default router;
