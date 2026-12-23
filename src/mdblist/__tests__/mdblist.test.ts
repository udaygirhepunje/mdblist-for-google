import { describe, expect, it, vi } from 'vitest';
import { createMdblistClient } from '../client';
import { createMediaCoordinator } from '../coordinator';
import { parseMdblistHttpError, parseRetryAfterSeconds } from '../errors';
import { normalizeImdbItem, normalizeSearchItem } from '../normalize';
import type {
  MediaCandidate,
  MediaLookupCache,
  MediaLookupResult,
  WatchlistMembershipStore,
} from '../types';
import { isExtensionMessage } from '../../shared/messages';

function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
}

describe('MDBList normalizer contracts', () => {
  it('normalizes verified /imdb/movie/{id}/ payload', () => {
    const result = normalizeImdbItem({
      type: 'movie',
      title: 'Dune: Part Two',
      year: 2024,
      score: 85,
      score_average: 84,
      poster: 'https://image.tmdb.org/t/p/w500/dune2.jpg',
      ids: {
        imdb: 'tt15239678',
        tmdb: 693134,
        trakt: 500001,
        tvdb: null,
        mal: null,
        mdblist: '123456',
      },
    });

    expect(result).toEqual({
      kind: 'candidate',
      candidate: {
        mediaType: 'movie',
        title: 'Dune: Part Two',
        year: 2024,
        imdbId: 'tt15239678',
        tmdbId: 693134,
        mdblistId: '123456',
        posterUrl: 'https://image.tmdb.org/t/p/w500/dune2.jpg',
        score: 85,
      },
    });
  });

  it('normalizes verified /imdb/show/{id}/ payload without optional poster', () => {
    const result = normalizeImdbItem({
      type: 'show',
      title: 'Breaking Bad',
      year: 2008,
      score: null,
      score_average: 92,
      ids: {
        imdb: 'TT0903747',
        tmdb: 1396,
        mdblist: 9988,
      },
    });

    expect(result).toEqual({
      kind: 'candidate',
      candidate: {
        mediaType: 'show',
        title: 'Breaking Bad',
        year: 2008,
        imdbId: 'tt0903747',
        tmdbId: 1396,
        mdblistId: '9988',
        score: 92,
      },
    });
  });

  it('normalizes verified /search/any item shape (imdbid, tmdbid, mdblist)', () => {
    const result = normalizeSearchItem({
      type: 'movie',
      title: 'The Lion King',
      year: 1994,
      score: 86,
      ids: {
        imdbid: 'tt0110357',
        tmdbid: 8587,
        traktid: 6521,
        mdblist: '7744',
      },
    });

    expect(result).toEqual({
      kind: 'candidate',
      candidate: {
        mediaType: 'movie',
        title: 'The Lion King',
        year: 1994,
        imdbId: 'tt0110357',
        tmdbId: 8587,
        mdblistId: '7744',
        score: 86,
      },
    });
  });

  it('returns unsupported_episode for episode and season payloads', () => {
    expect(
      normalizeImdbItem({ type: 'episode', title: 'Ozymandias', year: 2013 }),
    ).toEqual({
      kind: 'unsupported_episode',
      reason: 'Skipped unsupported MDBList item type: episode.',
    });

    expect(
      normalizeSearchItem({ type: 'season', title: 'Season 5', year: 2012 }),
    ).toEqual({
      kind: 'unsupported_episode',
      reason: 'Skipped unsupported MDBList item type: season.',
    });
  });
});

describe('MDBList client contracts', () => {
  it('resolves movie and show via /imdb/{movie|show}/{id}/ and never calls /imdb/any/', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          type: 'movie',
          title: 'Dune: Part Two',
          year: 2024,
          score: 85,
          ids: { imdb: 'tt15239678', tmdb: 693134, mdblist: '123456' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          type: 'show',
          title: 'Breaking Bad',
          year: 2008,
          score: 94,
          ids: { imdb: 'tt0903747', tmdb: 1396, mdblist: '7890' },
        }),
      );

    const client = createMdblistClient({ fetchFn });

    const movie = await client.lookupByImdbId('tt15239678', 'movie');
    const show = await client.lookupByImdbId('tt0903747', 'show');

    expect(fetchFn.mock.calls[0]?.[0]).toBe(
      'https://api.mdblist.com/imdb/movie/tt15239678/',
    );
    expect(fetchFn.mock.calls[1]?.[0]).toBe(
      'https://api.mdblist.com/imdb/show/tt0903747/',
    );
    for (const [url] of fetchFn.mock.calls) {
      expect(String(url)).not.toContain('/imdb/any/');
    }

    expect(movie.status).toBe('resolved');
    expect(show.status).toBe('resolved');
  });

  it('resolves mediaTypeHint "any" via 1-call /search/any without calling /imdb/any/', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        search: [
          {
            type: 'show',
            title: 'Chernobyl',
            year: 2019,
            score: 93,
            ids: { imdbid: 'tt7366338', tmdbid: 87108, mdblist: '5511' },
          },
        ],
        total: 1,
      }),
    );

    const client = createMdblistClient({ fetchFn });
    const outcome = await client.lookupByImdbId('tt7366338', 'any');

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchFn.mock.calls[0]?.[0]);
    expect(calledUrl).toBe(
      'https://api.mdblist.com/search/any?query=tt7366338&limit=5',
    );
    expect(calledUrl).not.toContain('/imdb/any/');
    expect(outcome).toEqual({
      status: 'resolved',
      source: 'search_imdb',
      candidate: {
        mediaType: 'show',
        title: 'Chernobyl',
        year: 2019,
        imdbId: 'tt7366338',
        tmdbId: 87108,
        mdblistId: '5511',
        score: 93,
      },
    });
  });

  it('returns unsupported_episode when lookup returns an episode payload', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        type: 'episode',
        title: 'Ozymandias',
        year: 2013,
        ids: { imdb: 'tt2301451' },
      }),
    );

    const client = createMdblistClient({ fetchFn });
    const outcome = await client.lookupByImdbId('tt2301451', 'show');

    expect(outcome).toEqual({
      status: 'unsupported_episode',
      reason: 'Skipped unsupported MDBList item type: episode.',
    });
  });

  it('returns not_found on HTTP 404 without throwing', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ error: 'Item not found' }, { status: 404 }),
      );

    const client = createMdblistClient({ fetchFn });
    const outcome = await client.lookupByImdbId('tt2301451', 'show');

    expect(outcome).toEqual({ status: 'not_found' });
  });

  it('sends correct movies and shows buckets for add/remove watchlist mutations', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ added: { movies: 1 } }));

    const client = createMdblistClient({ fetchFn });

    const movie: MediaCandidate = {
      mediaType: 'movie',
      title: 'Dune: Part Two',
      year: 2024,
      imdbId: 'tt15239678',
      tmdbId: 693134,
    };
    const show: MediaCandidate = {
      mediaType: 'show',
      title: 'Breaking Bad',
      year: 2008,
      imdbId: 'tt0903747',
      tmdbId: 1396,
    };

    await client.updateWatchlist('add', movie);
    await client.updateWatchlist('remove', show);

    expect(fetchFn).toHaveBeenCalledTimes(2);

    expect(fetchFn.mock.calls[0]?.[0]).toBe(
      'https://api.mdblist.com/watchlist/items/add',
    );
    expect(fetchFn.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body))).toEqual({
      movies: [{ ids: { imdb: 'tt15239678', tmdb: 693134 } }],
    });

    expect(fetchFn.mock.calls[1]?.[0]).toBe(
      'https://api.mdblist.com/watchlist/items/remove',
    );
    expect(fetchFn.mock.calls[1]?.[1]?.method).toBe('POST');
    expect(JSON.parse(String(fetchFn.mock.calls[1]?.[1]?.body))).toEqual({
      shows: [{ ids: { imdb: 'tt0903747', tmdb: 1396 } }],
    });
  });

  it('distinguishes daily vs 5-minute 429 rate limits and never retries', async () => {
    const dailyFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        { error: 'Daily API limit exceeded!' },
        { status: 429, headers: { 'Retry-After': '3600' } },
      ),
    );
    const shortFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        { error: 'API rate limit exceeded!' },
        { status: 429, headers: { 'Retry-After': '45' } },
      ),
    );

    const dailyCoordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn: dailyFetch }),
    });
    const shortCoordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn: shortFetch }),
    });

    const dailyResult = await dailyCoordinator.lookupMedia({
      title: 'Dune: Part Two',
      imdbId: 'tt15239678',
      mediaTypeHint: 'movie',
    });
    const shortResult = await shortCoordinator.lookupMedia({
      title: 'Breaking Bad',
      imdbId: 'tt0903747',
      mediaTypeHint: 'show',
    });

    expect(dailyFetch).toHaveBeenCalledTimes(1);
    expect(dailyResult).toEqual({
      status: 'error',
      error: {
        kind: 'rate_limit',
        status: 429,
        retryAfterSeconds: 3600,
        rateLimitScope: 'daily',
        message: 'Daily MDBList API limit reached. Try again in 1 hr.',
      },
    });

    expect(shortFetch).toHaveBeenCalledTimes(1);
    expect(shortResult).toEqual({
      status: 'error',
      error: {
        kind: 'rate_limit',
        status: 429,
        retryAfterSeconds: 45,
        rateLimitScope: 'short_window',
        message: 'MDBList 5-minute rate limit reached. Try again in 45 sec.',
      },
    });
  });

  it('parses HTTP-date Retry-After headers cleanly', async () => {
    const now = Date.parse('2026-12-23T12:00:00Z');
    expect(parseRetryAfterSeconds('Wed, 23 Dec 2026 12:02:00 GMT', now)).toBe(120);

    const err = await parseMdblistHttpError(
      jsonResponse(
        { error: 'API rate limit exceeded!' },
        { status: 429, headers: { 'Retry-After': 'Wed, 23 Dec 2026 12:02:00 GMT' } },
      ),
      undefined,
      now,
    );
    expect(err.kind).toBe('rate_limit');
    expect(err.rateLimitScope).toBe('short_window');
    expect(err.retryAfterSeconds).toBe(120);
  });
});

describe('media coordinator contracts', () => {
  it('returns unauthenticated and makes zero fetch calls when signed out', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => false,
      client: createMdblistClient({ fetchFn }),
    });

    const lookup = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      year: 2024,
      imdbId: 'tt15239678',
      mediaTypeHint: 'movie',
    });
    const toggle = await coordinator.toggleWatchlist({
      action: 'add',
      candidate: {
        mediaType: 'movie',
        title: 'Dune: Part Two',
        imdbId: 'tt15239678',
      },
    });

    expect(lookup).toEqual({ status: 'unauthenticated' });
    expect(toggle.ok).toBe(false);
    if (!toggle.ok) {
      expect(toggle.error.kind).toBe('unauthorized');
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('returns needs_search when IMDb ID is absent and delegates to fallbackSearch hook when provided', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const basicCoordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
    });

    expect(
      await basicCoordinator.lookupMedia({
        title: 'Some Film',
        year: 2025,
        mediaTypeHint: 'movie',
      }),
    ).toEqual({
      status: 'needs_search',
      query: 'Some Film',
      year: 2025,
    });
    expect(fetchFn).not.toHaveBeenCalled();

    const fallbackSearch = vi.fn().mockResolvedValueOnce({
      status: 'ambiguous',
      query: 'Some Film',
      year: 2025,
      candidates: [],
    });
    const extendedCoordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      fallbackSearch,
    });

    const res = await extendedCoordinator.lookupMedia({
      title: 'Some Film',
      year: 2025,
      mediaTypeHint: 'movie',
    });
    expect(fallbackSearch).toHaveBeenCalledTimes(1);
    expect(res.status).toBe('ambiguous');
  });

  it('supports optional watchlistStore and cache hooks and deduplicates concurrent lookups', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        type: 'movie',
        title: 'Dune: Part Two',
        year: 2024,
        ids: { imdb: 'tt15239678', tmdb: 693134 },
      }),
    );

    const saved = new Set<string>();
    const watchlistStore: WatchlistMembershipStore = {
      hasItem: async (candidate) => saved.has(candidate.imdbId ?? ''),
      setItem: async (candidate, inWatchlist) => {
        if (!candidate.imdbId) return;
        if (inWatchlist) saved.add(candidate.imdbId);
        else saved.delete(candidate.imdbId);
      },
    };

    const cacheMap = new Map();
    const cache: MediaLookupCache = {
      get: async (key) => cacheMap.get(key) ?? null,
      set: async (key, value) => {
        cacheMap.set(key, value);
      },
    };

    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      watchlistStore,
      cache,
    });

    // Two concurrent lookups share 1 HTTP request.
    const [first, second] = await Promise.all([
      coordinator.lookupMedia({
        title: 'Dune: Part Two',
        imdbId: 'tt15239678',
        mediaTypeHint: 'movie',
      }),
      coordinator.lookupMedia({
        title: 'Dune: Part Two',
        imdbId: 'tt15239678',
        mediaTypeHint: 'movie',
      }),
    ]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(first.status).toBe('resolved');
    expect(second.status).toBe('resolved');

    // Mock POST response for toggle add.
    fetchFn.mockResolvedValueOnce(jsonResponse({ added: { movies: 1 } }));
    const toggle = await coordinator.toggleWatchlist({
      action: 'add',
      candidate: {
        mediaType: 'movie',
        title: 'Dune: Part Two',
        imdbId: 'tt15239678',
        tmdbId: 693134,
      },
    });
    expect(toggle.ok).toBe(true);
    expect(saved.has('tt15239678')).toBe(true);

    // Subsequent lookup hits cache and reflects updated watchlistStore state.
    const cached = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      imdbId: 'tt15239678',
      mediaTypeHint: 'movie',
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(cached.status === 'resolved' && cached.inWatchlist).toBe(true);
  });

  it('refreshes inWatchlist for every candidate on cached ambiguous results', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const saved = new Set<string>(['tt0000002']);
    const watchlistStore: WatchlistMembershipStore = {
      hasItem: async (candidate) => saved.has(candidate.imdbId ?? ''),
    };
    const cacheMap = new Map<string, MediaLookupResult>([
      [
        'imdb:movie:tt0000001',
        {
          status: 'ambiguous' as const,
          query: 'Dune',
          candidates: [
            { mediaType: 'movie' as const, title: 'Dune', year: 1984, imdbId: 'tt0000001', inWatchlist: true },
            { mediaType: 'movie' as const, title: 'Dune', year: 2021, imdbId: 'tt0000002', inWatchlist: false },
          ],
        },
      ],
    ]);
    const cache: MediaLookupCache = {
      get: async (key) => cacheMap.get(key) ?? null,
      set: async (key, value) => {
        cacheMap.set(key, value);
      },
    };

    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      watchlistStore,
      cache,
    });

    const res = await coordinator.lookupMedia({
      title: 'Dune',
      imdbId: 'tt0000001',
      mediaTypeHint: 'movie',
    });

    expect(fetchFn).not.toHaveBeenCalled();
    expect(res.status).toBe('ambiguous');
    if (res.status === 'ambiguous') {
      expect(res.candidates.map((c) => c.inWatchlist)).toEqual([false, true]);
    }
  });

  it('converts unexpected fallbackSearch rejections into error results', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const fallbackSearch = vi.fn().mockRejectedValueOnce(new Error('boom'));
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      fallbackSearch,
    });

    const res = await coordinator.lookupMedia({
      title: 'Some Film',
      year: 2025,
      mediaTypeHint: 'movie',
    });

    expect(res.status).toBe('error');
    if (res.status === 'error') {
      expect(res.error.message).toContain('boom');
    }
  });

  it('validates new runtime messages', () => {
    expect(
      isExtensionMessage({
        type: 'MEDIA_LOOKUP',
        payload: { title: 'Dune: Part Two', imdbId: 'tt15239678', mediaTypeHint: 'movie' },
      }),
    ).toBe(true);
    expect(isExtensionMessage({ type: 'MEDIA_LOOKUP' })).toBe(false);
    expect(
      isExtensionMessage({
        type: 'WATCHLIST_TOGGLE',
        payload: {
          action: 'add',
          candidate: { mediaType: 'movie', title: 'Dune: Part Two' },
        },
      }),
    ).toBe(true);
    expect(isExtensionMessage({ type: 'AUTH_OPEN_POPUP' })).toBe(true);
  });
});
