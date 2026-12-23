import {
  authenticatedFetch,
  getAuthService,
  MDBLIST_API_BASE_URL,
} from '../auth';
import { browser } from '../shared/browser';
import {
  createMediaLookupCache,
  type ExtendedMediaLookupCache,
} from './cache';
import { createMdblistClient, type MdblistClient } from './client';
import {
  createMediaCoordinator,
  type MediaCoordinator,
} from './coordinator';
import {
  createWatchlistSnapshotStore,
  type WatchlistSnapshotStore,
} from './snapshot';

let defaultClient: MdblistClient | null = null;
let defaultWatchlistStore: WatchlistSnapshotStore | null = null;
let defaultLookupCache: ExtendedMediaLookupCache | null = null;
let defaultCoordinator: MediaCoordinator | null = null;

export function getMdblistClient(): MdblistClient {
  if (!defaultClient) {
    defaultClient = createMdblistClient({
      fetchFn: authenticatedFetch,
      baseUrl: MDBLIST_API_BASE_URL,
    });
  }
  return defaultClient;
}

export function getWatchlistSnapshotStore(): WatchlistSnapshotStore {
  if (!defaultWatchlistStore) {
    defaultWatchlistStore = createWatchlistSnapshotStore({
      storage: browser.storage.local,
      fetchFn: authenticatedFetch,
      baseUrl: MDBLIST_API_BASE_URL,
    });
  }
  return defaultWatchlistStore;
}

export function getMediaLookupCache(): ExtendedMediaLookupCache {
  if (!defaultLookupCache) {
    defaultLookupCache = createMediaLookupCache({
      storage: browser.storage.local,
    });
  }
  return defaultLookupCache;
}

export function getMediaCoordinator(): MediaCoordinator {
  if (!defaultCoordinator) {
    defaultCoordinator = createMediaCoordinator({
      isSignedIn: async () => {
        const status = await getAuthService().getStatus();
        return status.state === 'signed_in';
      },
      client: getMdblistClient(),
      watchlistStore: getWatchlistSnapshotStore(),
      cache: getMediaLookupCache(),
    });
  }
  return defaultCoordinator;
}

export {
  buildCacheKey,
  createMediaLookupCache,
  DEFAULT_LOOKUP_CACHE_MAX_ENTRIES,
  DEFAULT_LOOKUP_CACHE_TTL_MS,
  LOOKUP_CACHE_STORAGE_KEY,
  type CreateMediaLookupCacheOptions,
  type ExtendedMediaLookupCache,
} from './cache';
export {
  createMdblistClient,
  DEFAULT_MDBLIST_API_BASE_URL,
  type CreateMdblistClientOptions,
  type MdblistClient,
} from './client';
export {
  createMediaCoordinator,
  type MediaCoordinator,
  type MediaCoordinatorOptions,
} from './coordinator';
export {
  classifyRateLimitScope,
  formatRateLimitMessage,
  formatRetryWait,
  isMdblistApiError,
  parseMdblistHttpError,
  parseRetryAfterSeconds,
  toMdblistErrorPayload,
} from './errors';
export {
  isUnsupportedMediaType,
  normalizeImdbItem,
  normalizeMediaType,
  normalizeSearchItem,
  normalizeSearchResponse,
} from './normalize';
export {
  createWatchlistSnapshotStore,
  MAX_WATCHLIST_PAGES,
  toWatchlistKey,
  WATCHLIST_PAGE_LIMIT,
  WATCHLIST_SNAPSHOT_STORAGE_KEY,
  WATCHLIST_STALE_AFTER_MS,
  type CreateWatchlistSnapshotStoreOptions,
  type WatchlistSnapshotData,
  type WatchlistSnapshotStore,
  type WatchlistSyncResult,
} from './snapshot';
export {
  CACHE_STORAGE_PREFIX,
  MdblistApiError,
  WATCHLIST_STORAGE_PREFIX,
  type FallbackSearchHandler,
  type FetchFn,
  type MdblistApiErrorOptions,
  type MediaLookupCache,
  type NormalizedItemResult,
  type NormalizedLookupOutcome,
  type WatchlistMembershipStore,
} from './types';
