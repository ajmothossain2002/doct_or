import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import {
  dailyIncomeReportController,
  monthlyIncomeReportController,
} from './reports.controller';

const router = Router();
router.use(authenticate);

router.get(
  '/income/daily',
  requirePermission('reports.view', 'reports.daily_income'),
  dailyIncomeReportController,
);

router.get(
  '/income/monthly',
  requirePermission('reports.view', 'reports.monthly_income'),
  monthlyIncomeReportController,
);

export default router;
