import 'dotenv/config';

import { z } from 'zod';

import { authEnvSchema } from './auth.js';
import { smtpEnvSchema } from './smtp.js';

const envSchema = smtpEnvSchema.merge(authEnvSchema).extend({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(1),
});

export const env = envSchema.parse(process.env);
