import 'dotenv/config';

import { z } from 'zod';

// Kept separate from env.ts so the mailer can load without DATABASE_URL or JWT_SECRET.
export const smtpEnvSchema = z.object({
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .transform((value) => value === true || value === 'true' || value === '1')
    .default(false),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  SMTP_FROM: z.string().email().optional(),
});

export const smtpEnv = smtpEnvSchema.parse(process.env);
