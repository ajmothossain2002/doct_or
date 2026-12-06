import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import {
  createRoleController,
  deleteRoleController,
  getRoleController,
  listRolesController,
  replaceRolePermissionsController,
  updateRoleController,
} from './roles.controller';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission('roles.view'), listRolesController);
router.post('/', requirePermission('roles.create'), createRoleController);
router.get('/:id', requirePermission('roles.view'), getRoleController);
router.patch('/:id', requirePermission('roles.update'), updateRoleController);
router.delete('/:id', requirePermission('roles.delete'), deleteRoleController);
router.put('/:id/permissions', requirePermission('roles.assign_permissions'), replaceRolePermissionsController);

export default router;
