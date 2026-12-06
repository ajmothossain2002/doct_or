import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission } from '../../middleware/authorize';
import {
  listPermissionModulesController,
  listPermissionsController,
} from './permissions.controller';

const router = Router();

router.use(authenticate);
router.get('/', requireAnyPermission('roles.view', 'roles.assign_permissions'), listPermissionsController);
router.get(
  '/modules',
  requireAnyPermission('roles.view', 'roles.assign_permissions'),
  listPermissionModulesController,
);

export default router;
