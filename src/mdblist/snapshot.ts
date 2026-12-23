import type { StorageAreaLike } from '../auth/types';
import type { MdblistErrorPayload, MediaCandidate } from '../shared/types';
import { DEFAULT_MDBLIST_API_BASE_URL } from './client';
import { parseMdblistHttpError, toMdblistErrorPayload } from './errors';
import {
  WATCHED_STORAGE_PREFIX,
  WATCHLIST_STORAGE_PREFIX,
  type FetchFn,
  type WatchedMembershipStore,
  type WatchlistMembershipStore,
} from './types';

export const WATCHLIST_SNAPSHOT_STORAGE_KEY = `${WATCHLIST_STORAGE_PREFIX}snapshot_v1`;
export const WATCHED_SNAPSHOT_STORAGE_KEY = `${WATCHED_STORAGE_PREFIX}snapshot_v1`;
export const WATCHLIST_STALE_AFTER_MS = 30 * 60 * 1000;
export const WATCHLIST_PAGE_LIMIT = 1000;
export const MAX_WATCHLIST_PAGES = 50;
export const LAST_ACTIVITIES_CACHE_TTL_MS = 60 * 1000;

export interface LastActivitiesData {
  watchlistedAt: string | null;
  watchedAt: string | null;
}

export type LastActivitiesFetcher = (options?: {
  force?: boolean;
}) => Promise<LastActivitiesData>;

export interface LastActivitiesCache {
  fetch: LastActivitiesFetcher;
  clear(): void;
}

export interface CreateLastActivitiesCacheOptions {
  fetchFn: FetchFn;
  baseUrl?: string;
  now?: () => number;
  ttlMs?: number;
}

export interface WatchlistSnapshotData {
  ids: string[];
  watchlistedAt: string | null;
  lastCheckedAt: number;
  synced: boolean;
}

export interface WatchedSnapshotData {
  ids: string[];
  watchedAt: string | null;
  lastCheckedAt: number;
  synced: boolean;
}

export type WatchlistSyncResult =
  | { status: 'fresh' }
  | { status: 'up_to_date' }
  | { status: 'synced'; count: number }
  | { status: 'error'; error: MdblistErrorPayload };

export type WatchedSyncResult = WatchlistSyncResult;

export interface CreateWatchlistSnapshotStoreOptions {
  storage: StorageAreaLike;
  fetchFn: FetchFn;
  baseUrl?: string;
  now?: () => number;
  staleAfterMs?: number;
  pageLimit?: number;
  maxPages?: number;
  fetchLastActivities?: LastActivitiesFetcher;
}

export type CreateWatchedSnapshotStoreOptions = CreateWatchlistSnapshotStoreOptions;

export interface WatchlistSnapshotStore extends WatchlistMembershipStore {
  hasItem(candidate: MediaCandidate): Promise<boolean>;
  setItem(candidate: MediaCandidate, inWatchlist: boolean): Promise<void>;
  ensureSynced(): Promise<WatchlistSyncResult>;
  forceSync(): Promise<WatchlistSyncResult>;
  getSnapshot(): Promise<WatchlistSnapshotData | null>;
  clear(): Promise<void>;
}

export interface WatchedSnapshotStore extends WatchedMembershipStore {
  hasItem(candidate: MediaCandidate): Promise<boolean>;
  setItem(candidate: MediaCandidate, watched: boolean): Promise<void>;
  ensureSynced(): Promise<WatchedSyncResult>;
  forceSync(): Promise<WatchedSyncResult>;
  getSnapshot(): Promise<WatchedSnapshotData | null>;
  clear(): Promise<void>;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toPositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.trunc(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number.parseInt(trimmed, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
  }
  return null;
}

function toNonEmptyString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

export function toWatchlistKey(
  candidate: Pick<MediaCandidate, 'mediaType' | 'tmdbId'>,
): string | null {
  const tmdbId = toPositiveInt(candidate.tmdbId);
  if (tmdbId === null) {
    return null;
  }
  return `${candidate.mediaType}:${tmdbId}`;
}

export const toWatchedKey = toWatchlistKey;

function extractTmdbIdFromItem(
  item: unknown,
  mediaType: 'movie' | 'show',
): number | null {
  if (!isRecord(item)) {
    return toPositiveInt(item);
  }
  const nested = isRecord(item[mediaType]) ? item[mediaType] : null;
  const rawTmdb =
    item.tmdb ??
    (isRecord(item.ids) ? item.ids.tmdb : undefined) ??
    (nested
      ? (nested.tmdb ?? (isRecord(nested.ids) ? nested.ids.tmdb : undefined))
      : undefined);
  return toPositiveInt(rawTmdb);
}

function extractBucketIds(
  bucket: unknown,
  mediaType: 'movie' | 'show',
  target: Set<string>,
): void {
  if (!Array.isArray(bucket)) {
    return;
  }
  for (const item of bucket) {
    const tmdbId = extractTmdbIdFromItem(item, mediaType);
    if (tmdbId !== null) {
      target.add(`${mediaType}:${tmdbId}`);
    }
  }
}

async function fetchLastActivitiesFromApi(
  fetchFn: FetchFn,
  baseUrl: string,
  now: () => number,
): Promise<LastActivitiesData> {
  const response = await fetchFn(`${baseUrl}/sync/last_activities`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw await parseMdblistHttpError(response, undefined, now());
  }

  const data: unknown = await response.json();
  if (!isRecord(data)) {
    return { watchlistedAt: null, watchedAt: null };
  }
  return {
    watchlistedAt: toNonEmptyString(data.watchlisted_at),
    watchedAt: toNonEmptyString(data.watched_at),
  };
}

/**
 * Lightweight in-memory single-flight + short-TTL cache for `/sync/last_activities`
 * so watchlist and watched snapshot stores share one check instead of two.
 */
export function createLastActivitiesCache(
  options: CreateLastActivitiesCacheOptions,
): LastActivitiesCache {
  const {
    fetchFn,
    now = Date.now,
    ttlMs = LAST_ACTIVITIES_CACHE_TTL_MS,
  } = options;
  const baseUrl = normalizeBaseUrl(
    options.baseUrl ?? DEFAULT_MDBLIST_API_BASE_URL,
  );

  let cached: { data: LastActivitiesData; fetchedAt: number } | null = null;
  let inFlight: Promise<LastActivitiesData> | null = null;
  let generation = 0;

  async function fetch(fetchOptions?: {
    force?: boolean;
  }): Promise<LastActivitiesData> {
    const force = fetchOptions?.force === true;
    const currentTime = now();
    if (!force && cached && currentTime - cached.fetchedAt < ttlMs) {
      return cached.data;
    }
    if (inFlight) {
      return inFlight;
    }

    const startGeneration = generation;
    const promise = fetchLastActivitiesFromApi(fetchFn, baseUrl, now)
      .then((data) => {
        if (generation === startGeneration) {
          cached = { data, fetchedAt: now() };
        }
        return data;
      })
      .finally(() => {
        if (inFlight === promise) {
          inFlight = null;
        }
      });

    inFlight = promise;
    return promise;
  }

  function clear(): void {
    generation += 1;
    cached = null;
    inFlight = null;
  }

  return { fetch, clear };
}

interface InternalSnapshotData {
  ids: string[];
  activityAt: string | null;
  lastCheckedAt: number;
  synced: boolean;
}

interface SyncSnapshotConfig {
  storageKey: string;
  endpointPath: string;
  activityField: 'watchlistedAt' | 'watchedAt';
  resetMessage: string;
  options: CreateWatchlistSnapshotStoreOptions;
}

function createSyncSnapshotStore(config: SyncSnapshotConfig) {
  const { storageKey, endpointPath, activityField, resetMessage, options } = config;
  const {
    storage,
    fetchFn,
    now = Date.now,
    staleAfterMs = WATCHLIST_STALE_AFTER_MS,
    pageLimit = WATCHLIST_PAGE_LIMIT,
    maxPages = MAX_WATCHLIST_PAGES,
    fetchLastActivities,
  } = options;
  const baseUrl = normalizeBaseUrl(
    options.baseUrl ?? DEFAULT_MDBLIST_API_BASE_URL,
  );

  let inFlightSync: Promise<WatchlistSyncResult> | null = null;
  let clearGeneration = 0;

  async function readSnapshot(): Promise<InternalSnapshotData | null> {
    const raw = await storage.get(storageKey);
    const value = raw[storageKey];
    if (!isRecord(value)) {
      return null;
    }
    if (!Array.isArray(value.ids) || !value.ids.every((id) => typeof id === 'string')) {
      return null;
    }
    const rawActivity = value[activityField];
    if (rawActivity !== null && typeof rawActivity !== 'string') {
      return null;
    }
    if (typeof value.lastCheckedAt !== 'number' || !Number.isFinite(value.lastCheckedAt)) {
      return null;
    }
    if (value.synced !== undefined && typeof value.synced !== 'boolean') {
      return null;
    }
    return {
      ids: [...value.ids],
      activityAt: rawActivity,
      lastCheckedAt: value.lastCheckedAt,
      synced: value.synced ?? value.lastCheckedAt > 0,
    };
  }

  async function writeSnapshot(snapshot: InternalSnapshotData): Promise<void> {
    await storage.set({
      [storageKey]: {
        ids: snapshot.ids,
        [activityField]: snapshot.activityAt,
        lastCheckedAt: snapshot.lastCheckedAt,
        synced: snapshot.synced,
      },
    });
  }

  async function fetchActivityAt(force: boolean): Promise<string | null> {
    const activities = fetchLastActivities
      ? await fetchLastActivities({ force })
      : await fetchLastActivitiesFromApi(fetchFn, baseUrl, now);
    return activities[activityField];
  }

  async function fetchAllIds(): Promise<string[]> {
    const idSet = new Set<string>();
    const seenCursors = new Set<string>();
    let cursor: string | null = null;

    for (let page = 0; page < maxPages; page += 1) {
      const params = new URLSearchParams({
        extended: 'ids_only',
        limit: String(pageLimit),
      });
      if (cursor !== null) {
        params.set('cursor', cursor);
      }

      const response = await fetchFn(
        `${baseUrl}${endpointPath}?${params.toString()}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
          },
        },
      );

      if (!response.ok) {
        throw await parseMdblistHttpError(response, undefined, now());
      }

      const data: unknown = await response.json();
      if (!isRecord(data)) {
        break;
      }

      extractBucketIds(data.movies, 'movie', idSet);
      extractBucketIds(data.shows, 'show', idSet);

      const headerHasMore =
        response.headers.get('X-Has-More')?.trim().toLowerCase() === 'true';
      const pagination = isRecord(data.pagination) ? data.pagination : null;
      const bodyHasMore = pagination?.has_more === true;
      const nextCursor =
        toNonEmptyString(pagination?.next_cursor) ??
        toNonEmptyString(response.headers.get('X-Next-Cursor'));

      if ((!headerHasMore && !bodyHasMore) || nextCursor === null) {
        break;
      }
      if (seenCursors.has(nextCursor)) {
        break;
      }
      seenCursors.add(nextCursor);
      cursor = nextCursor;
    }

    return [...idSet];
  }

  async function runSync(force: boolean): Promise<WatchlistSyncResult> {
    const startGeneration = clearGeneration;
    try {
      const existing = await readSnapshot();
      const currentTime = now();

      if (
        !force &&
        existing &&
        existing.synced &&
        currentTime - existing.lastCheckedAt < staleAfterMs
      ) {
        return { status: 'fresh' };
      }

      const remoteActivityAt = await fetchActivityAt(force);

      if (startGeneration !== clearGeneration) {
        return { status: 'error', error: { kind: 'http', message: resetMessage } };
      }

      const unchanged =
        !force &&
        existing !== null &&
        existing.synced &&
        remoteActivityAt === existing.activityAt;

      if (unchanged && existing) {
        await writeSnapshot({
          ...existing,
          lastCheckedAt: now(),
        });
        return { status: 'up_to_date' };
      }

      const ids = await fetchAllIds();

      if (startGeneration !== clearGeneration) {
        return { status: 'error', error: { kind: 'http', message: resetMessage } };
      }

      await writeSnapshot({
        ids,
        activityAt: remoteActivityAt,
        lastCheckedAt: now(),
        synced: true,
      });

      return { status: 'synced', count: ids.length };
    } catch (error) {
      return {
        status: 'error',
        error: toMdblistErrorPayload(error),
      };
    }
  }

  function startSync(force: boolean): Promise<WatchlistSyncResult> {
    if (inFlightSync) {
      return inFlightSync;
    }
    const promise = runSync(force).finally(() => {
      if (inFlightSync === promise) {
        inFlightSync = null;
      }
    });
    inFlightSync = promise;
    return promise;
  }

  async function ensureSynced(): Promise<WatchlistSyncResult> {
    return startSync(false);
  }

  async function forceSync(): Promise<WatchlistSyncResult> {
    return startSync(true);
  }

  async function hasItem(candidate: MediaCandidate): Promise<boolean> {
    const key = toWatchlistKey(candidate);
    if (!key) {
      return false;
    }
    await ensureSynced();
    const snapshot = await readSnapshot();
    if (!snapshot) {
      return false;
    }
    return snapshot.ids.includes(key);
  }

  async function setItem(
    candidate: MediaCandidate,
    present: boolean,
  ): Promise<void> {
    const key = toWatchlistKey(candidate);
    if (!key) {
      return;
    }
    const existing = await readSnapshot();
    const idSet = new Set<string>(existing?.ids ?? []);
    if (present) {
      idSet.add(key);
    } else {
      idSet.delete(key);
    }
    await writeSnapshot({
      ids: [...idSet],
      activityAt: existing?.activityAt ?? null,
      lastCheckedAt: existing?.lastCheckedAt ?? 0,
      synced: existing?.synced ?? false,
    });
  }

  async function clear(): Promise<void> {
    clearGeneration += 1;
    await storage.remove(storageKey);
  }

  return {
    hasItem,
    setItem,
    ensureSynced,
    forceSync,
    readSnapshot,
    clear,
  };
}

export function createWatchlistSnapshotStore(
  options: CreateWatchlistSnapshotStoreOptions,
): WatchlistSnapshotStore {
  const store = createSyncSnapshotStore({
    storageKey: WATCHLIST_SNAPSHOT_STORAGE_KEY,
    endpointPath: '/watchlist/items',
    activityField: 'watchlistedAt',
    resetMessage: 'Watchlist sync was reset.',
    options,
  });

  return {
    hasItem: store.hasItem,
    setItem: store.setItem,
    ensureSynced: store.ensureSynced,
    forceSync: store.forceSync,
    async getSnapshot(): Promise<WatchlistSnapshotData | null> {
      const snapshot = await store.readSnapshot();
      if (!snapshot) {
        return null;
      }
      return {
        ids: snapshot.ids,
        watchlistedAt: snapshot.activityAt,
        lastCheckedAt: snapshot.lastCheckedAt,
        synced: snapshot.synced,
      };
    },
    clear: store.clear,
  };
}

export function createWatchedSnapshotStore(
  options: CreateWatchedSnapshotStoreOptions,
): WatchedSnapshotStore {
  const store = createSyncSnapshotStore({
    storageKey: WATCHED_SNAPSHOT_STORAGE_KEY,
    endpointPath: '/sync/watched',
    activityField: 'watchedAt',
    resetMessage: 'Watched sync was reset.',
    options,
  });

  return {
    hasItem: store.hasItem,
    setItem: store.setItem,
    ensureSynced: store.ensureSynced,
    forceSync: store.forceSync,
    async getSnapshot(): Promise<WatchedSnapshotData | null> {
      const snapshot = await store.readSnapshot();
      if (!snapshot) {
        return null;
      }
      return {
        ids: snapshot.ids,
        watchedAt: snapshot.activityAt,
        lastCheckedAt: snapshot.lastCheckedAt,
        synced: snapshot.synced,
      };
    },
    clear: store.clear,
  };
}
