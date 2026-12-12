import 'dotenv/config';

import { z } from 'zod';

// Kept separate from env.ts so auth routes can load without DATABASE_URL or JWT_SECRET.
export const authEnvSchema = z.object({
  // Comma-separated emails that sign in without a code. Dev only.
  AUTH_CODELESS_EMAILS: z
    .string()
    .optional()
    .transform(
      (value) =>
        new Set(
          (value ?? '')
            .split(',')
            .map((email) => email.trim().toLowerCase())
            .filter((email) => email.length > 0),
        ),
    ),
});

export const authEnv = authEnvSchema.parse(process.env);
