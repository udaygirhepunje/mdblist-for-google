import type { MediaCandidate, MediaLookupInput, MediaLookupResult } from '../shared/types';
import { DEFAULT_MDBLIST_API_BASE_URL } from './client';
import { parseMdblistHttpError, toMdblistErrorPayload } from './errors';
import { normalizeSearchResponse } from './normalize';
import type {
  FetchFn,
  WatchedMembershipStore,
  WatchlistMembershipStore,
} from './types';

export const DEFAULT_SEARCH_LIMIT = 10;

export interface CreateMdblistSearchOptions {
  fetchFn: FetchFn;
  baseUrl?: string;
  watchlistStore?: WatchlistMembershipStore;
  watchedStore?: WatchedMembershipStore;
  limit?: number;
}

export interface MdblistSearchService {
  searchCandidates(
    query: string,
    year?: number,
    limit?: number,
  ): Promise<MediaCandidate[]>;
  fallbackSearch(input: MediaLookupInput): Promise<MediaLookupResult>;
  searchManual(query: string, year?: number): Promise<MediaLookupResult>;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

/**
 * Normalizes a title for exact confidence comparison:
 * case-insensitive, strips apostrophes cleanly, replaces punctuation/symbols with spaces,
 * and collapses whitespace while preserving Unicode letters and numbers.
 */
export function normalizeTitleForMatch(title: string): string {
  return title
    .toLowerCase()
    .replace(/['\u2019`]/g, '')
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true when a single search candidate matches the normalized query title exactly
 * and (when query year is known) has a candidate year within ±1.
 */
export function isHighConfidenceMatch(
  candidate: MediaCandidate,
  query: string,
  year?: number,
): boolean {
  const normalizedQuery = normalizeTitleForMatch(query);
  if (normalizedQuery.length === 0) {
    return false;
  }

  const normalizedCandidate = normalizeTitleForMatch(candidate.title);
  if (normalizedCandidate !== normalizedQuery) {
    return false;
  }

  if (year !== undefined) {
    if (candidate.year === undefined) {
      return false;
    }
    return Math.abs(candidate.year - year) <= 1;
  }

  return true;
}

/**
 * Pure MDBList fallback & manual search module with injectable `fetchFn`.
 * Uses `GET /search/any?query={title}&year={year}&limit=10`, filters out
 * `episode` / `season` entries via `normalizeSearchResponse`, and performs
 * zero retry loops on HTTP errors or `429`.
 */
export function createMdblistSearch(
  options: CreateMdblistSearchOptions,
): MdblistSearchService {
  const baseUrl = normalizeBaseUrl(
    options.baseUrl ?? DEFAULT_MDBLIST_API_BASE_URL,
  );
  const defaultLimit = options.limit ?? DEFAULT_SEARCH_LIMIT;
  const { fetchFn, watchlistStore, watchedStore } = options;

  async function hydrateMembershipStatus(
    candidates: MediaCandidate[],
  ): Promise<MediaCandidate[]> {
    if ((!watchlistStore && !watchedStore) || candidates.length === 0) {
      return candidates;
    }
    return Promise.all(
      candidates.map(async (candidate) => {
        const [inWatchlist, watched] = await Promise.all([
          watchlistStore ? watchlistStore.hasItem(candidate) : Promise.resolve(undefined),
          watchedStore ? watchedStore.hasItem(candidate) : Promise.resolve(undefined),
        ]);
        return {
          ...candidate,
          ...(inWatchlist !== undefined ? { inWatchlist } : {}),
          ...(watched !== undefined ? { watched } : {}),
        };
      }),
    );
  }

  async function searchCandidates(
    rawQuery: string,
    year?: number,
    limit: number = defaultLimit,
  ): Promise<MediaCandidate[]> {
    const query = rawQuery.trim();
    if (query.length === 0) {
      return [];
    }

    const params = new URLSearchParams({ query });
    if (year !== undefined && Number.isFinite(year)) {
      params.set('year', String(Math.trunc(year)));
    }
    params.set('limit', String(limit));

    const url = `${baseUrl}/search/any?${params.toString()}`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (response.status === 404) {
      return [];
    }

    if (!response.ok) {
      throw await parseMdblistHttpError(response);
    }

    const data: unknown = await response.json();
    const normalized = normalizeSearchResponse(data);

    const candidates: MediaCandidate[] = [];
    for (const item of normalized) {
      if (item.kind === 'candidate') {
        candidates.push(item.candidate);
      }
    }

    return hydrateMembershipStatus(candidates);
  }

  async function fallbackSearch(
    input: MediaLookupInput,
  ): Promise<MediaLookupResult> {
    const query = input.title.trim();
    const year = input.year;

    try {
      const candidates = await searchCandidates(query, year, defaultLimit);

      if (candidates.length === 0) {
        return {
          status: 'not_found',
          query,
          ...(year !== undefined ? { year } : {}),
        };
      }

      const first = candidates[0];
      if (
        candidates.length === 1 &&
        first &&
        isHighConfidenceMatch(first, query, year)
      ) {
        const inWatchlist = Boolean(first.inWatchlist);
        return {
          status: 'resolved',
          candidate: {
            ...first,
            inWatchlist,
          },
          inWatchlist,
          source: 'search',
        };
      }

      return {
        status: 'ambiguous',
        candidates,
        query,
        ...(year !== undefined ? { year } : {}),
      };
    } catch (error) {
      return {
        status: 'error',
        error: toMdblistErrorPayload(error),
      };
    }
  }

  async function searchManual(
    rawQuery: string,
    year?: number,
  ): Promise<MediaLookupResult> {
    const query = rawQuery.trim();
    if (query.length === 0) {
      return {
        status: 'not_found',
        query: '',
        ...(year !== undefined ? { year } : {}),
      };
    }

    try {
      const candidates = await searchCandidates(query, year, defaultLimit);
      if (candidates.length === 0) {
        return {
          status: 'not_found',
          query,
          ...(year !== undefined ? { year } : {}),
        };
      }

      return {
        status: 'ambiguous',
        candidates,
        query,
        ...(year !== undefined ? { year } : {}),
      };
    } catch (error) {
      return {
        status: 'error',
        error: toMdblistErrorPayload(error),
      };
    }
  }

  return {
    searchCandidates,
    fallbackSearch,
    searchManual,
  };
}
