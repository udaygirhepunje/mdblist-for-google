import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAuthStorage, setStoredTokens } from '../../auth/storage';
import type { StorageAreaLike } from '../../auth/types';
import { WatchlistCard } from '../../content/WatchlistCard';
import { isExtensionMessage } from '../../shared/messages';
import type { MediaCandidate, MediaLookupResult } from '../../shared/types';
import { createMediaLookupCache, toCacheableLookupResult } from '../cache';
import { createMdblistClient } from '../client';
import { createMediaCoordinator } from '../coordinator';
import { createMdblistSearch } from '../search';
import {
  createLastActivitiesCache,
  createWatchedSnapshotStore,
  createWatchlistSnapshotStore,
  WATCHED_SNAPSHOT_STORAGE_KEY,
  WATCHLIST_STALE_AFTER_MS,
} from '../snapshot';
import { WATCHED_STORAGE_PREFIX } from '../types';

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

describe('updateWatched client contract', () => {
  it('posts movies bucket with ISO UTC watched_at on mark', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ added: { movies: 1 } }));
    const client = createMdblistClient({ fetchFn });

    await client.updateWatched('mark', dune, '2026-12-23T12:00:00.000Z');

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe('https://api.mdblist.com/sync/watched');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      movies: [
        {
          ids: { imdb: 'tt15239678', tmdb: 693134 },
          watched_at: '2026-12-23T12:00:00.000Z',
        },
      ],
    });
  });

  it('posts shows bucket with default ISO timestamp on mark and without watched_at on unmark', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => jsonResponse({ ok: true }));
    const client = createMdblistClient({ fetchFn });

    await client.updateWatched('mark', breakingBad);
    await client.updateWatched('unmark', breakingBad);

    expect(fetchFn).toHaveBeenCalledTimes(2);
    const [markUrl, markInit] = fetchFn.mock.calls[0]!;
    expect(String(markUrl)).toBe('https://api.mdblist.com/sync/watched');
    const markBody = JSON.parse(String(markInit?.body)) as {
      shows: Array<{ ids: Record<string, unknown>; watched_at?: string }>;
    };
    expect(markBody.shows).toHaveLength(1);
    expect(markBody.shows[0]?.ids).toEqual({ imdb: 'tt0903747', tmdb: 1396 });
    expect(markBody.shows[0]?.watched_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    const [unmarkUrl, unmarkInit] = fetchFn.mock.calls[1]!;
    expect(String(unmarkUrl)).toBe('https://api.mdblist.com/sync/watched/remove');
    expect(JSON.parse(String(unmarkInit?.body))).toEqual({
      shows: [{ ids: { imdb: 'tt0903747', tmdb: 1396 } }],
    });
  });

  it('throws on missing IMDb and TMDb IDs without calling fetch', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const client = createMdblistClient({ fetchFn });

    await expect(
      client.updateWatched('mark', { mediaType: 'movie', title: 'Unknown' }),
    ).rejects.toThrow(/missing IMDb and TMDb IDs/);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('watched snapshot store', () => {
  it('syncs cursor-paginated /sync/watched with X-Next-Cursor and defensive ID shapes', async () => {
    const storage = createMemoryStorage();
    const nowMs = 1_700_000_000_000;

    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const urlStr = String(url);
      if (urlStr === 'https://api.mdblist.com/sync/last_activities') {
        return jsonResponse({ watched_at: '2026-12-23T11:00:00.000Z' });
      }
      if (urlStr === 'https://api.mdblist.com/sync/watched?extended=ids_only&limit=1000') {
        return jsonResponse(
          {
            movies: [
              { tmdb: 693134 },
              { ids: { tmdb: 101 } },
              { movie: { ids: { tmdb: 202 } } },
            ],
            shows: [{ show: { tmdb: 1396 } }],
          },
          {
            headers: {
              'X-Has-More': 'true',
              'X-Next-Cursor': 'cursor-2',
            },
          },
        );
      }
      if (
        urlStr ===
        'https://api.mdblist.com/sync/watched?extended=ids_only&limit=1000&cursor=cursor-2'
      ) {
        return jsonResponse({
          movies: [{ movie: { tmdb: 303 } }],
          shows: [{ show: { ids: { tmdb: 404 } } }],
          pagination: { has_more: false },
        });
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    });

    const store = createWatchedSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });

    expect(await store.hasItem(dune)).toBe(true);
    expect(await store.hasItem(breakingBad)).toBe(true);
    expect(await store.hasItem({ mediaType: 'movie', title: 'M', tmdbId: 101 })).toBe(true);
    expect(await store.hasItem({ mediaType: 'movie', title: 'M', tmdbId: 202 })).toBe(true);
    expect(await store.hasItem({ mediaType: 'movie', title: 'M', tmdbId: 303 })).toBe(true);
    expect(await store.hasItem({ mediaType: 'show', title: 'S', tmdbId: 404 })).toBe(true);
    expect(await store.hasItem({ mediaType: 'movie', title: 'Other', tmdbId: 999 })).toBe(false);

    // 1 last_activities + 2 watched pages; subsequent hasItem calls stay fresh (0 calls).
    expect(fetchFn).toHaveBeenCalledTimes(3);

    const snapshot = await store.getSnapshot();
    expect(snapshot).toEqual({
      ids: expect.arrayContaining([
        'movie:693134',
        'movie:101',
        'movie:202',
        'movie:303',
        'show:1396',
        'show:404',
      ]),
      watchedAt: '2026-12-23T11:00:00.000Z',
      lastCheckedAt: nowMs,
      synced: true,
    });
    expect(storage.data[WATCHED_SNAPSHOT_STORAGE_KEY]).toBeDefined();
  });

  it('skips refetch within 30m and keeps watched_at === null synced without refetching', async () => {
    const storage = createMemoryStorage();
    let nowMs = 1_700_000_000_000;
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/sync/last_activities')) {
        return jsonResponse({ watched_at: null });
      }
      if (urlStr.includes('/sync/watched')) {
        return jsonResponse({ movies: [], shows: [] });
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    });

    const store = createWatchedSnapshotStore({
      storage,
      fetchFn,
      now: () => nowMs,
    });

    expect(await store.ensureSynced()).toEqual({ status: 'synced', count: 0 });
    expect(fetchFn).toHaveBeenCalledTimes(2);

    // Within 30 minutes: fresh (0 calls).
    nowMs += WATCHLIST_STALE_AFTER_MS - 1_000;
    expect(await store.ensureSynced()).toEqual({ status: 'fresh' });
    expect(fetchFn).toHaveBeenCalledTimes(2);

    // After 30 minutes: checks last_activities (still null), skips /sync/watched refetch.
    nowMs += 2_000;
    expect(await store.ensureSynced()).toEqual({ status: 'up_to_date' });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('updates local snapshot immediately on setItem with 0 calls and preserves snapshot on 429', async () => {
    const storage = createMemoryStorage({
      [WATCHED_SNAPSHOT_STORAGE_KEY]: {
        ids: ['movie:693134'],
        watchedAt: '2026-12-23T09:00:00.000Z',
        lastCheckedAt: 1_000,
        synced: true,
      },
    });
    const fetchFn = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        { error: 'Daily API limit exceeded!' },
        { status: 429, headers: { 'Retry-After': '120' } },
      ),
    );

    const store = createWatchedSnapshotStore({
      storage,
      fetchFn,
      now: () => 1_000 + WATCHLIST_STALE_AFTER_MS + 1,
    });

    await store.setItem(breakingBad, true);
    expect(fetchFn).not.toHaveBeenCalled();

    const syncResult = await store.ensureSynced();
    expect(syncResult.status).toBe('error');
    if (syncResult.status === 'error') {
      expect(syncResult.error.kind).toBe('rate_limit');
      expect(syncResult.error.rateLimitScope).toBe('daily');
    }
    // Single request to last_activities, zero retries.
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect((await store.getSnapshot())?.ids).toEqual(['movie:693134', 'show:1396']);
  });

  it('guards in-flight sync against clear() on sign-out and clears prefix in clearAuthStorage', async () => {
    const storage = createMemoryStorage();
    let resolveActivities!: (res: Response) => void;
    const fetchFn = vi.fn<typeof fetch>(() => {
      return new Promise<Response>((resolve) => {
        resolveActivities = resolve;
      });
    });

    const store = createWatchedSnapshotStore({ storage, fetchFn });
    const pendingSync = store.ensureSynced();
    await Promise.resolve();
    await store.clear();
    resolveActivities(jsonResponse({ watched_at: '2026-12-23T12:00:00.000Z' }));

    const result = await pendingSync;
    expect(result.status).toBe('error');
    expect(await store.getSnapshot()).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);

    // Prefix cleanup via clearAuthStorage.
    const authStorage = createMemoryStorage({
      [`${WATCHED_STORAGE_PREFIX}snapshot_v1`]: { ids: ['movie:693134'] },
    });
    await setStoredTokens(authStorage, {
      accessToken: 'tok',
      expiresAt: Date.now() + 60_000,
    });
    await clearAuthStorage(authStorage);
    expect(authStorage.data[`${WATCHED_STORAGE_PREFIX}snapshot_v1`]).toBeUndefined();
  });

  it('shares a single /sync/last_activities call across watchlist and watched stores', async () => {
    const storage = createMemoryStorage();
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const urlStr = String(url);
      if (urlStr.endsWith('/sync/last_activities')) {
        return jsonResponse({
          watchlisted_at: '2026-12-23T10:00:00.000Z',
          watched_at: '2026-12-23T11:00:00.000Z',
        });
      }
      if (urlStr.includes('/watchlist/items')) {
        return jsonResponse({ movies: [{ tmdb: 693134 }], shows: [] });
      }
      if (urlStr.includes('/sync/watched')) {
        return jsonResponse({ movies: [], shows: [{ tmdb: 1396 }] });
      }
      throw new Error(`Unexpected URL: ${urlStr}`);
    });

    const lastActivities = createLastActivitiesCache({ fetchFn });
    const watchlistStore = createWatchlistSnapshotStore({
      storage,
      fetchFn,
      fetchLastActivities: (opts) => lastActivities.fetch(opts),
    });
    const watchedStore = createWatchedSnapshotStore({
      storage,
      fetchFn,
      fetchLastActivities: (opts) => lastActivities.fetch(opts),
    });

    await Promise.all([
      watchlistStore.ensureSynced(),
      watchedStore.ensureSynced(),
    ]);

    const activityCalls = fetchFn.mock.calls.filter(([url]) =>
      String(url).endsWith('/sync/last_activities'),
    );
    expect(activityCalls).toHaveLength(1);
    expect(await watchlistStore.hasItem(dune)).toBe(true);
    expect(await watchedStore.hasItem(breakingBad)).toBe(true);
  });
});

describe('cache stripping, coordinator hydration, and watched toggle', () => {
  it('strips watched alongside inWatchlist in toCacheableLookupResult', () => {
    const resolved: MediaLookupResult = {
      status: 'resolved',
      candidate: { ...dune, inWatchlist: true, watched: true },
      inWatchlist: true,
      source: 'imdb',
    };
    const cachedResolved = toCacheableLookupResult(resolved);
    expect(cachedResolved).toEqual({
      status: 'resolved',
      candidate: dune,
      inWatchlist: false,
      source: 'imdb',
    });

    const ambiguous: MediaLookupResult = {
      status: 'ambiguous',
      candidates: [
        { ...dune, inWatchlist: true, watched: true },
        { ...breakingBad, inWatchlist: false, watched: true },
      ],
      query: 'Dune',
    };
    const cachedAmbiguous = toCacheableLookupResult(ambiguous);
    expect(cachedAmbiguous).toEqual({
      status: 'ambiguous',
      candidates: [dune, breakingBad],
      query: 'Dune',
    });
  });

  it('hydrates watched live on fresh and cached resolved/ambiguous results and toggles with 0 refetches', async () => {
    const storage = createMemoryStorage();
    const cache = createMediaLookupCache({ storage });
    const watchlistSet = new Set<string>(['movie:693134']);
    const watchedSet = new Set<string>(['show:1396']);

    const watchlistStore = {
      hasItem: vi.fn(async (c: MediaCandidate) =>
        watchlistSet.has(`${c.mediaType}:${c.tmdbId}`),
      ),
      setItem: vi.fn(async (c: MediaCandidate, present: boolean) => {
        const key = `${c.mediaType}:${c.tmdbId}`;
        if (present) watchlistSet.add(key);
        else watchlistSet.delete(key);
      }),
    };
    const watchedStore = {
      hasItem: vi.fn(async (c: MediaCandidate) =>
        watchedSet.has(`${c.mediaType}:${c.tmdbId}`),
      ),
      setItem: vi.fn(async (c: MediaCandidate, present: boolean) => {
        const key = `${c.mediaType}:${c.tmdbId}`;
        if (present) watchedSet.add(key);
        else watchedSet.delete(key);
      }),
    };

    const client = {
      lookupByImdbId: vi.fn(async () => ({
        status: 'resolved' as const,
        candidate: dune,
        source: 'imdb' as const,
      })),
      updateWatchlist: vi.fn(async () => undefined),
      updateWatched: vi.fn(async () => undefined),
    };

    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client,
      watchlistStore,
      watchedStore,
      cache,
      fallbackSearch: async () => ({
        status: 'ambiguous',
        candidates: [dune, breakingBad],
        query: 'Drama',
      }),
    });

    // Fresh resolved lookup.
    const first = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      imdbId: 'tt15239678',
      mediaTypeHint: 'movie',
    });
    expect(first).toEqual({
      status: 'resolved',
      candidate: { ...dune, inWatchlist: true, watched: false },
      inWatchlist: true,
      source: 'imdb',
    });

    // Toggle watched on Dune: updates watchedStore and preserves inWatchlist.
    const toggled = await coordinator.toggleWatched({
      action: 'mark',
      candidate: { ...dune, inWatchlist: true, watched: false },
    });
    expect(toggled).toEqual({
      ok: true,
      action: 'mark',
      watched: true,
      candidate: { ...dune, inWatchlist: true, watched: true },
    });
    expect(client.updateWatched).toHaveBeenCalledTimes(1);
    expect(watchedStore.setItem).toHaveBeenCalledWith(
      expect.objectContaining({ tmdbId: 693134 }),
      true,
    );

    // Cached resolved lookup reflects updated watched state (0 new lookup calls).
    const cachedHit = await coordinator.lookupMedia({
      title: 'Dune: Part Two',
      imdbId: 'tt15239678',
      mediaTypeHint: 'movie',
    });
    expect(client.lookupByImdbId).toHaveBeenCalledTimes(1);
    expect(cachedHit).toEqual({
      status: 'resolved',
      candidate: { ...dune, inWatchlist: true, watched: true },
      inWatchlist: true,
      source: 'imdb',
    });

    // Ambiguous fresh + cached reads hydrate watched live.
    const ambiguousFresh = await coordinator.lookupMedia({
      title: 'Drama',
      mediaTypeHint: 'any',
    });
    expect(ambiguousFresh.status).toBe('ambiguous');
    if (ambiguousFresh.status === 'ambiguous') {
      expect(ambiguousFresh.candidates).toEqual([
        { ...dune, inWatchlist: true, watched: true },
        { ...breakingBad, inWatchlist: false, watched: true },
      ]);
    }

    watchedSet.delete('movie:693134');
    const ambiguousCached = await coordinator.lookupMedia({
      title: 'Drama',
      mediaTypeHint: 'any',
    });
    expect(ambiguousCached.status).toBe('ambiguous');
    if (ambiguousCached.status === 'ambiguous') {
      expect(ambiguousCached.candidates).toEqual([
        { ...dune, inWatchlist: true, watched: false },
        { ...breakingBad, inWatchlist: false, watched: true },
      ]);
    }
  });

  it('returns unauthorized when signed out and surfaces 429 without retrying', async () => {
    let signedIn = false;
    const fetchFn = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        { error: 'API rate limit exceeded!' },
        { status: 429, headers: { 'Retry-After': '45' } },
      ),
    );
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => signedIn,
      client: createMdblistClient({ fetchFn }),
    });

    const unauth = await coordinator.toggleWatched({
      action: 'mark',
      candidate: dune,
    });
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) {
      expect(unauth.error.kind).toBe('unauthorized');
    }
    expect(fetchFn).not.toHaveBeenCalled();

    signedIn = true;
    const rateLimited = await coordinator.toggleWatched({
      action: 'mark',
      candidate: dune,
    });
    expect(rateLimited.ok).toBe(false);
    if (!rateLimited.ok) {
      expect(rateLimited.error.kind).toBe('rate_limit');
      expect(rateLimited.error.retryAfterSeconds).toBe(45);
    }
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('hydrates watched alongside inWatchlist in createMdblistSearch', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        search: [
          {
            type: 'movie',
            title: 'Dune: Part Two',
            year: 2024,
            ids: { imdbid: 'tt15239678', tmdbid: 693134 },
          },
        ],
        total: 1,
      }),
    );

    const search = createMdblistSearch({
      fetchFn,
      watchlistStore: { hasItem: async () => true },
      watchedStore: { hasItem: async () => true },
    });

    const results = await search.searchCandidates('Dune');
    expect(results).toEqual([
      expect.objectContaining({
        title: 'Dune: Part Two',
        inWatchlist: true,
        watched: true,
      }),
    ]);
  });
});

describe('WATCHED_TOGGLE message validation and WatchlistCard UI', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    render(null, host);
    host.remove();
  });

  it('validates WATCHED_TOGGLE runtime messages strictly', () => {
    expect(
      isExtensionMessage({
        type: 'WATCHED_TOGGLE',
        payload: { action: 'mark', candidate: dune },
      }),
    ).toBe(true);
    expect(
      isExtensionMessage({
        type: 'WATCHED_TOGGLE',
        payload: { action: 'unmark', candidate: breakingBad },
      }),
    ).toBe(true);
    expect(
      isExtensionMessage({
        type: 'WATCHED_TOGGLE',
        payload: { action: 'add', candidate: dune },
      }),
    ).toBe(false);
    expect(
      isExtensionMessage({
        type: 'WATCHED_TOGGLE',
        payload: { action: 'mark', candidate: { mediaType: 'episode', title: 'X' } },
      }),
    ).toBe(false);
    expect(isExtensionMessage({ type: 'WATCHED_TOGGLE' })).toBe(false);
  });

  it('renders Mark watched / Watched / busy toggle with ARIA and callbacks', () => {
    const onToggleWatchlist = vi.fn();
    const onToggleWatched = vi.fn();
    const noop = vi.fn();

    render(
      h(WatchlistCard, {
        state: { kind: 'ready', candidate: { ...dune, watched: false } },
        onToggleWatchlist,
        onToggleWatched,
        onSignInClick: noop,
        onDismissError: noop,
        onOpenPicker: noop,
      }),
      host,
    );

    const markBtn = host.querySelector<HTMLButtonElement>('.gtm-btn-watched')!;
    expect(markBtn.textContent).toContain('Mark watched');
    expect(markBtn.getAttribute('aria-pressed')).toBe('false');
    expect(markBtn.getAttribute('aria-label')).toBe(
      'Mark Dune: Part Two as watched on MDBList',
    );
    expect(host.querySelector('.gtm-footer-row')?.textContent).toContain('Open on MDBList');
    expect(host.querySelector('.gtm-footer-row')?.textContent).toContain('Wrong match?');

    markBtn.click();
    expect(onToggleWatched).toHaveBeenCalledWith('mark', { ...dune, watched: false });

    // Watched state with hover/focus affordance.
    render(
      h(WatchlistCard, {
        state: { kind: 'in_watchlist', candidate: { ...dune, watched: true } },
        onToggleWatchlist,
        onToggleWatched,
        onSignInClick: noop,
        onDismissError: noop,
        onOpenPicker: noop,
      }),
      host,
    );

    const watchedBtn = host.querySelector<HTMLButtonElement>('.gtm-btn-watched-active')!;
    expect(watchedBtn.getAttribute('aria-pressed')).toBe('true');
    expect(watchedBtn.getAttribute('aria-label')).toBe(
      'Watched. Remove Dune: Part Two from MDBList watched history.',
    );
    expect(watchedBtn.querySelector('.gtm-watched-default')?.textContent).toContain('Watched');
    expect(watchedBtn.querySelector('.gtm-watched-hover')?.textContent).toContain(
      'Remove watched',
    );
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Marked as watched.');

    watchedBtn.click();
    expect(onToggleWatched).toHaveBeenCalledWith('unmark', { ...dune, watched: true });

    // Busy saving state sets aria-busy and disables both action buttons.
    render(
      h(WatchlistCard, {
        state: {
          kind: 'ready',
          candidate: { ...dune, watched: false },
          watchedSaving: 'mark',
        },
        onToggleWatchlist,
        onToggleWatched,
        onSignInClick: noop,
        onDismissError: noop,
      }),
      host,
    );

    expect(host.querySelector('.gtm-card')?.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector<HTMLButtonElement>('.gtm-btn-watchlist')?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('.gtm-btn-watched')?.disabled).toBe(true);
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Marking Dune: Part Two as watched.',
    );
  });
});
