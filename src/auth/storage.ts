import type { RateLimitSnapshot, UserSummary } from '../shared/types';
import { CLEAR_ON_SIGN_OUT_PREFIXES, STORAGE_KEYS } from './config';
import type { StorageAreaLike, StoredTokens } from './types';

function isValidTokens(value: unknown): value is StoredTokens {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Partial<StoredTokens>;
  return (
    typeof record.accessToken === 'string' &&
    record.accessToken.length > 0 &&
    typeof record.expiresAt === 'number' &&
    Number.isFinite(record.expiresAt)
  );
}

function isValidRateLimit(value: unknown): value is RateLimitSnapshot {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Partial<RateLimitSnapshot>;
  return (
    typeof record.limit === 'number' &&
    Number.isFinite(record.limit) &&
    typeof record.remaining === 'number' &&
    Number.isFinite(record.remaining)
  );
}

function isValidUserSummary(value: unknown): value is UserSummary {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Partial<UserSummary>;
  return typeof record.username === 'string' && record.username.length > 0;
}

export async function getStoredTokens(
  storage: StorageAreaLike,
): Promise<StoredTokens | null> {
  const result = await storage.get(STORAGE_KEYS.tokens);
  const tokens = result[STORAGE_KEYS.tokens];
  return isValidTokens(tokens) ? tokens : null;
}

export async function setStoredTokens(
  storage: StorageAreaLike,
  tokens: StoredTokens,
): Promise<void> {
  await storage.set({ [STORAGE_KEYS.tokens]: tokens });
}

export async function getStoredUser(
  storage: StorageAreaLike,
): Promise<UserSummary | null> {
  const result = await storage.get(STORAGE_KEYS.user);
  const user = result[STORAGE_KEYS.user];
  return isValidUserSummary(user) ? user : null;
}

export async function setStoredUser(
  storage: StorageAreaLike,
  user: UserSummary,
): Promise<void> {
  await storage.set({ [STORAGE_KEYS.user]: user });
}

export async function getStoredRateLimit(
  storage: StorageAreaLike,
): Promise<RateLimitSnapshot | null> {
  const result = await storage.get(STORAGE_KEYS.rateLimit);
  const snapshot = result[STORAGE_KEYS.rateLimit];
  return isValidRateLimit(snapshot) ? snapshot : null;
}

export async function setStoredRateLimit(
  storage: StorageAreaLike,
  snapshot: RateLimitSnapshot,
): Promise<void> {
  await storage.set({ [STORAGE_KEYS.rateLimit]: snapshot });
}

export async function clearAuthStorage(storage: StorageAreaLike): Promise<void> {
  const all = await storage.get(null);
  const keysToRemove = new Set<string>([
    STORAGE_KEYS.tokens,
    STORAGE_KEYS.user,
    STORAGE_KEYS.rateLimit,
  ]);

  for (const key of Object.keys(all)) {
    if (CLEAR_ON_SIGN_OUT_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      keysToRemove.add(key);
    }
  }

  await storage.remove([...keysToRemove]);
}
