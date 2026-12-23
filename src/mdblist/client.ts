import type {
  MediaCandidate,
  MediaType,
  MediaTypeHint,
  WatchedAction,
  WatchlistAction,
} from '../shared/types';
import { parseMdblistHttpError } from './errors';
import { normalizeImdbItem, normalizeSearchResponse } from './normalize';
import {
  MdblistApiError,
  type FetchFn,
  type NormalizedLookupOutcome,
} from './types';

export const DEFAULT_MDBLIST_API_BASE_URL = 'https://api.mdblist.com';

export interface CreateMdblistClientOptions {
  fetchFn: FetchFn;
  baseUrl?: string;
}

export interface MdblistClient {
  lookupByImdbId(
    imdbId: string,
    mediaTypeHint: MediaTypeHint,
  ): Promise<NormalizedLookupOutcome>;
  updateWatchlist(
    action: WatchlistAction,
    candidate: MediaCandidate,
  ): Promise<void>;
  updateWatched(
    action: WatchedAction,
    candidate: MediaCandidate,
    watchedAt?: string,
  ): Promise<void>;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function normalizeImdbIdInput(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!/^tt\d+$/.test(trimmed)) {
    throw new MdblistApiError('http', `Invalid IMDb ID: ${raw}.`);
  }
  return trimmed;
}

function buildCandidateIds(
  candidate: MediaCandidate,
  targetLabel: string,
): { imdb?: string; tmdb?: number } {
  const ids: { imdb?: string; tmdb?: number } = {};
  if (candidate.imdbId) {
    ids.imdb = candidate.imdbId;
  }
  if (candidate.tmdbId !== undefined) {
    ids.tmdb = candidate.tmdbId;
  }
  if (!ids.imdb && ids.tmdb === undefined) {
    throw new MdblistApiError(
      'http',
      `This title is missing IMDb and TMDb IDs required to update your ${targetLabel}.`,
    );
  }
  return ids;
}

function buildWatchlistPayload(candidate: MediaCandidate): Record<string, unknown> {
  const ids = buildCandidateIds(candidate, 'watchlist');

  return candidate.mediaType === 'movie'
    ? { movies: [{ ids }] }
    : { shows: [{ ids }] };
}

function buildWatchedPayload(
  action: WatchedAction,
  candidate: MediaCandidate,
  watchedAt: string,
): Record<string, unknown> {
  const ids = buildCandidateIds(candidate, 'watched history');
  const item = action === 'mark' ? { ids, watched_at: watchedAt } : { ids };

  return candidate.mediaType === 'movie'
    ? { movies: [item] }
    : { shows: [item] };
}

/**
 * Pure MDBList API client with injectable `fetchFn`.
 *
 * Strategy for `mediaTypeHint === 'any'`:
 * Uses a single `GET /search/any?query={imdbId}&limit=5` call (1 API call total)
 * because MDBList rejects `/imdb/any/{id}/` with HTTP 400.
 */
export function createMdblistClient(
  options: CreateMdblistClientOptions,
): MdblistClient {
  const baseUrl = normalizeBaseUrl(
    options.baseUrl ?? DEFAULT_MDBLIST_API_BASE_URL,
  );
  const { fetchFn } = options;

  async function lookupExactImdb(
    imdbId: string,
    mediaType: MediaType,
  ): Promise<NormalizedLookupOutcome> {
    const url = `${baseUrl}/imdb/${mediaType}/${encodeURIComponent(imdbId)}/`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (response.status === 404) {
      return { status: 'not_found' };
    }

    if (!response.ok) {
      throw await parseMdblistHttpError(response);
    }

    const data: unknown = await response.json();
    const normalized = normalizeImdbItem(data);

    if (normalized.kind === 'unsupported_episode') {
      return { status: 'unsupported_episode', reason: normalized.reason };
    }
    if (normalized.kind === 'candidate') {
      return {
        status: 'resolved',
        candidate: normalized.candidate,
        source: 'imdb',
      };
    }
    return { status: 'not_found' };
  }

  async function lookupAnyByImdbId(
    imdbId: string,
  ): Promise<NormalizedLookupOutcome> {
    const params = new URLSearchParams({
      query: imdbId,
      limit: '5',
    });
    const url = `${baseUrl}/search/any?${params.toString()}`;
    const response = await fetchFn(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (response.status === 404) {
      return { status: 'not_found' };
    }

    if (!response.ok) {
      throw await parseMdblistHttpError(response);
    }

    const data: unknown = await response.json();
    const items = normalizeSearchResponse(data);

    for (const item of items) {
      if (item.kind === 'candidate' && item.candidate.imdbId === imdbId) {
        return {
          status: 'resolved',
          candidate: item.candidate,
          source: 'search_imdb',
        };
      }
      if (item.kind === 'unsupported_episode') {
        return { status: 'unsupported_episode', reason: item.reason };
      }
    }

    return { status: 'not_found' };
  }

  async function lookupByImdbId(
    rawImdbId: string,
    mediaTypeHint: MediaTypeHint,
  ): Promise<NormalizedLookupOutcome> {
    const imdbId = normalizeImdbIdInput(rawImdbId);

    if (mediaTypeHint === 'movie' || mediaTypeHint === 'show') {
      return lookupExactImdb(imdbId, mediaTypeHint);
    }

    return lookupAnyByImdbId(imdbId);
  }

  async function updateWatchlist(
    action: WatchlistAction,
    candidate: MediaCandidate,
  ): Promise<void> {
    const endpoint =
      action === 'add' ? '/watchlist/items/add' : '/watchlist/items/remove';
    const payload = buildWatchlistPayload(candidate);

    const response = await fetchFn(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw await parseMdblistHttpError(response);
    }
  }

  async function updateWatched(
    action: WatchedAction,
    candidate: MediaCandidate,
    watchedAt: string = new Date().toISOString(),
  ): Promise<void> {
    const endpoint =
      action === 'mark' ? '/sync/watched' : '/sync/watched/remove';
    const payload = buildWatchedPayload(action, candidate, watchedAt);

    const response = await fetchFn(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw await parseMdblistHttpError(response);
    }
  }

  return {
    lookupByImdbId,
    updateWatchlist,
    updateWatched,
  };
}
