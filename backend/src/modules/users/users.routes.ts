import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize';
import {
  createUserController,
  getUserController,
  listUsersController,
  replaceUserRolesController,
  updateUserController,
  updateUserStatusController,
} from './users.controller';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('users.view'), listUsersController);
router.post('/', requirePermission('users.create'), createUserController);
router.get('/:id', requirePermission('users.view'), getUserController);
router.patch('/:id', requirePermission('users.update'), updateUserController);
router.patch(
  '/:id/status',
  requireAnyPermission('users.activate', 'users.deactivate'),
  updateUserStatusController,
);
router.put('/:id/roles', requirePermission('users.update'), replaceUserRolesController);

export default router;
