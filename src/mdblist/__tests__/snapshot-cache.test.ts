import { describe, expect, it, vi } from 'vitest';
import { createAuthService } from '../../auth/service';
import { clearAuthStorage, setStoredTokens } from '../../auth/storage';
import type { IdentityLike, StorageAreaLike } from '../../auth/types';
import {
  createMediaLookupCache,
  DEFAULT_LOOKUP_CACHE_TTL_MS,
  LOOKUP_CACHE_STORAGE_KEY,
} from '../cache';
import { createMdblistClient } from '../client';
import { createMediaCoordinator } from '../coordinator';
import { createMdblistSearch } from '../search';
import {
  createWatchlistSnapshotStore,
  WATCHLIST_SNAPSHOT_STORAGE_KEY,
  WATCHLIST_STALE_AFTER_MS,
} from '../snapshot';
import {
  CACHE_STORAGE_PREFIX,
  WATCHLIST_STORAGE_PREFIX,
  type MediaCandidate,
  type MediaLookupResult,
} from '../types';

function createMemoryStorage(
  initial: Record<string, unknown> = {},
): StorageAreaLike & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = { ...initial };
  return {
    data,
    async get(keys) {
      if (keys === undefined || keys === null) {
        return { ...data };
      }
      if (typeof keys === 'string') {
        return keys in data ? { [keys]: data[keys] } : {};
      }
      if (Array.isArray(keys)) {
        const result: Record<string, unknown> = {};
        for (const key of keys) {
          if (key in data) {
            result[key] = data[key];
          }
        }
        return result;
      }
      const result: Record<string, unknown> = { ...keys };
      for (const key of Object.keys(keys)) {
        if (key in data) {
          result[key] = data[key];
        }
      }
      return result;
    },
    async set(items) {
      Object.assign(data, items);
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) {
        delete data[key];
      }
    },
  };
}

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

const dune: MediaCandidate = {
  mediaType: 'movie',
  title: 'Dune: Part Two',
  year: 2024,
  imdbId: 'tt15239678',
  tmdbId: 693134,
};

const breakingBad: MediaCandidate = {
  mediaType: 'show',
  title: 'Breaking Bad',
  year: 2008,
  imdbId: 'tt0903747',
  tmdbId: 1396,
};

describe('watchlist snapshot store', () => {
  it('syncs missing snapshot with /sync/last_activities and cursor-paginated /watchlist/items', async () => {
    const storage = createMemoryStorage();
    let nowMs = 1_700_000_000_000;

    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const urlStr = String(url);
      if (urlStr === 'https://api.mdblist.com/sync/last_activities') {
        return jsonResponse({ watchlisted_at: '2026-12-23T10:00:00.000Z' });
      }
      if (
        urlStr ===
        'https://api.mdblist.com/watchlist/items?extended=ids_only&limit=1000'
      ) {
        return jsonResponse(
          {
            movies: [{ tmdb: 693134 }],
            shows: [],
            pagination: {
              offset: 0,
              limit: 1000,
              total: 2,
              has_more: true,
              next_cursor: 'page-2',
            },
          },
          { headers: { 'X-Has-More': 'true' } },
        );
      }
      if (
        urlStr ===
        'https://api.mdblist.com/watchlist/items?extended=ids_only&limit=1000&cursor=page-2'
      ) {
        return jsonResponse(
          {
            movies: [],
            shows: [{ tmdb: 1396 }],
            pagination: {
              offset: 1000,
              limit: 1000,
              total: 2,
              has_more: false,
              next_cursor: null,
            },
          },
          { headers: { 'X-Has-More': 'false' } },
        );
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    });

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });

    expect(WATCHLIST_SNAPSHOT_STORAGE_KEY.startsWith(WATCHLIST_STORAGE_PREFIX)).toBe(
      true,
    );

    expect(await store.hasItem(dune)).toBe(true);
    expect(await store.hasItem(breakingBad)).toBe(true);
    expect(
      await store.hasItem({ mediaType: 'movie', title: 'Other', tmdbId: 999 }),
    ).toBe(false);
    expect(await store.hasItem({ mediaType: 'movie', title: 'No TMDb' })).toBe(false);

    // 1 last_activities + 2 paginated watchlist pages, zero /sync/state calls.
    expect(fetchFn).toHaveBeenCalledTimes(3);
    for (const [url] of fetchFn.mock.calls) {
      expect(String(url)).not.toContain('/sync/state');
    }

    // Within 30-minute staleness window: 0 extra API calls.
    nowMs += WATCHLIST_STALE_AFTER_MS - 1;
    expect(await store.hasItem(dune)).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('checks /sync/last_activities after 30m and skips /watchlist/items when watchlisted_at is unchanged', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: ['movie:693134'],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 1_000,
        synced: true,
      },
    });
    let nowMs = 1_000 + WATCHLIST_STALE_AFTER_MS;

    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({ watchlisted_at: '2026-12-23T10:00:00.000Z' }),
    );

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });

    const result = await store.ensureSynced();
    expect(result).toEqual({ status: 'up_to_date' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(
      'https://api.mdblist.com/sync/last_activities',
    );
    expect(await store.hasItem(dune)).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const snapshot = await store.getSnapshot();
    expect(snapshot?.lastCheckedAt).toBe(nowMs);
  });

  it('refetches /watchlist/items after 30m when watchlisted_at changed', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: ['movie:693134'],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 1_000,
        synced: true,
      },
    });
    const nowMs = 1_000 + WATCHLIST_STALE_AFTER_MS;

    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ watchlisted_at: '2026-12-23T11:00:00.000Z' }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          movies: [],
          shows: [{ tmdb: 1396 }],
          pagination: { has_more: false, next_cursor: null },
        }),
      );

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });

    const result = await store.ensureSynced();
    expect(result).toEqual({ status: 'synced', count: 1 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(await store.hasItem(dune)).toBe(false);
    expect(await store.hasItem(breakingBad)).toBe(true);
  });

  it('skips /watchlist/items after 30m when synced empty watchlist watchlistedAt stays null, and refetches if it changes', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: [],
        watchlistedAt: null,
        lastCheckedAt: 1_000,
        synced: true,
      },
    });
    let nowMs = 1_000 + WATCHLIST_STALE_AFTER_MS;

    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ watchlisted_at: null }))
      .mockResolvedValueOnce(
        jsonResponse({ watchlisted_at: '2026-12-23T12:00:00.000Z' }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          movies: [{ tmdb: 693134 }],
          shows: [],
          pagination: { has_more: false, next_cursor: null },
        }),
      );

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });

    const unchangedResult = await store.ensureSynced();
    expect(unchangedResult).toEqual({ status: 'up_to_date' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(
      'https://api.mdblist.com/sync/last_activities',
    );
    expect((await store.getSnapshot())?.lastCheckedAt).toBe(nowMs);

    nowMs += WATCHLIST_STALE_AFTER_MS;
    const changedResult = await store.ensureSynced();
    expect(changedResult).toEqual({ status: 'synced', count: 1 });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(await store.hasItem(dune)).toBe(true);
  });

  it('deduplicates concurrent ensureSynced calls into one in-flight sync', async () => {
    const storage = createMemoryStorage();
    let resolveActivities!: (res: Response) => void;
    const activitiesPromise = new Promise<Response>((resolve) => {
      resolveActivities = resolve;
    });

    const fetchFn = vi.fn<typeof fetch>((url) => {
      if (String(url).includes('/sync/last_activities')) {
        return activitiesPromise;
      }
      return Promise.resolve(
        jsonResponse({
          movies: [{ tmdb: 693134 }],
          shows: [],
          pagination: { has_more: false, next_cursor: null },
        }),
      );
    });

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => 10_000,
    });

    const p1 = store.ensureSynced();
    const p2 = store.ensureSynced();
    const p3 = store.hasItem(dune);

    resolveActivities(
      jsonResponse({ watchlisted_at: '2026-12-23T10:00:00.000Z' }),
    );

    const [r1, r2, saved] = await Promise.all([p1, p2, p3]);
    expect(r1).toEqual({ status: 'synced', count: 1 });
    expect(r2).toEqual({ status: 'synced', count: 1 });
    expect(saved).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('updates local ID set immediately on setItem with 0 fetch calls', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: ['movie:693134'],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 10_000,
        synced: true,
      },
    });
    const fetchFn = vi.fn<typeof fetch>();

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => 11_000,
    });

    await store.setItem(breakingBad, true);
    expect(await store.hasItem(breakingBad)).toBe(true);

    await store.setItem(dune, false);
    expect(await store.hasItem(dune)).toBe(false);

    // Candidate without tmdbId is safely ignored.
    await store.setItem({ mediaType: 'movie', title: 'No TMDb' }, true);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('preserves existing valid snapshot on 429 or sync error without retrying', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: ['movie:693134'],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 1_000,
        synced: true,
      },
    });
    const nowMs = 1_000 + WATCHLIST_STALE_AFTER_MS;

    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        { error: 'Daily API limit exceeded!' },
        { status: 429, headers: { 'Retry-After': '3600' } },
      ),
    );

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });

    const result = await store.ensureSynced();
    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.error.kind).toBe('rate_limit');
      expect(result.error.rateLimitScope).toBe('daily');
    }
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const snapshot = await store.getSnapshot();
    expect(snapshot).toEqual({
      ids: ['movie:693134'],
      watchlistedAt: '2026-12-23T10:00:00.000Z',
      lastCheckedAt: 1_000,
      synced: true,
    });
  });

  it('stops paginating if the server repeats a cursor', async () => {
    const storage = createMemoryStorage();
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes('/sync/last_activities')) {
        return jsonResponse({ watchlisted_at: '2026-12-23T10:00:00.000Z' });
      }
      return jsonResponse(
        {
          movies: [{ tmdb: 693134 }],
          shows: [],
          pagination: { has_more: true, next_cursor: 'same-cursor' },
        },
        { headers: { 'X-Has-More': 'true' } },
      );
    });

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => 5_000,
    });

    const result = await store.ensureSynced();
    expect(result).toEqual({ status: 'synced', count: 1 });
    // 1 last_activities + 2 watchlist calls (initial + first 'same-cursor' repeat detected)
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('does not overwrite storage if clear() is called while sync is in flight', async () => {
    const storage = createMemoryStorage();
    let resolveActivities!: (res: Response) => void;
    const activitiesPromise = new Promise<Response>((resolve) => {
      resolveActivities = resolve;
    });

    const fetchFn = vi.fn<typeof fetch>((url) => {
      if (String(url).includes('/sync/last_activities')) {
        return activitiesPromise;
      }
      return Promise.resolve(jsonResponse({ movies: [{ tmdb: 693134 }], shows: [] }));
    });

    const store = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => 5_000,
    });

    const syncPromise = store.ensureSynced();
    await store.clear();
    resolveActivities(
      jsonResponse({ watchlisted_at: '2026-12-23T10:00:00.000Z' }),
    );
    await syncPromise;

    expect(await store.getSnapshot()).toBeNull();
  });
});

describe('metadata lookup cache', () => {
  const sampleResult: MediaLookupResult = {
    status: 'resolved',
    candidate: dune,
    inWatchlist: false,
    source: 'imdb',
  };

  it('stores entries under mdblist_cache_ prefix and expires after 24h TTL', async () => {
    const storage = createMemoryStorage();
    let nowMs = 1_000_000;

    const cache = createMediaLookupCache({
      storage,
      now: () => nowMs,
    });

    expect(LOOKUP_CACHE_STORAGE_KEY.startsWith(CACHE_STORAGE_PREFIX)).toBe(true);

    await cache.set('imdb:movie:tt15239678', sampleResult);
    expect(await cache.get('imdb:movie:tt15239678')).toEqual(sampleResult);

    nowMs += DEFAULT_LOOKUP_CACHE_TTL_MS - 1;
    expect(await cache.get('imdb:movie:tt15239678')).toEqual(sampleResult);

    nowMs += 1;
    expect(await cache.get('imdb:movie:tt15239678')).toBeNull();
  });

  it('evicts oldest entries when maxEntries is exceeded', async () => {
    const storage = createMemoryStorage();
    let nowMs = 1_000;

    const cache = createMediaLookupCache({
      storage,
      now: () => nowMs,
      maxEntries: 2,
    });

    await cache.set('k1', sampleResult);
    nowMs += 10;
    await cache.set('k2', sampleResult);
    nowMs += 10;
    await cache.set('k3', sampleResult);

    expect(await cache.get('k1')).toBeNull();
    expect(await cache.get('k2')).toEqual(sampleResult);
    expect(await cache.get('k3')).toEqual(sampleResult);
  });

  it('clears both watchlist snapshot and lookup cache on sign-out via clearAuthStorage', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: ['movie:693134'],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 1_000,
        synced: true,
      },
      [LOOKUP_CACHE_STORAGE_KEY]: {
        'imdb:movie:tt15239678': {
          value: sampleResult,
          expiresAt: 999_999_999,
          accessedAt: 1_000,
        },
      },
    });

    await clearAuthStorage(storage);

    expect(storage.data[WATCHLIST_SNAPSHOT_STORAGE_KEY]).toBeUndefined();
    expect(storage.data[LOOKUP_CACHE_STORAGE_KEY]).toBeUndefined();
  });
});

describe('coordinator integration with snapshot and cache', () => {
  it('serves repeated lookup within 24h from cache (0 calls), refreshes watchlist status, refetches after 24h, and dedupes concurrent requests', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: [],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 1_000_000,
        synced: true,
      },
    });
    let nowMs = 1_000_000;

    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const urlStr = String(url);
      if (urlStr === 'https://api.mdblist.com/imdb/movie/tt15239678/') {
        return jsonResponse({
          type: 'movie',
          title: 'Dune: Part Two',
          year: 2024,
          ids: { imdb: 'tt15239678', tmdb: 693134 },
        });
      }
      if (urlStr === 'https://api.mdblist.com/watchlist/items/add') {
        return jsonResponse({ added: { movies: 1 } });
      }
      if (urlStr === 'https://api.mdblist.com/sync/last_activities') {
        return jsonResponse({ watchlisted_at: '2026-12-23T10:00:00.000Z' });
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    });

    const watchlistStore = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });
    const cache = createMediaLookupCache({
      storage,
      now: () => nowMs,
    });
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      watchlistStore,
      cache,
    });

    // Two concurrent identical lookups share 1 HTTP request.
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
    expect(first.status === 'resolved' && first.inWatchlist).toBe(false);
    expect(second.status === 'resolved' && second.inWatchlist).toBe(false);

    // Add to watchlist: 1 write call, updates local ID set immediately (0 refetch calls).
    const toggle = await coordinator.toggleWatchlist({
      action: 'add',
      candidate: dune,
    });
    expect(toggle.ok).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);

    // Repeated lookup within 24h hits cache (0 API calls) and reflects saved state.
    const cached = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      imdbId: 'tt15239678',
      mediaTypeHint: 'movie',
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(cached.status === 'resolved' && cached.inWatchlist).toBe(true);

    // Advance past 24h cache TTL: snapshot checks last_activities (unchanged -> 1 call),
    // cache misses and refetches /imdb/movie/tt15239678/ (1 call).
    nowMs += DEFAULT_LOOKUP_CACHE_TTL_MS;
    const refetched = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      imdbId: 'tt15239678',
      mediaTypeHint: 'movie',
    });
    expect(refetched.status === 'resolved' && refetched.inWatchlist).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(String(fetchFn.mock.calls[2]?.[0])).toBe(
      'https://api.mdblist.com/imdb/movie/tt15239678/',
    );
    expect(String(fetchFn.mock.calls[3]?.[0])).toBe(
      'https://api.mdblist.com/sync/last_activities',
    );
  });

  it('caches and deduplicates missing-imdbId fallback searches, strips inWatchlist in cache, and refreshes membership on read', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: [],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 1_000_000,
        synced: true,
      },
    });
    const nowMs = 1_000_000;

    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('/search/any')) {
        return jsonResponse({
          search: [
            {
              type: 'movie',
              title: 'Dune: Part Two',
              year: 2024,
              ids: { imdbid: 'tt15239678', tmdbid: 693134 },
            },
            {
              type: 'movie',
              title: 'Dune',
              year: 2021,
              ids: { imdbid: 'tt1160419', tmdbid: 438631 },
            },
          ],
          total: 2,
        });
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    });

    const watchlistStore = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });
    const cache = createMediaLookupCache({
      storage,
      now: () => nowMs,
    });
    const search = createMdblistSearch({
      fetchFn,
      watchlistStore,
    });
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      watchlistStore,
      cache,
      fallbackSearch: (input) => search.fallbackSearch(input),
    });

    const [first, second] = await Promise.all([
      coordinator.lookupMedia({
        title: 'Dune: Part Two',
        year: 2024,
        mediaTypeHint: 'movie',
      }),
      coordinator.lookupMedia({
        title: 'Dune: Part Two',
        year: 2024,
        mediaTypeHint: 'movie',
      }),
    ]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(first.status).toBe('ambiguous');
    expect(second.status).toBe('ambiguous');

    // Stored cache entry strips mutable inWatchlist flag from candidates.
    const rawCache = storage.data[LOOKUP_CACHE_STORAGE_KEY] as Record<
      string,
      { value: MediaLookupResult }
    >;
    const cachedEntry = rawCache['search:dune part two:2024']?.value;
    expect(cachedEntry?.status).toBe('ambiguous');
    if (cachedEntry?.status === 'ambiguous') {
      expect(cachedEntry.candidates[0]?.inWatchlist).toBeUndefined();
      expect(cachedEntry.candidates[1]?.inWatchlist).toBeUndefined();
    }

    // Mutate watchlist membership locally; repeat lookup hits cache (0 fetches) and hydrates live flag.
    await watchlistStore.setItem(dune, true);
    const repeat = await coordinator.lookupMedia({
      title: 'Dune Part Two',
      year: 2024,
      mediaTypeHint: 'movie',
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(repeat.status).toBe('ambiguous');
    if (repeat.status === 'ambiguous') {
      expect(repeat.candidates[0]?.inWatchlist).toBe(true);
      expect(repeat.candidates[1]?.inWatchlist).toBe(false);
    }
  });

  it('caches fallback results after an IMDb 404 under the imdb key', async () => {
    const storage = createMemoryStorage({
      [WATCHLIST_SNAPSHOT_STORAGE_KEY]: {
        ids: [],
        watchlistedAt: '2026-12-23T10:00:00.000Z',
        lastCheckedAt: 1_000_000,
        synced: true,
      },
    });
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes('/imdb/movie/tt9999999/')) {
        return jsonResponse({ error: 'Not found' }, { status: 404 });
      }
      return jsonResponse({
        search: [
          {
            type: 'movie',
            title: 'Dune: Part Two',
            year: 2024,
            ids: { imdbid: 'tt15239678', tmdbid: 693134 },
          },
        ],
        total: 1,
      });
    });

    const watchlistStore = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => 1_000_000,
    });
    const cache = createMediaLookupCache({ storage, now: () => 1_000_000 });
    const search = createMdblistSearch({ fetchFn, watchlistStore });
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      watchlistStore,
      cache,
      fallbackSearch: (input) => search.fallbackSearch(input),
    });

    const first = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      year: 2024,
      imdbId: 'tt9999999',
      mediaTypeHint: 'movie',
    });
    expect(first.status).toBe('resolved');
    expect(fetchFn).toHaveBeenCalledTimes(2);

    const repeat = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      year: 2024,
      imdbId: 'tt9999999',
      mediaTypeHint: 'movie',
    });
    expect(repeat.status).toBe('resolved');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('does not cache transient error results from fallback search', async () => {
    const storage = createMemoryStorage();
    const cache = createMediaLookupCache({ storage, now: () => 1_000_000 });
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ error: 'Temporary outage' }, { status: 503 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          search: [
            {
              type: 'movie',
              title: 'Arrival',
              year: 2016,
              ids: { imdbid: 'tt2543164', tmdbid: 329865 },
            },
          ],
          total: 1,
        }),
      );

    const search = createMdblistSearch({ fetchFn });
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client: createMdblistClient({ fetchFn }),
      cache,
      fallbackSearch: (input) => search.fallbackSearch(input),
    });

    const first = await coordinator.lookupMedia({
      title: 'Arrival',
      year: 2016,
      mediaTypeHint: 'movie',
    });
    expect(first.status).toBe('error');
    expect(await cache.get('search:arrival:2016')).toBeNull();

    await cache.set('search:manual-err:any', first);
    expect(await cache.get('search:manual-err:any')).toBeNull();

    const second = await coordinator.lookupMedia({
      title: 'Arrival',
      year: 2016,
      mediaTypeHint: 'movie',
    });
    expect(second.status).toBe('resolved');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('prevents an in-flight ensureSynced from restoring stale snapshot when auth.signOut() runs', async () => {
    const storage = createMemoryStorage();
    await setStoredTokens(storage, {
      accessToken: 'tok-abc',
      expiresAt: Date.now() + 60_000,
    });

    let resolveActivities!: (res: Response) => void;
    const activitiesPromise = new Promise<Response>((resolve) => {
      resolveActivities = resolve;
    });

    const fetchFn = vi.fn<typeof fetch>((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/sync/last_activities')) {
        return activitiesPromise;
      }
      if (urlStr.includes('/watchlist/items')) {
        return Promise.resolve(jsonResponse({ movies: [{ tmdb: 693134 }], shows: [] }));
      }
      return Promise.resolve(jsonResponse({}, { status: 200 }));
    });

    const identity: IdentityLike = {
      getRedirectURL: () => 'https://example.invalid/callback',
      launchWebAuthFlow: async () => undefined,
    };

    const watchlistStore = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      now: () => 5_000,
    });
    const auth = createAuthService({
      storage,
      identity,
      fetchFn,
      clientId: 'client-123',
    });
    auth.onSignOut(() => watchlistStore.clear());

    const syncPromise = watchlistStore.ensureSynced();
    await auth.signOut();

    resolveActivities(
      jsonResponse({ watchlisted_at: '2026-12-23T10:00:00.000Z' }),
    );
    await syncPromise;

    expect(await watchlistStore.getSnapshot()).toBeNull();
    expect(storage.data[WATCHLIST_SNAPSHOT_STORAGE_KEY]).toBeUndefined();
  });
});
