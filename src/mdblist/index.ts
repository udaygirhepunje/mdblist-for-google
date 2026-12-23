import {
  authenticatedFetch,
  getAuthService,
  MDBLIST_API_BASE_URL,
} from '../auth';
import type { MediaLookupResult } from '../shared/types';
import { createMdblistClient, type MdblistClient } from './client';
import {
  createMediaCoordinator,
  type MediaCoordinator,
} from './coordinator';
import { createMdblistSearch, type MdblistSearchService } from './search';

let defaultClient: MdblistClient | null = null;
let defaultSearch: MdblistSearchService | null = null;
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

export function getMdblistSearch(): MdblistSearchService {
  if (!defaultSearch) {
    defaultSearch = createMdblistSearch({
      fetchFn: authenticatedFetch,
      baseUrl: MDBLIST_API_BASE_URL,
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
