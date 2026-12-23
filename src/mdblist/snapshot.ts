import type { StorageAreaLike } from '../auth/types';
import type { MdblistErrorPayload, MediaCandidate } from '../shared/types';
import { DEFAULT_MDBLIST_API_BASE_URL } from './client';
import { parseMdblistHttpError, toMdblistErrorPayload } from './errors';
import {
  WATCHLIST_STORAGE_PREFIX,
  type FetchFn,
  type WatchlistMembershipStore,
} from './types';

export const WATCHLIST_SNAPSHOT_STORAGE_KEY = `${WATCHLIST_STORAGE_PREFIX}snapshot_v1`;
export const WATCHLIST_STALE_AFTER_MS = 30 * 60 * 1000;
export const WATCHLIST_PAGE_LIMIT = 1000;
export const MAX_WATCHLIST_PAGES = 50;

export interface WatchlistSnapshotData {
  ids: string[];
  watchlistedAt: string | null;
  lastCheckedAt: number;
  synced: boolean;
}

export type WatchlistSyncResult =
  | { status: 'fresh' }
  | { status: 'up_to_date' }
  | { status: 'synced'; count: number }
  | { status: 'error'; error: MdblistErrorPayload };

export interface CreateWatchlistSnapshotStoreOptions {
  storage: StorageAreaLike;
  fetchFn: FetchFn;
  baseUrl?: string;
  now?: () => number;
  staleAfterMs?: number;
  pageLimit?: number;
  maxPages?: number;
}

export interface WatchlistSnapshotStore extends WatchlistMembershipStore {
  hasItem(candidate: MediaCandidate): Promise<boolean>;
  setItem(candidate: MediaCandidate, inWatchlist: boolean): Promise<void>;
  ensureSynced(): Promise<WatchlistSyncResult>;
  forceSync(): Promise<WatchlistSyncResult>;
  getSnapshot(): Promise<WatchlistSnapshotData | null>;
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

function isValidSnapshot(value: unknown): value is WatchlistSnapshotData {
  if (!isRecord(value)) {
    return false;
  }
  if (!Array.isArray(value.ids) || !value.ids.every((id) => typeof id === 'string')) {
    return false;
  }
  if (value.watchlistedAt !== null && typeof value.watchlistedAt !== 'string') {
    return false;
  }
  if (typeof value.lastCheckedAt !== 'number' || !Number.isFinite(value.lastCheckedAt)) {
    return false;
  }
  if (value.synced !== undefined && typeof value.synced !== 'boolean') {
    return false;
  }
  return true;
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
    let rawTmdb: unknown;
    if (isRecord(item)) {
      rawTmdb = item.tmdb ?? (isRecord(item.ids) ? item.ids.tmdb : undefined);
    } else {
      rawTmdb = item;
    }
    const tmdbId = toPositiveInt(rawTmdb);
    if (tmdbId !== null) {
      target.add(`${mediaType}:${tmdbId}`);
    }
  }
}

export function createWatchlistSnapshotStore(
  options: CreateWatchlistSnapshotStoreOptions,
): WatchlistSnapshotStore {
  const {
    storage,
    fetchFn,
    now = Date.now,
    staleAfterMs = WATCHLIST_STALE_AFTER_MS,
    pageLimit = WATCHLIST_PAGE_LIMIT,
    maxPages = MAX_WATCHLIST_PAGES,
  } = options;
  const baseUrl = normalizeBaseUrl(
    options.baseUrl ?? DEFAULT_MDBLIST_API_BASE_URL,
  );

  let inFlightSync: Promise<WatchlistSyncResult> | null = null;
  let clearGeneration = 0;

  async function readSnapshot(): Promise<WatchlistSnapshotData | null> {
    const raw = await storage.get(WATCHLIST_SNAPSHOT_STORAGE_KEY);
    const value = raw[WATCHLIST_SNAPSHOT_STORAGE_KEY];
    if (!isValidSnapshot(value)) {
      return null;
    }
    return {
      ids: [...value.ids],
      watchlistedAt: value.watchlistedAt,
      lastCheckedAt: value.lastCheckedAt,
      synced: value.synced ?? value.lastCheckedAt > 0,
    };
  }

  async function writeSnapshot(snapshot: WatchlistSnapshotData): Promise<void> {
    await storage.set({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: snapshot,
    });
  }

  async function fetchWatchlistedAt(): Promise<string | null> {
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
      return null;
    }
    return toNonEmptyString(data.watchlisted_at);
  }

  async function fetchAllWatchlistIds(): Promise<string[]> {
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
        `${baseUrl}/watchlist/items?${params.toString()}`,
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
      const nextCursor = toNonEmptyString(pagination?.next_cursor);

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

      const remoteWatchlistedAt = await fetchWatchlistedAt();

      if (startGeneration !== clearGeneration) {
        return { status: 'error', error: { kind: 'http', message: 'Watchlist sync was reset.' } };
      }

      const unchanged =
        !force &&
        existing !== null &&
        existing.synced &&
        existing.watchlistedAt !== null &&
        remoteWatchlistedAt !== null &&
        remoteWatchlistedAt === existing.watchlistedAt;

      if (unchanged && existing) {
        await writeSnapshot({
          ...existing,
          lastCheckedAt: now(),
        });
        return { status: 'up_to_date' };
      }

      const ids = await fetchAllWatchlistIds();

      if (startGeneration !== clearGeneration) {
        return { status: 'error', error: { kind: 'http', message: 'Watchlist sync was reset.' } };
      }

      await writeSnapshot({
        ids,
        watchlistedAt: remoteWatchlistedAt,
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
    inWatchlist: boolean,
  ): Promise<void> {
    const key = toWatchlistKey(candidate);
    if (!key) {
      return;
    }
    const existing = await readSnapshot();
    const idSet = new Set<string>(existing?.ids ?? []);
    if (inWatchlist) {
      idSet.add(key);
    } else {
      idSet.delete(key);
    }
    await writeSnapshot({
      ids: [...idSet],
      watchlistedAt: existing?.watchlistedAt ?? null,
      lastCheckedAt: existing?.lastCheckedAt ?? 0,
      synced: existing?.synced ?? false,
    });
  }

  async function clear(): Promise<void> {
    clearGeneration += 1;
    await storage.remove(WATCHLIST_SNAPSHOT_STORAGE_KEY);
  }

  return {
    hasItem,
    setItem,
    ensureSynced,
    forceSync,
    getSnapshot: readSnapshot,
    clear,
  };
}
