import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { validateSchema } from '../../shared/validators/common';
import { reportsRepository } from './reports.repository';
import { dailyIncomeQuerySchema, monthlyIncomeQuerySchema } from './reports.validator';

function getIstDateString(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function getCurrentIstYear(): number {
  const str = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
  }).format(new Date());
  return Number(str);
}

export async function dailyIncomeReportController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(dailyIncomeQuerySchema, req.query);
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const startDate = query.startDate ?? getIstDateString(-29);
    const endDate = query.endDate ?? getIstDateString(0);
    const doctorId = hasGlobalAccess ? (query.doctorId ?? null) : req.auth!.userId;

    const report = await reportsRepository.getDailyIncome({ startDate, endDate, doctorId });
    sendSuccess(res, {
      message: 'Daily income report generated successfully.',
      data: {
        startDate,
        endDate,
        doctorId,
        ...report,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function monthlyIncomeReportController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(monthlyIncomeQuerySchema, req.query);
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const year = query.year ?? getCurrentIstYear();
    const doctorId = hasGlobalAccess ? (query.doctorId ?? null) : req.auth!.userId;

    const report = await reportsRepository.getMonthlyIncome({ year, doctorId });
    sendSuccess(res, {
      message: 'Monthly income report generated successfully.',
      data: {
        year,
        doctorId,
        ...report,
      },
    });
  } catch (error) {
    next(error);
  }
}
