import assert from 'node:assert/strict';
import test from 'node:test';

import Fastify from 'fastify';
import sensible from '@fastify/sensible';

import { hashSecret } from '../auth/session.js';
import { createItemRoutes } from './routes.js';

type TestUser = {
  id: string;
  email: string;
  displayName: string;
  createdAt: Date;
  updatedAt: Date;
};

type TestList = {
  id: string;
  name: string;
  ownerUserId: string;
  createdAt: Date;
  updatedAt: Date;
  memberIds: Set<string>;
};

type TestItem = {
  id: string;
  listId: string;
  name: string;
  quantity: number;
  comment: string | null;
  isChecked: boolean;
  iconKey: string;
  sortOrder: number;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
};

type TestSession = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

type TestSuggestion = {
  id: string;
  name: string;
  normalizedName: string;
  comment: string | null;
  normalizedComment: string;
  iconKey: string;
  usageCount: number;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

function buildUser(overrides: Partial<TestUser> = {}): TestUser {
  return {
    id: 'user_1',
    email: 'test@example.com',
    displayName: 'Test User',
    createdAt: new Date('2026-03-29T10:00:00.000Z'),
    updatedAt: new Date('2026-03-29T10:00:00.000Z'),
    ...overrides
  };
}

function buildList(overrides: Partial<TestList> = {}): TestList {
  return {
    id: 'list_1',
    name: 'Weekly groceries',
    ownerUserId: 'user_1',
    createdAt: new Date('2026-03-29T10:00:00.000Z'),
    updatedAt: new Date('2026-03-29T10:00:00.000Z'),
    memberIds: new Set(['user_1']),
    ...overrides
  };
}

function buildItem(overrides: Partial<TestItem> = {}): TestItem {
  return {
    id: 'item_1',
    listId: 'list_1',
    name: 'Milk',
    quantity: 2,
    comment: '2%',
    isChecked: false,
    iconKey: 'default',
    sortOrder: 0,
    createdByUserId: 'user_1',
    createdAt: new Date('2026-03-29T10:00:00.000Z'),
    updatedAt: new Date('2026-03-29T10:00:00.000Z'),
    ...overrides
  };
}

function buildSuggestion(overrides: Partial<TestSuggestion> = {}): TestSuggestion {
  return {
    id: 'suggestion_1',
    name: 'Milk',
    normalizedName: 'milk',
    comment: '2%',
    normalizedComment: '2%',
    iconKey: 'default',
    usageCount: 4,
    lastUsedAt: new Date('2026-03-29T10:00:00.000Z'),
    createdAt: new Date('2026-03-29T10:00:00.000Z'),
    updatedAt: new Date('2026-03-29T10:00:00.000Z'),
    ...overrides
  };
}

async function buildApp(
  userById: Map<string, TestUser | undefined>,
  listsById: Map<string, TestList | undefined>,
  itemsById: Map<string, TestItem | undefined>,
  suggestionsById: Map<string, TestSuggestion | undefined> = new Map(),
  sessions: TestSession[] = []
) {
  const app = Fastify();

  const prismaMock = {
    user: {
      findUnique: async ({ where }: { where: { id?: string; email?: string } }) => {
        if (where.id) {
          return userById.get(where.id) ?? null;
        }

        if (where.email) {
          return [...userById.values()].find((user) => user?.email === where.email) ?? null;
        }

        return null;
      }
    },
    authSession: {
      findFirst: async ({
        where,
        include
      }: {
        where: { tokenHash?: string; revokedAt?: null };
        include?: { user?: boolean };
      }) => {
        const session =
          sessions.find((item) => item.tokenHash === where.tokenHash && (where.revokedAt !== null || item.revokedAt === null)) ?? null;

        if (!session) {
          return null;
        }

        if (include?.user) {
          return {
            ...session,
            user: userById.get(session.userId) ?? undefined
          };
        }

        return session;
      },
      update: async ({ where, data }: { where: { id: string }; data: { lastUsedAt?: Date } }) => {
        const session = sessions.find((item) => item.id === where.id);

        if (!session) {
          throw new Error('Session not found');
        }

        session.lastUsedAt = data.lastUsedAt ?? session.lastUsedAt;
        session.updatedAt = data.lastUsedAt ?? session.updatedAt;
        return session;
      }
    },
    itemSuggestion: {
      findMany: async ({
        take
      }: {
        orderBy: Array<{ usageCount?: 'asc' | 'desc' } | { lastUsedAt?: 'asc' | 'desc' } | { name?: 'asc' | 'desc' }>;
        take: number;
      }) => {
        const suggestions = [...suggestionsById.values()]
          .filter((suggestion): suggestion is TestSuggestion => Boolean(suggestion))
          .sort((left, right) => {
            if (right.usageCount != left.usageCount) {
              return right.usageCount - left.usageCount;
            }

            if (right.lastUsedAt.getTime() != left.lastUsedAt.getTime()) {
              return right.lastUsedAt.getTime() - left.lastUsedAt.getTime();
            }

            return left.name.localeCompare(right.name);
          });

        return suggestions.slice(0, take);
      },
      findFirst: async ({
        where
      }: {
        where: { id?: string; normalizedName?: string; normalizedComment?: string };
      }) => {
        if (where.id) {
          return suggestionsById.get(where.id) ?? null;
        }

        return (
          [...suggestionsById.values()].find((suggestion) => {
            if (!suggestion) {
              return false;
            }

            return (
              suggestion.normalizedName === where.normalizedName &&
              suggestion.normalizedComment === where.normalizedComment
            );
          }) ?? null
        );
      },
      create: async ({
        data
      }: {
        data: {
          name: string;
          normalizedName: string;
          comment?: string | null;
          normalizedComment?: string;
          iconKey: string;
          usageCount: number;
          lastUsedAt: Date;
        };
      }) => {
        const suggestion = buildSuggestion({
          id: `suggestion_${suggestionsById.size + 1}`,
          name: data.name,
          normalizedName: data.normalizedName,
          comment: data.comment ?? null,
          normalizedComment: data.normalizedComment ?? '',
          iconKey: data.iconKey,
          usageCount: data.usageCount,
          lastUsedAt: data.lastUsedAt,
          createdAt: data.lastUsedAt,
          updatedAt: data.lastUsedAt
        });

        suggestionsById.set(suggestion.id, suggestion);
        return suggestion;
      },
      update: async ({
        where,
        data
      }: {
        where: { id: string };
        data: {
          name?: string;
          comment?: string | null;
          iconKey?: string;
          usageCount?: { increment: number };
          lastUsedAt?: Date;
        };
      }) => {
        const suggestion = suggestionsById.get(where.id);

        if (!suggestion) {
          throw new Error('Suggestion not found');
        }

        const updatedSuggestion = {
          ...suggestion,
          name: data.name ?? suggestion.name,
          comment: data.comment === undefined ? suggestion.comment : data.comment,
          iconKey: data.iconKey ?? suggestion.iconKey,
          usageCount: suggestion.usageCount + (data.usageCount?.increment ?? 0),
          lastUsedAt: data.lastUsedAt ?? suggestion.lastUsedAt,
          updatedAt: data.lastUsedAt ?? suggestion.updatedAt
        };

        suggestionsById.set(where.id, updatedSuggestion);
        return updatedSuggestion;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const suggestion = suggestionsById.get(where.id);

        if (!suggestion) {
          throw new Error('Suggestion not found');
        }

        suggestionsById.delete(where.id);
        return suggestion;
      }
    },
    shoppingList: {
      findFirst: async ({
        where
      }: {
        where: { id?: string; members?: { some?: { userId?: string } } };
      }) => {
        const list = where.id ? listsById.get(where.id) ?? null : null;

        if (!list) {
          return null;
        }

        const userId = where.members?.some?.userId;
        if (userId && !list.memberIds.has(userId)) {
          return null;
        }

        return list;
      }
    },
    listItem: {
      findMany: async ({
        where,
        orderBy,
        take
      }: {
        where?: { listId?: string };
        orderBy?: { sortOrder?: 'asc' | 'desc' };
        take?: number;
      }) => {
        const listId = where?.listId;
        let items = [...itemsById.values()].filter((item): item is TestItem => Boolean(item && (!listId || item.listId === listId)));

        if (orderBy?.sortOrder === 'asc') {
          items = items.sort((left, right) => left.sortOrder - right.sortOrder);
        } else if (orderBy?.sortOrder === 'desc') {
          items = items.sort((left, right) => right.sortOrder - left.sortOrder);
        }

        return take ? items.slice(0, take) : items;
      },
      findFirst: async ({ where }: { where: { id?: string; listId?: string } }) => {
        const item = where.id ? itemsById.get(where.id) ?? null : null;

        if (!item) {
          return null;
        }

        if (where.listId && item.listId !== where.listId) {
          return null;
        }

        return item;
      },
      create: async ({
        data
      }: {
        data: {
          listId: string;
          name: string;
          quantity: number;
          comment?: string | null;
          isChecked: boolean;
          iconKey: string;
          sortOrder: number;
          createdByUserId: string;
        };
      }) => {
        const now = new Date('2026-03-30T10:00:00.000Z');
        const item = buildItem({
          id: `item_${itemsById.size + 1}`,
          listId: data.listId,
          name: data.name,
          quantity: data.quantity,
          comment: data.comment ?? null,
          isChecked: data.isChecked,
          iconKey: data.iconKey,
          sortOrder: data.sortOrder,
          createdByUserId: data.createdByUserId,
          createdAt: now,
          updatedAt: now
        });

        itemsById.set(item.id, item);
        return item;
      },
      update: async ({
      where,
      data
    }: {
      where: { id: string };
      data: { name?: string; quantity?: number; comment?: string | null; isChecked?: boolean; iconKey?: string };
    }) => {
        const item = itemsById.get(where.id);

        if (!item) {
          throw new Error('Item not found');
        }

        const updatedItem = {
          ...item,
          name: data.name ?? item.name,
          quantity: data.quantity === undefined ? item.quantity : data.quantity,
          comment: data.comment === undefined ? item.comment : data.comment,
          isChecked: data.isChecked ?? item.isChecked,
          iconKey: data.iconKey ?? item.iconKey,
          updatedAt: new Date('2026-03-30T10:00:00.000Z')
        };

        itemsById.set(where.id, updatedItem);
        return updatedItem;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const item = itemsById.get(where.id);

        if (!item) {
          throw new Error('Item not found');
        }

        itemsById.delete(where.id);
        return item;
      }
    }
  };

  await app.register(sensible);
  await app.register(createItemRoutes({ prisma: prismaMock as never }));
  await app.ready();
  return app;
}

function buildSessionToken(userId: string) {
  const rawToken = `session-${userId}`;

  const session: TestSession = {
    id: `sess-${userId}`,
    userId,
    tokenHash: hashSecret(rawToken),
    expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
    revokedAt: null,
    lastUsedAt: new Date('2026-04-01T00:00:00.000Z'),
    createdAt: new Date('2026-04-01T00:00:00.000Z'),
    updatedAt: new Date('2026-04-01T00:00:00.000Z')
  };

  return { rawToken, session };
}

test('GET /items/suggestions returns ranked shared suggestions', async () => {
  const user = buildUser();
  const suggestions = new Map<string, TestSuggestion | undefined>([
    [
      'suggestion_1',
      buildSuggestion({
        id: 'suggestion_1',
        name: 'Milk',
        iconKey: 'eggs',
        usageCount: 10
      })
    ],
    ['suggestion_2', buildSuggestion({ id: 'suggestion_2', name: 'Batteries', usageCount: 2 })]
  ]);
  const { rawToken, session } = buildSessionToken(user.id);
  const app = await buildApp(new Map([[user.id, user]]), new Map(), new Map(), suggestions, [session]);

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/items/suggestions',
      headers: { authorization: `Bearer ${rawToken}` }
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().items.map((item: { name: string }) => item.name), ['Milk', 'Batteries']);
    assert.equal(response.json().items[0].iconKey, 'eggs');
  } finally {
    await app.close();
  }
});

test('DELETE /items/suggestions/:suggestionId removes the shared suggestion', async () => {
  const user = buildUser();
  const suggestions = new Map<string, TestSuggestion | undefined>([
    ['suggestion_1', buildSuggestion({ id: 'suggestion_1' })]
  ]);
  const { rawToken, session } = buildSessionToken(user.id);
  const app = await buildApp(new Map([[user.id, user]]), new Map(), new Map(), suggestions, [session]);

  try {
    const response = await app.inject({
      method: 'DELETE',
      url: '/items/suggestions/suggestion_1',
      headers: { authorization: `Bearer ${rawToken}` }
    });

    assert.equal(response.statusCode, 204);
    assert.equal(suggestions.size, 0);
  } finally {
    await app.close();
  }
});

test('DELETE /items/suggestions/:suggestionId returns 404 for a missing shared suggestion', async () => {
  const user = buildUser({ id: 'user_1' });
  const { rawToken, session } = buildSessionToken(user.id);
  const app = await buildApp(new Map([[user.id, user]]), new Map(), new Map(), new Map(), [session]);

  try {
    const response = await app.inject({
      method: 'DELETE',
      url: '/items/suggestions/suggestion_1',
      headers: { authorization: `Bearer ${rawToken}` }
    });

    assert.equal(response.statusCode, 404);
  } finally {
    await app.close();
  }
});

test('GET /lists/:listId/items returns items visible to the user ordered by sortOrder', async () => {
  const user = buildUser();
  const list = buildList({ memberIds: new Set([user.id]) });
  const items = new Map<string, TestItem | undefined>([
    ['item_1', buildItem({ id: 'item_1', listId: list.id, name: 'Bread', sortOrder: 2, createdByUserId: user.id })],
    ['item_2', buildItem({ id: 'item_2', listId: list.id, name: 'Butter', sortOrder: 1, createdByUserId: user.id })]
  ]);
  const { rawToken, session } = buildSessionToken(user.id);
  const app = await buildApp(new Map([[user.id, user]]), new Map([[list.id, list]]), items, new Map(), [session]);

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/lists/${list.id}/items`,
      headers: { authorization: `Bearer ${rawToken}` }
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().items.map((item: { name: string }) => item.name), ['Butter', 'Bread']);
  } finally {
    await app.close();
  }
});

test('POST /lists/:listId/items creates a new item for a visible list', async () => {
  const user = buildUser();
  const list = buildList({ memberIds: new Set([user.id]) });
  const items = new Map<string, TestItem | undefined>([
    ['item_1', buildItem({ id: 'item_1', listId: list.id, sortOrder: 0, createdByUserId: user.id })]
  ]);
  const { rawToken, session } = buildSessionToken(user.id);
  const suggestions = new Map<string, TestSuggestion | undefined>();
  const app = await buildApp(new Map([[user.id, user]]), new Map([[list.id, list]]), items, suggestions, [session]);

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/lists/${list.id}/items`,
      headers: { authorization: `Bearer ${rawToken}` },
      payload: { name: '  Apples  ', quantity: 2, comment: ' kg ', iconKey: 'bread' }
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.json().item.name, 'Apples');
    assert.equal(response.json().item.quantity, 2);
    assert.equal(response.json().item.comment, 'kg');
    assert.equal(response.json().item.iconKey, 'bread');
    assert.equal(items.size, 2);
    assert.equal([...suggestions.values()][0]?.usageCount, 2);
    assert.equal([...suggestions.values()][0]?.iconKey, 'bread');
  } finally {
    await app.close();
  }
});

test('PATCH /lists/:listId/items/:itemId updates an item', async () => {
  const user = buildUser();
  const list = buildList({ memberIds: new Set([user.id]) });
  const item = buildItem({ id: 'item_1', listId: list.id, name: 'Milk', quantity: 1, comment: '2%', isChecked: false, createdByUserId: user.id });
  const { rawToken, session } = buildSessionToken(user.id);
  const suggestions = new Map<string, TestSuggestion | undefined>([
    ['suggestion_1', buildSuggestion({ id: 'suggestion_1', name: 'Milk', comment: '2%', normalizedComment: '2%', usageCount: 4 })]
  ]);
  const app = await buildApp(
    new Map([[user.id, user]]),
    new Map([[list.id, list]]),
    new Map([[item.id, item]]),
    suggestions,
    [session]
  );

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/lists/${list.id}/items/${item.id}`,
      headers: { authorization: `Bearer ${rawToken}` },
      payload: { iconKey: 'beer' }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().item.iconKey, 'beer');
    assert.equal(suggestions.get('suggestion_1')?.iconKey, 'beer');
  } finally {
    await app.close();
  }
});

test('PATCH /lists/:listId/items/:itemId updates an item icon', async () => {
  const user = buildUser();
  const list = buildList({ memberIds: new Set([user.id]) });
  const item = buildItem({
    id: 'item_1',
    listId: list.id,
    name: 'Milk',
    quantity: 1,
    comment: '2%',
    isChecked: false,
    iconKey: 'default',
    createdByUserId: user.id
  });
  const { rawToken, session } = buildSessionToken(user.id);
  const app = await buildApp(
    new Map([[user.id, user]]),
    new Map([[list.id, list]]),
    new Map([[item.id, item]]),
    new Map(),
    [session]
  );

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/lists/${list.id}/items/${item.id}`,
      headers: { authorization: `Bearer ${rawToken}` },
      payload: { iconKey: 'bread' }
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().item.iconKey, 'bread');
  } finally {
    await app.close();
  }
});

test('shared suggestions are visible across different users on the same backend', async () => {
  const firstUser = buildUser({ id: 'user_1', email: 'first@example.com' });
  const secondUser = buildUser({ id: 'user_2', email: 'second@example.com', displayName: 'Second User' });
  const suggestions = new Map<string, TestSuggestion | undefined>([
    [
      'suggestion_1',
      buildSuggestion({
        id: 'suggestion_1',
        name: 'Tomatoes',
        iconKey: 'vegetables',
        usageCount: 7
      })
    ]
  ]);
  const firstSession = buildSessionToken(firstUser.id);
  const secondSession = buildSessionToken(secondUser.id);
  const app = await buildApp(
    new Map([
      [firstUser.id, firstUser],
      [secondUser.id, secondUser]
    ]),
    new Map(),
    new Map(),
    suggestions,
    [firstSession.session, secondSession.session]
  );

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/items/suggestions',
      headers: { authorization: `Bearer ${secondSession.rawToken}` }
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json().items.map((item: { name: string }) => item.name), ['Tomatoes']);
    assert.equal(response.json().items[0].iconKey, 'vegetables');
  } finally {
    await app.close();
  }
});

test('DELETE /lists/:listId/items/:itemId removes the item', async () => {
  const user = buildUser();
  const list = buildList({ memberIds: new Set([user.id]) });
  const item = buildItem({ id: 'item_1', listId: list.id, createdByUserId: user.id });
  const { rawToken, session } = buildSessionToken(user.id);
  const items = new Map<string, TestItem | undefined>([[item.id, item]]);
  const app = await buildApp(new Map([[user.id, user]]), new Map([[list.id, list]]), items, new Map(), [session]);

  try {
    const response = await app.inject({
      method: 'DELETE',
      url: `/lists/${list.id}/items/${item.id}`,
      headers: { authorization: `Bearer ${rawToken}` }
    });

    assert.equal(response.statusCode, 204);
    assert.equal(items.size, 0);
  } finally {
    await app.close();
  }
});

test('GET /lists/:listId/items returns 404 for a list the user cannot access', async () => {
  const user = buildUser();
  const list = buildList({ ownerUserId: 'user_2', memberIds: new Set(['user_2']) });
  const { rawToken, session } = buildSessionToken(user.id);
  const app = await buildApp(new Map([[user.id, user]]), new Map([[list.id, list]]), new Map(), new Map(), [session]);

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/lists/${list.id}/items`,
      headers: { authorization: `Bearer ${rawToken}` }
    });

    assert.equal(response.statusCode, 404);
  } finally {
    await app.close();
  }
});
