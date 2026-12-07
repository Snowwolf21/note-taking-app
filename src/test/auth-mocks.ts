import { vi } from 'vitest';

/**
 * Stand-ins for the database and the cookie store, shared by the auth test files. Each file installs them with
 *   vi.mock('@/lib/db', async () => ({ db: (await import('@/test/auth-mocks')).mockDb }));
 *   vi.mock('next/headers', async () => ({ cookies: (await import('@/test/auth-mocks')).mockCookieStore }));
 */

export const mockCookieMap = new Map<string, string>();

export const mockCookies = {
  get: vi.fn((name: string) => {
    const val = mockCookieMap.get(name);
    return val !== undefined ? { name, value: val } : undefined;
  }),
  set: vi.fn((name: string, value: string) => {
    mockCookieMap.set(name, value);
  }),
};

export const mockCookieStore = vi.fn(() => Promise.resolve(mockCookies));

const tables = {
  authSession: {
    create: vi.fn().mockResolvedValue({ id: 'test-session-id' }),
    delete: vi.fn().mockResolvedValue({}),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    findUnique: vi.fn(),
    update: vi.fn().mockResolvedValue({}),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  },
  usedRefreshToken: {
    create: vi.fn().mockResolvedValue({}),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    findUnique: vi.fn(),
  },
};

export const mockDb = { ...tables, $transaction: vi.fn((run: (tx: typeof tables) => unknown) => run(tables)) };
