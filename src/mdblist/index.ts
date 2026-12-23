import {
  authenticatedFetch,
  getAuthService,
  MDBLIST_API_BASE_URL,
} from '../auth';
import { browser } from '../shared/browser';
import type { MediaLookupResult } from '../shared/types';
import {
  createMediaLookupCache,
  type ExtendedMediaLookupCache,
} from './cache';
import { createMdblistClient, type MdblistClient } from './client';
import {
  createMediaCoordinator,
  type MediaCoordinator,
} from './coordinator';
import { createMdblistSearch, type MdblistSearchService } from './search';
import {
  createLastActivitiesCache,
  createWatchedSnapshotStore,
  createWatchlistSnapshotStore,
  type LastActivitiesCache,
  type WatchedSnapshotStore,
  type WatchlistSnapshotStore,
} from './snapshot';

let defaultClient: MdblistClient | null = null;
let defaultSearch: MdblistSearchService | null = null;
let defaultLastActivitiesCache: LastActivitiesCache | null = null;
let defaultWatchlistStore: WatchlistSnapshotStore | null = null;
let defaultWatchedStore: WatchedSnapshotStore | null = null;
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

export function getLastActivitiesCache(): LastActivitiesCache {
  if (!defaultLastActivitiesCache) {
    defaultLastActivitiesCache = createLastActivitiesCache({
      fetchFn: authenticatedFetch,
      baseUrl: MDBLIST_API_BASE_URL,
    });
  }
  return defaultLastActivitiesCache;
}

export function getWatchlistSnapshotStore(): WatchlistSnapshotStore {
  if (!defaultWatchlistStore) {
    defaultWatchlistStore = createWatchlistSnapshotStore({
      storage: browser.storage.local,
      fetchFn: authenticatedFetch,
      baseUrl: MDBLIST_API_BASE_URL,
      fetchLastActivities: (opts) => getLastActivitiesCache().fetch(opts),
    });
  }
  return defaultWatchlistStore;
}

export function getWatchedSnapshotStore(): WatchedSnapshotStore {
  if (!defaultWatchedStore) {
    defaultWatchedStore = createWatchedSnapshotStore({
      storage: browser.storage.local,
      fetchFn: authenticatedFetch,
      baseUrl: MDBLIST_API_BASE_URL,
      fetchLastActivities: (opts) => getLastActivitiesCache().fetch(opts),
    });
  }
  return defaultWatchedStore;
}

export function getMediaLookupCache(): ExtendedMediaLookupCache {
  if (!defaultLookupCache) {
    defaultLookupCache = createMediaLookupCache({
      storage: browser.storage.local,
    });
  }
  return defaultLookupCache;
}

export function getMdblistSearch(): MdblistSearchService {
  if (!defaultSearch) {
    defaultSearch = createMdblistSearch({
      fetchFn: authenticatedFetch,
      baseUrl: MDBLIST_API_BASE_URL,
      watchlistStore: getWatchlistSnapshotStore(),
      watchedStore: getWatchedSnapshotStore(),
    });
  }
  return defaultSearch;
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
      watchedStore: getWatchedSnapshotStore(),
      cache: getMediaLookupCache(),
      fallbackSearch: (input) => getMdblistSearch().fallbackSearch(input),
    });
  }
  return defaultCoordinator;
}

export async function searchMedia(input: {
  query: string;
  year?: number;
}): Promise<MediaLookupResult> {
  const status = await getAuthService().getStatus();
  if (status.state !== 'signed_in') {
    return { status: 'unauthenticated' };
  }
  return getMdblistSearch().searchManual(input.query, input.year);
}

export {
  buildCacheKey,
  createMediaLookupCache,
  DEFAULT_LOOKUP_CACHE_MAX_ENTRIES,
  DEFAULT_LOOKUP_CACHE_TTL_MS,
  LOOKUP_CACHE_STORAGE_KEY,
  toCacheableLookupResult,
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
  createMdblistSearch,
  DEFAULT_SEARCH_LIMIT,
  isHighConfidenceMatch,
  normalizeTitleForMatch,
  type CreateMdblistSearchOptions,
  type MdblistSearchService,
} from './search';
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
  createLastActivitiesCache,
  createWatchedSnapshotStore,
  createWatchlistSnapshotStore,
  LAST_ACTIVITIES_CACHE_TTL_MS,
  MAX_WATCHLIST_PAGES,
  toWatchedKey,
  toWatchlistKey,
  WATCHED_SNAPSHOT_STORAGE_KEY,
  WATCHLIST_PAGE_LIMIT,
  WATCHLIST_SNAPSHOT_STORAGE_KEY,
  WATCHLIST_STALE_AFTER_MS,
  type CreateLastActivitiesCacheOptions,
  type CreateWatchedSnapshotStoreOptions,
  type CreateWatchlistSnapshotStoreOptions,
  type LastActivitiesCache,
  type LastActivitiesData,
  type LastActivitiesFetcher,
  type WatchedSnapshotData,
  type WatchedSnapshotStore,
  type WatchedSyncResult,
  type WatchlistSnapshotData,
  type WatchlistSnapshotStore,
  type WatchlistSyncResult,
} from './snapshot';
export {
  CACHE_STORAGE_PREFIX,
  MdblistApiError,
  WATCHED_STORAGE_PREFIX,
  WATCHLIST_STORAGE_PREFIX,
  type FallbackSearchHandler,
  type FetchFn,
  type MdblistApiErrorOptions,
  type MediaLookupCache,
  type NormalizedItemResult,
  type NormalizedLookupOutcome,
  type WatchedMembershipStore,
  type WatchlistMembershipStore,
} from './types';
