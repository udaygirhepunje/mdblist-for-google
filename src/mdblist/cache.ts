import type { StorageAreaLike } from '../auth/types';
import type { MediaCandidate, MediaLookupResult } from '../shared/types';
import { CACHE_STORAGE_PREFIX, type MediaLookupCache } from './types';

export const LOOKUP_CACHE_STORAGE_KEY = `${CACHE_STORAGE_PREFIX}lookup_v1`;
export const DEFAULT_LOOKUP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_LOOKUP_CACHE_MAX_ENTRIES = 200;

interface CacheEntry {
  value: MediaLookupResult;
  expiresAt: number;
  accessedAt: number;
}

type CacheMap = Record<string, CacheEntry>;

export interface CreateMediaLookupCacheOptions {
  storage: StorageAreaLike;
  now?: () => number;
  ttlMs?: number;
  maxEntries?: number;
}

export interface ExtendedMediaLookupCache extends MediaLookupCache {
  clear(): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidCacheEntry(value: unknown): value is CacheEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.expiresAt === 'number' &&
    Number.isFinite(value.expiresAt) &&
    typeof value.accessedAt === 'number' &&
    Number.isFinite(value.accessedAt) &&
    isRecord(value.value) &&
    typeof value.value.status === 'string'
  );
}

function normalizeCacheMap(raw: unknown): CacheMap {
  if (!isRecord(raw)) {
    return {};
  }
  const map: CacheMap = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (isValidCacheEntry(entry)) {
      map[key] = entry;
    }
  }
  return map;
}

function pruneExpired(map: CacheMap, nowMs: number): boolean {
  let removed = false;
  for (const [key, entry] of Object.entries(map)) {
    if (entry.expiresAt <= nowMs) {
      delete map[key];
      removed = true;
    }
  }
  return removed;
}

function enforceMaxEntries(map: CacheMap, maxEntries: number): void {
  const entries = Object.entries(map);
  if (entries.length <= maxEntries) {
    return;
  }
  entries.sort((a, b) => {
    const accessedDiff = a[1].accessedAt - b[1].accessedAt;
    if (accessedDiff !== 0) {
      return accessedDiff;
    }
    return a[1].expiresAt - b[1].expiresAt;
  });
  const toRemove = entries.length - Math.max(0, maxEntries);
  for (let i = 0; i < toRemove; i += 1) {
    const item = entries[i];
    if (item) {
      delete map[item[0]];
    }
  }
}

export function buildCacheKey(parts: string[]): string {
  return parts.map((part) => part.trim().toLowerCase()).join(':');
}

function stripCandidateMutableFlags(candidate: MediaCandidate): MediaCandidate {
  const { inWatchlist: _inWatchlist, watched: _watched, ...rest } = candidate;
  return rest;
}

/**
 * Strips mutable `inWatchlist` and `watched` flags and excludes transient/non-cacheable
 * lookup results (`error`, `needs_search`, `unauthenticated`).
 */
export function toCacheableLookupResult(
  result: MediaLookupResult,
): MediaLookupResult | null {
  switch (result.status) {
    case 'resolved':
      return {
        status: 'resolved',
        candidate: stripCandidateMutableFlags(result.candidate),
        inWatchlist: false,
        source: result.source,
      };
    case 'ambiguous':
      return {
        ...result,
        candidates: result.candidates.map(stripCandidateMutableFlags),
      };
    case 'not_found':
    case 'unsupported_episode':
      return result;
    case 'error':
    case 'needs_search':
    case 'unauthenticated':
      return null;
  }
}

export function createMediaLookupCache(
  options: CreateMediaLookupCacheOptions,
): ExtendedMediaLookupCache {
  const {
    storage,
    now = Date.now,
    ttlMs = DEFAULT_LOOKUP_CACHE_TTL_MS,
    maxEntries = DEFAULT_LOOKUP_CACHE_MAX_ENTRIES,
  } = options;

  async function readMap(): Promise<CacheMap> {
    const raw = await storage.get(LOOKUP_CACHE_STORAGE_KEY);
    return normalizeCacheMap(raw[LOOKUP_CACHE_STORAGE_KEY]);
  }

  async function writeMap(map: CacheMap): Promise<void> {
    await storage.set({
      [LOOKUP_CACHE_STORAGE_KEY]: map,
    });
  }

  async function get(key: string): Promise<MediaLookupResult | null> {
    const map = await readMap();
    const nowMs = now();
    const entry = map[key];

    if (!entry) {
      return null;
    }

    if (entry.expiresAt <= nowMs) {
      pruneExpired(map, nowMs);
      await writeMap(map);
      return null;
    }

    return entry.value;
  }

  async function set(key: string, value: MediaLookupResult): Promise<void> {
    const cacheable = toCacheableLookupResult(value);
    if (!cacheable) {
      return;
    }

    const map = await readMap();
    const nowMs = now();

    pruneExpired(map, nowMs);
    map[key] = {
      value: cacheable,
      expiresAt: nowMs + ttlMs,
      accessedAt: nowMs,
    };
    enforceMaxEntries(map, maxEntries);

    await writeMap(map);
  }

  async function clear(): Promise<void> {
    await storage.remove(LOOKUP_CACHE_STORAGE_KEY);
  }

  return {
    get,
    set,
    clear,
  };
}
