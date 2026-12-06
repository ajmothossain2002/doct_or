import { CookieOptions, NextFunction, Request, Response } from 'express';
import { env } from '../../config/env';
import { CSRF_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../middleware/csrf';
import { sendSuccess } from '../../shared/utils/response';
import { validateSchema } from '../../shared/validators/common';
import { authService } from './auth.service';
import { changePasswordSchema, loginSchema } from './auth.validator';

function getRefreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

function getCsrfCookieOptions(): CookieOptions {
  return {
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

function clearSessionCookies(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
  });
}

export async function loginController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = validateSchema(loginSchema, req.body);
    const result = await authService.login(body.email, body.password, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });

    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
    res.cookie(CSRF_COOKIE_NAME, result.csrfToken, getCsrfCookieOptions());

    sendSuccess(res, {
      message: 'Login successful.',
      data: {
        accessToken: result.accessToken,
        tokenType: 'Bearer',
        user: result.user,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function refreshController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    try {
      const result = await authService.refresh(rawRefreshToken, {
        ipAddress: req.clientIp,
        userAgent: req.userAgent,
      });

      res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());
      res.cookie(CSRF_COOKIE_NAME, result.csrfToken, getCsrfCookieOptions());

      sendSuccess(res, {
        message: 'Session refreshed successfully.',
        data: {
          accessToken: result.accessToken,
          tokenType: 'Bearer',
          user: result.user,
        },
      });
    } catch (error) {
      clearSessionCookies(res);
      throw error;
    }
  } catch (error) {
    next(error);
  }
}

export async function logoutController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await authService.logout(rawRefreshToken, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    clearSessionCookies(res);

    sendSuccess(res, {
      message: 'Logged out successfully.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

export async function meController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await authService.getCurrentUser(req.auth!.userId);
    sendSuccess(res, {
      message: 'Current user fetched successfully.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export async function changePasswordController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = validateSchema(changePasswordSchema, req.body);
    await authService.changePassword(req.auth!.userId, body.currentPassword, body.newPassword, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    clearSessionCookies(res);

    sendSuccess(res, {
      message: 'Password changed successfully. Please log in again.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}
