import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { verifyCsrf } from '../../middleware/csrf';
import { loginRateLimiter } from '../../middleware/rateLimiter';
import {
  changePasswordController,
  loginController,
  logoutController,
  meController,
  refreshController,
} from './auth.controller';

const router = Router();

router.post('/login', loginRateLimiter, loginController);
router.post('/refresh', verifyCsrf, refreshController);
router.post('/logout', verifyCsrf, logoutController);
router.get('/me', authenticate, meController);
router.patch('/change-password', authenticate, changePasswordController);

export default router;
