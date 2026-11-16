import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4200),
  MONGO_URL: z.string().default('mongodb://localhost:27037/labo?replicaSet=rs0&directConnection=true'),
  REDIS_URL: z.string().default('redis://localhost:6399'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-access-secret-change-me-please'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-refresh-secret-change-me-please'),
  WEB_ORIGIN: z.string().default('http://localhost:3200'),
  PUBLIC_URL: z.string().default('http://localhost:8090'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1036),
  MAIL_FROM: z.string().default('Labo <no-reply@labo.local>'),
  LOG_LEVEL: z.string().default('info'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Fail fast: a misconfigured server should never boot.
  console.error('Invalid environment configuration', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
