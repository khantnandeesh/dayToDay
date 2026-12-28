import express from 'express';
import * as drive from '../controllers/driveController.js';
import { handle } from '../lib/http.js';
import { ipLimit } from '../lib/limiter.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/public/:token', ipLimit(60, 5), handle(drive.publicFile));

router.use(protect);
router.get('/', handle(drive.content));
router.post('/folders', handle(drive.createFolder));
router.post('/uploads', handle(drive.startUpload));
router.post('/uploads/finish', handle(drive.finishUpload));
router.get('/files/:id/url', handle(drive.fileUrl));
router.post('/rename', handle(drive.rename));
router.post('/move', handle(drive.move));
router.post('/trash', handle(drive.trash));
router.post('/restore', handle(drive.restore));
router.post('/destroy', handle(drive.destroy));
router.post('/share', handle(drive.share));
router.post('/unshare', handle(drive.unshare));

export default router;
