import assert from 'node:assert/strict';
import test from 'node:test';

import Fastify from 'fastify';
import sensible from '@fastify/sensible';

import { createAuthRoutes } from './routes.js';
import { hashSecret } from './session.js';

type TestUser = {
  id: string;
  email: string;
  displayName: string;
  phoneNumber: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type TestAuthCode = {
  id: string;
  email: string;
  codeHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  attemptCount: number;
  createdAt: Date;
  updatedAt: Date;
};

type TestSession = {
  id: string;
  userId: string;
  tokenHash: string;
  deviceLabel: string | null;
  lastUsedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type TestInvitation = {
  id: string;
  listId: string;
  email: string;
  role: 'owner' | 'editor';
  invitedByUserId: string;
  claimedByUserId: string | null;
  claimedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function buildUser(overrides: Partial<TestUser> = {}): TestUser {
  return {
    id: 'user_1',
    email: 'test@example.com',
    displayName: 'Test User',
    phoneNumber: null,
    createdAt: new Date('2026-03-29T10:00:00.000Z'),
    updatedAt: new Date('2026-03-29T10:00:00.000Z'),
    ...overrides
  };
}

async function buildApp(options: {
  now?: Date;
  users?: TestUser[];
  authCodes?: TestAuthCode[];
  sessions?: TestSession[];
  invitations?: TestInvitation[];
  codelessEmails?: string[];
  onAuthCodeRead?: (authCode: TestAuthCode) => void;
}) {
  const app = Fastify();
  const now = options.now ?? new Date('2026-04-05T20:00:00.000Z');
  const sentCodes: Array<{ email: string; code: string }> = [];
  const users = new Map((options.users ?? []).map((user) => [user.id, user]));
  const authCodes = [...(options.authCodes ?? [])];
  const sessions = [...(options.sessions ?? [])];
  const invitations = [...(options.invitations ?? [])];
  const memberships = new Set<string>();

  const prismaMock = {
    user: {
      findUnique: async ({ where }: { where: { id?: string; email?: string } }) => {
        if (where.id) {
          return users.get(where.id) ?? null;
        }

        return [...users.values()].find((user) => user.email === where.email) ?? null;
      },
      create: async ({
        data
      }: {
        data: { email: string; displayName: string; phoneNumber?: string | null };
      }) => {
        const user = buildUser({
          id: `user_${users.size + 1}`,
          email: data.email,
          displayName: data.displayName,
          phoneNumber: data.phoneNumber ?? null,
          createdAt: now,
          updatedAt: now
        });

        users.set(user.id, user);
        return user;
      },
      update: async ({
        where,
        data
      }: {
        where: { id: string };
        data: { displayName?: string; phoneNumber?: string | null };
      }) => {
        const user = users.get(where.id);

        if (!user) {
          throw new Error('User not found');
        }

        if (data.displayName !== undefined) {
          user.displayName = data.displayName;
        }

        if (data.phoneNumber !== undefined) {
          user.phoneNumber = data.phoneNumber;
        }

        user.updatedAt = now;
        return user;
      }
    },
    authCode: {
      findFirst: async ({
        where,
        orderBy
      }: {
        where: { email?: string; consumedAt?: null };
        orderBy?: { createdAt: 'asc' | 'desc' };
      }) => {
        let items = authCodes.filter((code) => {
          if (where.email && code.email !== where.email) {
            return false;
          }

          if (where.consumedAt === null && code.consumedAt !== null) {
            return false;
          }

          return true;
        });

        if (orderBy?.createdAt === 'desc') {
          items = items.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
        }

        const found = items[0];

        if (!found) {
          return null;
        }

        // Return a snapshot like a real database read, then let a test simulate
        // another request changing the stored row before this one continues.
        const snapshot = { ...found };
        options.onAuthCodeRead?.(found);
        return snapshot;
      },
      create: async ({ data }: { data: { email: string; codeHash: string; expiresAt: Date } }) => {
        const authCode: TestAuthCode = {
          id: `code_${authCodes.length + 1}`,
          email: data.email,
          codeHash: data.codeHash,
          expiresAt: data.expiresAt,
          consumedAt: null,
          attemptCount: 0,
          createdAt: now,
          updatedAt: now
        };

        authCodes.push(authCode);
        return authCode;
      },
      update: async ({ where, data }: { where: { id: string }; data: { consumedAt?: Date; attemptCount?: number } }) => {
        const authCode = authCodes.find((item) => item.id === where.id);

        if (!authCode) {
          throw new Error('Auth code not found');
        }

        if (data.consumedAt !== undefined) {
          authCode.consumedAt = data.consumedAt;
        }

        if (data.attemptCount !== undefined) {
          authCode.attemptCount = data.attemptCount;
        }

        authCode.updatedAt = now;
        return authCode;
      },
      updateMany: async ({
        where,
        data
      }: {
        where: { id: string; consumedAt?: null; attemptCount?: { lt: number } };
        data: { consumedAt?: Date; attemptCount?: { increment: number } };
      }) => {
        const matches = authCodes.filter((item) => {
          if (item.id !== where.id) {
            return false;
          }

          if (where.consumedAt === null && item.consumedAt !== null) {
            return false;
          }

          if (where.attemptCount && !(item.attemptCount < where.attemptCount.lt)) {
            return false;
          }

          return true;
        });

        for (const authCode of matches) {
          if (data.consumedAt !== undefined) {
            authCode.consumedAt = data.consumedAt;
          }

          if (data.attemptCount !== undefined) {
            authCode.attemptCount += data.attemptCount.increment;
          }

          authCode.updatedAt = now;
        }

        return { count: matches.length };
      }
    },
    authSession: {
      findFirst: async ({
        where,
        include
      }: {
        where: { tokenHash?: string; userId?: string; revokedAt?: null };
        include?: { user?: boolean };
      }) => {
        const session =
          sessions.find((item) => {
            if (where.tokenHash && item.tokenHash !== where.tokenHash) {
              return false;
            }

            if (where.userId && item.userId !== where.userId) {
              return false;
            }

            if (where.revokedAt === null && item.revokedAt !== null) {
              return false;
            }

            return true;
          }) ?? null;

        if (!session) {
          return null;
        }

        if (include?.user) {
          return {
            ...session,
            user: users.get(session.userId) ?? undefined
          };
        }

        return session;
      },
      create: async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date; deviceLabel?: string | null } }) => {
        const session: TestSession = {
          id: `session_${sessions.length + 1}`,
          userId: data.userId,
          tokenHash: data.tokenHash,
          deviceLabel: data.deviceLabel ?? null,
          lastUsedAt: now,
          expiresAt: data.expiresAt,
          revokedAt: null,
          createdAt: now,
          updatedAt: now
        };

        sessions.push(session);
        return session;
      },
      update: async ({ where, data }: { where: { id: string }; data: { revokedAt?: Date; lastUsedAt?: Date } }) => {
        const session = sessions.find((item) => item.id === where.id);

        if (!session) {
          throw new Error('Session not found');
        }

        if (data.revokedAt !== undefined) {
          session.revokedAt = data.revokedAt;
        }

        if (data.lastUsedAt !== undefined) {
          session.lastUsedAt = data.lastUsedAt;
        }

        session.updatedAt = now;
        return session;
      }
    },
    listInvitation: {
      findMany: async ({ where }: { where: { email?: string; claimedAt?: null } }) =>
        invitations.filter((invitation) => {
          if (where.email && invitation.email !== where.email) {
            return false;
          }

          if (where.claimedAt === null && invitation.claimedAt !== null) {
            return false;
          }

          return true;
        }),
      update: async ({ where, data }: { where: { id: string }; data: { claimedAt?: Date; claimedByUserId?: string } }) => {
        const invitation = invitations.find((item) => item.id === where.id);

        if (!invitation) {
          throw new Error('Invitation not found');
        }

        invitation.claimedAt = data.claimedAt ?? invitation.claimedAt;
        invitation.claimedByUserId = data.claimedByUserId ?? invitation.claimedByUserId;
        invitation.updatedAt = now;
        return invitation;
      }
    },
    listMember: {
      findUnique: async ({ where }: { where: { listId_userId: { listId: string; userId: string } } }) =>
        memberships.has(`${where.listId_userId.listId}:${where.listId_userId.userId}`) ? {} : null,
      create: async ({ data }: { data: { listId: string; userId: string; role: 'owner' | 'editor' } }) => {
        memberships.add(`${data.listId}:${data.userId}`);
        return { ...data };
      }
    }
  };

  await app.register(sensible);
  await app.register(
    createAuthRoutes({
      prisma: prismaMock as never,
      now: () => now,
      sendAuthCode: async ({ email, code }) => {
        sentCodes.push({ email, code });
      },
      codelessEmails: new Set(options.codelessEmails ?? [])
    })
  );

  await app.ready();

  return { app, authCodes, sentCodes, sessions, users, invitations, memberships };
}

test('POST /auth/request-code creates a code and sends it', async () => {
  const { app, sentCodes, authCodes } = await buildApp({});

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/request-code',
      payload: {
        email: 'TEST@example.com'
      }
    });

    assert.equal(response.statusCode, 202);
    assert.equal(response.json().status, 'code_sent');
    assert.equal(sentCodes.length, 1);
    assert.equal(sentCodes[0]?.email, 'test@example.com');
    assert.equal(authCodes.length, 1);
  } finally {
    await app.close();
  }
});

test('POST /auth/request-code signs in a codeless email without sending a code', async () => {
  const { app, sentCodes, authCodes, sessions } = await buildApp({
    codelessEmails: ['dev@example.com']
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/request-code',
      payload: {
        email: 'DEV@example.com'
      }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().status, 'signed_in');
    assert.equal(typeof response.json().sessionToken, 'string');
    assert.equal(response.json().user.email, 'dev@example.com');
    assert.equal(sentCodes.length, 0);
    assert.equal(authCodes.length, 0);
    assert.equal(sessions.length, 1);
  } finally {
    await app.close();
  }
});

test('POST /auth/request-code still sends a code to emails outside the codeless list', async () => {
  const { app, sentCodes } = await buildApp({
    codelessEmails: ['dev@example.com']
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/request-code',
      payload: {
        email: 'other@example.com'
      }
    });

    assert.equal(response.statusCode, 202);
    assert.equal(response.json().status, 'code_sent');
    assert.equal(sentCodes.length, 1);
  } finally {
    await app.close();
  }
});

test('POST /auth/verify-code creates a user and returns a session token with auto-claimed email shares', async () => {
  const authCode: TestAuthCode = {
    id: 'code_1',
    email: 'test@example.com',
    codeHash: hashSecret('123456'),
    expiresAt: new Date('2026-04-05T20:10:00.000Z'),
    consumedAt: null,
    attemptCount: 0,
    createdAt: new Date('2026-04-05T20:00:00.000Z'),
    updatedAt: new Date('2026-04-05T20:00:00.000Z')
  };
  const invitation: TestInvitation = {
    id: 'invite_1',
    listId: 'list_1',
    email: 'test@example.com',
    role: 'editor',
    invitedByUserId: 'user_owner',
    claimedByUserId: null,
    claimedAt: null,
    createdAt: new Date('2026-04-05T20:00:00.000Z'),
    updatedAt: new Date('2026-04-05T20:00:00.000Z')
  };
  const { app, sessions, users, invitations, memberships } = await buildApp({
    authCodes: [authCode],
    invitations: [invitation]
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/verify-code',
      payload: {
        email: 'test@example.com',
        code: '123456',
        displayName: 'Piotr'
      }
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      sessionToken: string;
      user: { email: string; displayName: string; id: string };
    };

    assert.equal(typeof body.sessionToken, 'string');
    assert.equal(body.user.email, 'test@example.com');
    assert.equal(body.user.displayName, 'Piotr');
    assert.equal(sessions.length, 1);
    assert.equal([...users.values()].length, 1);
    assert.equal(invitations[0]?.claimedByUserId, body.user.id);
    assert.ok(invitations[0]?.claimedAt);
    assert.equal(memberships.has(`list_1:${body.user.id}`), true);
  } finally {
    await app.close();
  }
});

test('POST /auth/verify-code rejects an invalid code and increments attempts', async () => {
  const authCode: TestAuthCode = {
    id: 'code_1',
    email: 'test@example.com',
    codeHash: hashSecret('123456'),
    expiresAt: new Date('2026-04-05T20:10:00.000Z'),
    consumedAt: null,
    attemptCount: 0,
    createdAt: new Date('2026-04-05T20:00:00.000Z'),
    updatedAt: new Date('2026-04-05T20:00:00.000Z')
  };
  const { app, authCodes } = await buildApp({
    authCodes: [authCode]
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/verify-code',
      payload: {
        email: 'test@example.com',
        code: '000000'
      }
    });

    assert.equal(response.statusCode, 401);
    assert.equal(authCodes[0]?.attemptCount, 1);
  } finally {
    await app.close();
  }
});

function buildPendingAuthCode(): TestAuthCode {
  return {
    id: 'code_1',
    email: 'test@example.com',
    codeHash: hashSecret('123456'),
    expiresAt: new Date('2026-04-05T20:10:00.000Z'),
    consumedAt: null,
    attemptCount: 0,
    createdAt: new Date('2026-04-05T20:00:00.000Z'),
    updatedAt: new Date('2026-04-05T20:00:00.000Z')
  };
}

test('POST /auth/verify-code rejects a guess when concurrent requests used up the attempts', async () => {
  const { app, sessions } = await buildApp({
    authCodes: [buildPendingAuthCode()],
    // Other requests spend every attempt after this one has read the code.
    onAuthCodeRead: (authCode) => {
      authCode.attemptCount = 5;
    }
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/verify-code',
      payload: {
        email: 'test@example.com',
        code: '123456'
      }
    });

    assert.equal(response.statusCode, 429);
    assert.equal(sessions.length, 0);
  } finally {
    await app.close();
  }
});

test('POST /auth/verify-code does not issue a second session when a concurrent request consumed the code', async () => {
  const { app, sessions } = await buildApp({
    authCodes: [buildPendingAuthCode()],
    // Another request redeems the code after this one has read it.
    onAuthCodeRead: (authCode) => {
      authCode.consumedAt = new Date('2026-04-05T20:00:00.000Z');
    }
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/verify-code',
      payload: {
        email: 'test@example.com',
        code: '123456'
      }
    });

    assert.equal(response.statusCode, 401);
    assert.equal(sessions.length, 0);
  } finally {
    await app.close();
  }
});

test('GET /auth/me returns the authenticated user for a valid session', async () => {
  const user = buildUser({
    phoneNumber: '+48123123123'
  });
  const rawToken = 'valid-session-token';
  const { app } = await buildApp({
    users: [user],
    sessions: [
      {
        id: 'session_1',
        userId: user.id,
        tokenHash: hashSecret(rawToken),
        deviceLabel: null,
        lastUsedAt: new Date('2026-04-05T20:00:00.000Z'),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
        revokedAt: null,
        createdAt: new Date('2026-04-05T20:00:00.000Z'),
        updatedAt: new Date('2026-04-05T20:00:00.000Z')
      }
    ]
  });

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: {
        authorization: `Bearer ${rawToken}`
      }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().user.email, user.email);
    assert.equal(response.json().user.phoneNumber, user.phoneNumber);
  } finally {
    await app.close();
  }
});

test('PATCH /auth/me saves a normalized phone number for the authenticated user', async () => {
  const user = buildUser();
  const rawToken = 'valid-session-token';
  const { app, users } = await buildApp({
    users: [user],
    sessions: [
      {
        id: 'session_1',
        userId: user.id,
        tokenHash: hashSecret(rawToken),
        deviceLabel: null,
        lastUsedAt: new Date('2026-04-05T20:00:00.000Z'),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
        revokedAt: null,
        createdAt: new Date('2026-04-05T20:00:00.000Z'),
        updatedAt: new Date('2026-04-05T20:00:00.000Z')
      }
    ]
  });

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: '/auth/me',
      headers: {
        authorization: `Bearer ${rawToken}`
      },
      payload: {
        phoneNumber: ' +48 123 123 123 '
      }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().user.phoneNumber, '+48123123123');
    assert.equal(users.get(user.id)?.phoneNumber, '+48123123123');
  } finally {
    await app.close();
  }
});

test('PATCH /auth/me clears the saved phone number when null is provided', async () => {
  const user = buildUser({
    phoneNumber: '+48123123123'
  });
  const rawToken = 'valid-session-token';
  const { app, users } = await buildApp({
    users: [user],
    sessions: [
      {
        id: 'session_1',
        userId: user.id,
        tokenHash: hashSecret(rawToken),
        deviceLabel: null,
        lastUsedAt: new Date('2026-04-05T20:00:00.000Z'),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
        revokedAt: null,
        createdAt: new Date('2026-04-05T20:00:00.000Z'),
        updatedAt: new Date('2026-04-05T20:00:00.000Z')
      }
    ]
  });

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: '/auth/me',
      headers: {
        authorization: `Bearer ${rawToken}`
      },
      payload: {
        phoneNumber: null
      }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().user.phoneNumber, null);
    assert.equal(users.get(user.id)?.phoneNumber, null);
  } finally {
    await app.close();
  }
});

test('PATCH /auth/me rejects an invalid phone number', async () => {
  const user = buildUser();
  const rawToken = 'valid-session-token';
  const { app, users } = await buildApp({
    users: [user],
    sessions: [
      {
        id: 'session_1',
        userId: user.id,
        tokenHash: hashSecret(rawToken),
        deviceLabel: null,
        lastUsedAt: new Date('2026-04-05T20:00:00.000Z'),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
        revokedAt: null,
        createdAt: new Date('2026-04-05T20:00:00.000Z'),
        updatedAt: new Date('2026-04-05T20:00:00.000Z')
      }
    ]
  });

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: '/auth/me',
      headers: {
        authorization: `Bearer ${rawToken}`
      },
      payload: {
        phoneNumber: 'abc-123'
      }
    });

    assert.equal(response.statusCode, 400);
    assert.equal(users.get(user.id)?.phoneNumber, null);
  } finally {
    await app.close();
  }
});

test('POST /auth/logout revokes the current session', async () => {
  const user = buildUser();
  const rawToken = 'valid-session-token';
  const { app, sessions } = await buildApp({
    users: [user],
    sessions: [
      {
        id: 'session_1',
        userId: user.id,
        tokenHash: hashSecret(rawToken),
        deviceLabel: null,
        lastUsedAt: new Date('2026-04-05T20:00:00.000Z'),
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
        revokedAt: null,
        createdAt: new Date('2026-04-05T20:00:00.000Z'),
        updatedAt: new Date('2026-04-05T20:00:00.000Z')
      }
    ]
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: {
        authorization: `Bearer ${rawToken}`
      }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().status, 'logged_out');
    assert.notEqual(sessions[0]?.revokedAt, null);
  } finally {
    await app.close();
  }
});
