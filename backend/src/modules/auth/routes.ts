import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { authEnv } from '../../config/auth.js';
import { defaultMailer } from '../../lib/mailer.js';
import { prisma } from '../../lib/prisma.js';
import type { AuthPrisma } from '../../lib/types.js';
import { toUserResponse } from './utils.js';
import {
  AUTH_CODE_MAX_ATTEMPTS,
  AUTH_CODE_RESEND_WINDOW_SECONDS,
  authenticateRequest,
  deriveDisplayName,
  generateOneTimeCode,
  generateSessionToken,
  getCodeExpiryDate,
  getSessionExpiryDate,
  hashSecret,
  normalizeEmail,
  normalizePhoneNumber
} from './session.js';

type AuthRoutesDeps = {
  prisma: Pick<AuthPrisma, 'authCode' | 'authSession' | 'listInvitation' | 'listMember' | 'user'>;
  now: () => Date;
  sendAuthCode: (params: { email: string; code: string }) => Promise<void>;
  // Emails that sign in without a code. Dev only: never set in prod.
  codelessEmails?: ReadonlySet<string>;
};

const emailSchema = z.string().trim().email().transform((value) => value.toLowerCase());

const requestCodeBodySchema = z.object({
  email: emailSchema,
  displayName: z.string().trim().min(2).max(50).optional()
});

const verifyCodeBodySchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^\d{6}$/),
  displayName: z.string().trim().min(2).max(50).optional()
});

const updateProfileBodySchema = z.object({
  phoneNumber: z.union([z.string().trim().min(1).max(32), z.null()])
});

const defaultDeps: AuthRoutesDeps = {
  prisma: prisma as unknown as AuthRoutesDeps['prisma'],
  now: () => new Date(),
  sendAuthCode: defaultMailer.sendAuthCode,
  codelessEmails: authEnv.AUTH_CODELESS_EMAILS,
};

function parseBody<T>(schema: z.ZodType<T>, body: unknown) {
  const result = schema.safeParse(body);

  if (!result.success) {
    return null;
  }

  return result.data;
}

async function findLatestActiveCode(deps: AuthRoutesDeps, email: string) {
  return deps.prisma.authCode.findFirst({
    where: {
      email,
      consumedAt: null
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
}

async function signIn(
  deps: AuthRoutesDeps,
  email: string,
  displayName: string | undefined,
  now: Date,
) {
  let user = await deps.prisma.user.findUnique({
    where: {
      email
    }
  });

  if (!user) {
    user = await deps.prisma.user.create({
      data: {
        email,
        displayName: displayName?.trim() || deriveDisplayName(email)
      }
    });
  }

  const pendingInvitations = await deps.prisma.listInvitation.findMany({
    where: {
      email,
      claimedAt: null
    }
  });

  for (const invitation of pendingInvitations) {
    const existingMembership = await deps.prisma.listMember.findUnique({
      where: {
        listId_userId: {
          listId: invitation.listId,
          userId: user.id
        }
      }
    });

    if (!existingMembership) {
      await deps.prisma.listMember.create({
        data: {
          listId: invitation.listId,
          userId: user.id,
          role: invitation.role
        }
      });
    }

    await deps.prisma.listInvitation.update({
      where: {
        id: invitation.id
      },
      data: {
        claimedAt: now,
        claimedByUserId: user.id
      }
    });
  }

  const sessionToken = generateSessionToken();

  await deps.prisma.authSession.create({
    data: {
      userId: user.id,
      tokenHash: hashSecret(sessionToken),
      expiresAt: getSessionExpiryDate(now)
    }
  });

  return {
    sessionToken,
    user: toUserResponse(user)
  };
}

export function createAuthRoutes(deps: AuthRoutesDeps = defaultDeps): FastifyPluginAsync {
  return async (app) => {
    app.post('/auth/request-code', async (request, reply) => {
      const body = parseBody(requestCodeBodySchema, request.body);

      if (!body) {
        return reply.badRequest('Invalid request body');
      }

      const email = normalizeEmail(body.email);
      const now = deps.now();

      if (deps.codelessEmails?.has(email)) {
        const session = await signIn(deps, email, body.displayName, now);
        return { status: 'signed_in', ...session };
      }

      const latestCode = await findLatestActiveCode(deps, email);

      if (latestCode && now.getTime() - latestCode.createdAt.getTime() < AUTH_CODE_RESEND_WINDOW_SECONDS * 1000) {
        return reply.tooManyRequests('Please wait before requesting another code');
      }

      const code = generateOneTimeCode();

      await deps.prisma.authCode.create({
        data: {
          email,
          codeHash: hashSecret(code),
          expiresAt: getCodeExpiryDate(now)
        }
      });

      await deps.sendAuthCode({
        email,
        code
      });

      return reply.code(202).send({
        status: 'code_sent'
      });
    });

    app.post('/auth/verify-code', async (request, reply) => {
      const body = parseBody(verifyCodeBodySchema, request.body);

      if (!body) {
        return reply.badRequest('Invalid request body');
      }

      const email = normalizeEmail(body.email);
      const now = deps.now();
      const authCode = await findLatestActiveCode(deps, email);

      if (!authCode) {
        return reply.unauthorized('Invalid email or code');
      }

      if (authCode.expiresAt.getTime() <= now.getTime()) {
        return reply.unauthorized('Code expired');
      }

      if (authCode.attemptCount >= AUTH_CODE_MAX_ATTEMPTS) {
        return reply.tooManyRequests('Too many invalid attempts');
      }

      // Reserve an attempt atomically before comparing the code, so concurrent
      // guesses cannot all slip past the attempt limit check above.
      const reserved = await deps.prisma.authCode.updateMany({
        where: {
          id: authCode.id,
          attemptCount: {
            lt: AUTH_CODE_MAX_ATTEMPTS
          }
        },
        data: {
          attemptCount: {
            increment: 1
          }
        }
      });

      if (reserved.count === 0) {
        return reply.tooManyRequests('Too many invalid attempts');
      }

      if (authCode.codeHash !== hashSecret(body.code)) {
        return reply.unauthorized('Invalid email or code');
      }

      // Consume the code only if nobody else has, so a code yields one session.
      const consumed = await deps.prisma.authCode.updateMany({
        where: {
          id: authCode.id,
          consumedAt: null
        },
        data: {
          consumedAt: now
        }
      });

      if (consumed.count === 0) {
        return reply.unauthorized('Invalid email or code');
      }

      return signIn(deps, email, body.displayName, now);
    });

    app.post('/auth/logout', async (request, reply) => {
      const token = request.headers.authorization?.replace(/^Bearer\s+/i, '').trim();

      if (!token) {
        return reply.unauthorized('Missing session token');
      }

      const session = await deps.prisma.authSession.findFirst({
        where: {
          tokenHash: hashSecret(token),
          revokedAt: null
        }
      });

      if (!session) {
        return reply.unauthorized('Invalid session');
      }

      await deps.prisma.authSession.update({
        where: {
          id: session.id
        },
        data: {
          revokedAt: deps.now()
        }
      });

      return {
        status: 'logged_out'
      };
    });

    app.get('/auth/me', async (request, reply) => {
      const user = await authenticateRequest(deps.prisma, request, reply);

      if (!user) {
        return;
      }

      return {
        user: toUserResponse(user)
      };
    });

    app.patch('/auth/me', async (request, reply) => {
      const user = await authenticateRequest(deps.prisma, request, reply);

      if (!user) {
        return;
      }

      const body = parseBody(updateProfileBodySchema, request.body);

      if (!body) {
        return reply.badRequest('Invalid request body');
      }

      const phoneNumber =
        body.phoneNumber === null ? null : normalizePhoneNumber(body.phoneNumber);

      if (body.phoneNumber !== null && phoneNumber === null) {
        return reply.badRequest('Invalid phone number');
      }

      const updatedUser = await deps.prisma.user.update({
        where: {
          id: user.id
        },
        data: {
          phoneNumber
        }
      });

      return {
        user: toUserResponse(updatedUser)
      };
    });
  };
}

export const authRoutes = createAuthRoutes();
