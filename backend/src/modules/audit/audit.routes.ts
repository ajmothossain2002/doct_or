import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { listAuditLogsController } from './audit.controller';

const router = Router();

router.use(authenticate);
router.get('/', requirePermission('audit.view'), listAuditLogsController);

export default router;
