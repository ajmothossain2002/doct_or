import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  CORS_ORIGIN: z.string().default('http://localhost:8080'),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  BOOTSTRAP_ADMIN_NAME: z.string().default('System Administrator'),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().default('admin@doctor-erp.local'),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(8).default('ChangeMe@12345'),
  SEED_SAMPLE_DOCTOR: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  SAMPLE_DOCTOR_NAME: z.string().default('Dr. Aarav Sharma'),
  SAMPLE_DOCTOR_EMAIL: z.string().email().default('doctor@doctor-erp.local'),
  SAMPLE_DOCTOR_PASSWORD: z.string().min(8).default('Doctor@12345'),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
  PRACTICE_NAME: z.string().default('Doctor ERP'),
  PRACTICE_ADDRESS: z.string().optional().default(''),
  PRACTICE_PHONE: z.string().optional().default(''),
  PRACTICE_TAX_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  PRACTICE_DEFAULT_CURRENCY: z.string().length(3).default('INR'),
  PRACTICE_PAYMENT_INSTRUCTIONS: z.string().optional().default(''),
});

const parsed = envSchema.safeParse({
  ...process.env,
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET ||
    (process.env.NODE_ENV !== 'production' ? 'dev-only-access-secret-change-in-production' : ''),
  DATABASE_URL:
    process.env.DATABASE_URL ||
    (process.env.NODE_ENV !== 'production'
      ? 'postgresql://doctor_erp:change_me_postgres_password@localhost:5432/doctor_erp'
      : ''),
});

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.issues);
  process.exit(1);
}

export const env = parsed.data;
