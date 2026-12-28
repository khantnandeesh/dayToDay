import express from 'express';
import * as admin from '../controllers/adminController.js';
import { handle } from '../lib/http.js';
import { protect, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

router.use(protect, requireAdmin);
router.get('/overview', handle(admin.overview));
router.put('/registration', handle(admin.setRegistration));
router.get('/users', handle(admin.users));
router.patch('/users/:id', handle(admin.updateUser));
router.post('/users/:id/reset-password', handle(admin.resetUserPassword));
router.delete('/users/:id', handle(admin.deleteUser));
router.get('/sessions', handle(admin.sessions));
router.delete('/sessions/:id', handle(admin.revokeSession));
router.get('/apps', handle(admin.apps));
router.patch('/apps/:id', handle(admin.updateApp));
router.delete('/apps/:id', handle(admin.deleteApp));
router.get('/logs', handle(admin.logs));

export default router;
