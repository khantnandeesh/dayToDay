import express from 'express';
import * as auth from '../controllers/authController.js';
import * as screen from '../controllers/screenController.js';
import { handle } from '../lib/http.js';
import { ipLimit } from '../lib/limiter.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();
const strict = ipLimit(60, 5);

router.get('/config', handle(auth.getConfig));
router.post('/register', ipLimit(20, 60), handle(auth.register));
router.post('/login', strict, handle(auth.login));
router.post('/verify', strict, handle(auth.verifyLogin));
router.post('/resend', strict, handle(auth.resendCode));
router.post('/forgot', strict, handle(auth.forgotPassword));
router.post('/reset', strict, handle(auth.resetPassword));
router.post('/screen', strict, handle(screen.show));
router.post('/screen/wait', ipLimit(400), handle(screen.wait));

router.use(protect);
router.get('/me', handle(auth.me));
router.patch('/me', handle(auth.updateMe));
router.post('/logout', handle(auth.logout));
router.post('/screen/look', strict, handle(screen.look));
router.post('/screen/answer', strict, handle(screen.answer));
router.post('/password', handle(auth.changePassword));
router.get('/sessions', handle(auth.listSessions));
router.delete('/sessions/:id', handle(auth.revokeSession));
router.post('/sessions/revoke-others', handle(auth.revokeOtherSessions));
router.get('/activity', handle(auth.activity));
router.post('/totp/setup', handle(auth.setupTotp));
router.post('/totp/enable', handle(auth.enableTotp));
router.post('/totp/disable', handle(auth.disableTotp));
router.post('/totp/recovery', handle(auth.regenerateRecoveryCodes));
router.post('/email-codes', handle(auth.setEmailCodes));

export default router;
