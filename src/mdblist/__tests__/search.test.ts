import { h, render, type ComponentChild } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DisambiguationPicker,
  getMdblistItemUrl,
} from '../../content/DisambiguationPicker';
import { WatchlistCard } from '../../content/WatchlistCard';
import { isExtensionMessage } from '../../shared/messages';
import { createMdblistClient } from '../client';
import { createMediaCoordinator } from '../coordinator';
import {
  createMdblistSearch,
  isHighConfidenceMatch,
  normalizeTitleForMatch,
} from '../search';
import type { MediaCandidate, WatchlistMembershipStore } from '../types';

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

function flushEffects(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      setTimeout(resolve, 0);
    });
  });
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('Fallback search routing & confidence matching', () => {
  it('routes missing imdbId to GET /search/any?query=&year=&limit=10 and auto-resolves exact single match', async () => {
    const fetchFn = vi.fn(async (_url: string | URL) =>
      jsonResponse({
        search: [
          {
            type: 'movie',
            title: 'Dune: Part Two',
            year: 2024,
            score: 85,
            ids: {
              imdbid: 'tt15239678',
              tmdbid: 693134,
              mdblist: '123456',
            },
          },
        ],
        total: 1,
      }),
    );

    const search = createMdblistSearch({ fetchFn });
    const client = createMdblistClient({ fetchFn });
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client,
      fallbackSearch: (input) => search.fallbackSearch(input),
    });

    const result = await coordinator.lookupMedia({
      title: 'Dune Part Two',
      year: 2024,
      mediaTypeHint: 'movie',
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0]?.[0]).toBe(
      'https://api.mdblist.com/search/any?query=Dune+Part+Two&year=2024&limit=10',
    );
    expect(result).toEqual({
      status: 'resolved',
      source: 'search',
      inWatchlist: false,
      candidate: {
        mediaType: 'movie',
        title: 'Dune: Part Two',
        year: 2024,
        imdbId: 'tt15239678',
        tmdbId: 693134,
        mdblistId: '123456',
        score: 85,
        inWatchlist: false,
      },
    });
  });

  it('omits year parameter when query year is undefined', async () => {
    const fetchFn = vi.fn(async (_url: string | URL) =>
      jsonResponse({
        search: [
          {
            type: 'show',
            title: 'Severance',
            year: 2022,
            ids: {
              imdbid: 'tt11280740',
              tmdbid: 95396,
              mdblist: 4411,
            },
          },
        ],
        total: 1,
      }),
    );

    const search = createMdblistSearch({ fetchFn });
    const result = await search.fallbackSearch({
      title: 'Severance',
      mediaTypeHint: 'show',
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0]?.[0]).toBe(
      'https://api.mdblist.com/search/any?query=Severance&limit=10',
    );
    expect(result.status).toBe('resolved');
  });

  it('falls back to GET /search/any when exact IMDb lookup returns 404', async () => {
    const fetchFn = vi.fn(async (url: string | URL) => {
      const target = String(url);
      if (target.includes('/imdb/movie/tt9999999/')) {
        return jsonResponse({ error: 'Item not found' }, { status: 404 });
      }
      return jsonResponse({
        search: [
          {
            type: 'movie',
            title: 'Heat',
            year: 1995,
            score: 84,
            ids: { imdbid: 'tt0113277', tmdbid: 949, mdblist: '501' },
          },
          {
            type: 'movie',
            title: 'Heat',
            year: 1986,
            score: 58,
            ids: { imdbid: 'tt0093164', tmdbid: 16216, mdblist: '502' },
          },
        ],
        total: 2,
      });
    });

    const watchlistStore: WatchlistMembershipStore = {
      hasItem: vi.fn(async (candidate) => candidate.tmdbId === 949),
    };
    const searchWithWatchlist = createMdblistSearch({
      fetchFn,
      watchlistStore,
    });
    const client = createMdblistClient({ fetchFn });
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client,
      watchlistStore,
      fallbackSearch: (input) => searchWithWatchlist.fallbackSearch(input),
    });

    const result = await coordinator.lookupMedia({
      title: 'Heat',
      year: 1995,
      imdbId: 'tt9999999',
      mediaTypeHint: 'movie',
    });

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      status: 'ambiguous',
      query: 'Heat',
      year: 1995,
      candidates: [
        {
          mediaType: 'movie',
          title: 'Heat',
          year: 1995,
          imdbId: 'tt0113277',
          tmdbId: 949,
          mdblistId: '501',
          score: 84,
          inWatchlist: true,
        },
        {
          mediaType: 'movie',
          title: 'Heat',
          year: 1986,
          imdbId: 'tt0093164',
          tmdbId: 16216,
          mdblistId: '502',
          score: 58,
          inWatchlist: false,
        },
      ],
    });
  });

  it('filters out episode and season items from /search/any results', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({
        search: [
          {
            type: 'episode',
            title: 'Ozymandias',
            year: 2013,
            ids: { imdbid: 'tt2301451', tmdbid: 62161 },
          },
          {
            type: 'season',
            title: 'Breaking Bad Season 5',
            year: 2012,
            ids: { tmdbid: 3577 },
          },
          {
            type: 'show',
            title: 'Breaking Bad',
            year: 2008,
            score: 92,
            ids: { imdbid: 'tt0903747', tmdbid: 1396, mdblist: 9988 },
          },
        ],
        total: 3,
      }),
    );

    const search = createMdblistSearch({ fetchFn });
    const result = await search.fallbackSearch({
      title: 'Breaking Bad',
      year: 2008,
      mediaTypeHint: 'show',
    });

    expect(result.status).toBe('resolved');
    if (result.status === 'resolved') {
      expect(result.candidate.title).toBe('Breaking Bad');
      expect(result.candidate.mediaType).toBe('show');
    }
  });

  it('returns not_found when only episode/season entries or zero results remain', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({
        search: [
          { type: 'episode', title: 'Pilot', year: 2024, ids: { imdbid: 'tt1111111' } },
          { type: 'season', title: 'Season 1', year: 2024, ids: { tmdbid: 222 } },
        ],
        total: 2,
      }),
    );

    const search = createMdblistSearch({ fetchFn });
    const result = await search.fallbackSearch({
      title: 'Pilot',
      year: 2024,
      mediaTypeHint: 'show',
    });

    expect(result).toEqual({
      status: 'not_found',
      query: 'Pilot',
      year: 2024,
    });
  });

  it('evaluates title and year (±1) confidence accurately', () => {
    expect(normalizeTitleForMatch("Don't Look Up!")).toBe('dont look up');
    expect(normalizeTitleForMatch('Spider-Man:   Homecoming')).toBe(
      'spider man homecoming',
    );

    const candidate: MediaCandidate = {
      mediaType: 'movie',
      title: 'Dune: Part Two',
      year: 2024,
    };

    expect(isHighConfidenceMatch(candidate, 'Dune Part Two', 2024)).toBe(true);
    expect(isHighConfidenceMatch(candidate, 'dune part two', 2023)).toBe(true);
    expect(isHighConfidenceMatch(candidate, 'dune part two', 2025)).toBe(true);
    expect(isHighConfidenceMatch(candidate, 'dune part two', 2022)).toBe(false);
    expect(isHighConfidenceMatch(candidate, 'Dune', 2024)).toBe(false);
    expect(isHighConfidenceMatch(candidate, 'Dune Part Two', undefined)).toBe(true);
    expect(
      isHighConfidenceMatch(
        { mediaType: 'movie', title: 'Dune' },
        'Dune',
        2021,
      ),
    ).toBe(false);
  });

  it('opens picker (ambiguous) for single fuzzy title or year off by more than 1', async () => {
    const fuzzyFetch = vi.fn(async () =>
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

    const fuzzySearch = createMdblistSearch({ fetchFn: fuzzyFetch });
    const fuzzyResult = await fuzzySearch.fallbackSearch({
      title: 'Dune 2',
      year: 2024,
      mediaTypeHint: 'movie',
    });
    expect(fuzzyResult.status).toBe('ambiguous');

    const yearMismatchResult = await fuzzySearch.fallbackSearch({
      title: 'Dune: Part Two',
      year: 2021,
      mediaTypeHint: 'movie',
    });
    expect(yearMismatchResult.status).toBe('ambiguous');
  });

  it('hydrates inWatchlist on single auto-resolved match and manual search never auto-picks', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({
        search: [
          {
            type: 'movie',
            title: 'Arrival',
            year: 2016,
            ids: { imdbid: 'tt2543164', tmdbid: 329865, mdblist: '888' },
          },
        ],
        total: 1,
      }),
    );

    const watchlistStore: WatchlistMembershipStore = {
      hasItem: vi.fn(async () => true),
    };

    const search = createMdblistSearch({ fetchFn, watchlistStore });

    const auto = await search.fallbackSearch({
      title: 'Arrival',
      year: 2016,
      mediaTypeHint: 'movie',
    });
    expect(auto.status).toBe('resolved');
    if (auto.status === 'resolved') {
      expect(auto.inWatchlist).toBe(true);
      expect(auto.candidate.inWatchlist).toBe(true);
    }

    const manual = await search.searchManual('Arrival');
    expect(manual.status).toBe('ambiguous');
    if (manual.status === 'ambiguous') {
      expect(manual.candidates).toHaveLength(1);
      expect(manual.candidates[0]?.inWatchlist).toBe(true);
    }
  });

  it('propagates 429 rate-limit error without retrying', async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(
        { error: 'API rate limit exceeded!' },
        { status: 429, headers: { 'Retry-After': '120' } },
      ),
    );

    const search = createMdblistSearch({ fetchFn });
    const client = createMdblistClient({ fetchFn });
    const coordinator = createMediaCoordinator({
      isSignedIn: async () => true,
      client,
      fallbackSearch: (input) => search.fallbackSearch(input),
    });

    const result = await coordinator.lookupMedia({
      title: 'Dune',
      year: 2021,
      mediaTypeHint: 'movie',
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      status: 'error',
      error: {
        kind: 'rate_limit',
        status: 429,
        retryAfterSeconds: 120,
        rateLimitScope: 'short_window',
        message: 'MDBList 5-minute rate limit reached. Try again in 2 min.',
      },
    });
  });

  it('validates MEDIA_SEARCH runtime messages', () => {
    expect(
      isExtensionMessage({
        type: 'MEDIA_SEARCH',
        payload: { query: 'Dune' },
      }),
    ).toBe(true);

    expect(
      isExtensionMessage({
        type: 'MEDIA_SEARCH',
        payload: { query: 'Dune', year: 2021 },
      }),
    ).toBe(true);

    expect(
      isExtensionMessage({
        type: 'MEDIA_SEARCH',
        payload: { query: '   ' },
      }),
    ).toBe(false);

    expect(
      isExtensionMessage({
        type: 'MEDIA_SEARCH',
        payload: { query: 'Dune', year: Number.NaN },
      }),
    ).toBe(false);

    expect(
      isExtensionMessage({
        type: 'MEDIA_SEARCH',
      }),
    ).toBe(false);
  });
});

describe('DisambiguationPicker & WatchlistCard DOM behavior', () => {
  const containers: HTMLElement[] = [];

  afterEach(() => {
    for (const container of containers) {
      render(null, container);
      container.remove();
    }
    containers.length = 0;
  });

  function mount(node: ComponentChild): HTMLElement {
    const container = document.createElement('div');
    document.body.appendChild(container);
    containers.push(container);
    render(node, container);
    return container;
  }

  const sampleCandidates: MediaCandidate[] = [
    {
      mediaType: 'movie',
      title: 'The Office',
      year: 2015,
      imdbId: 'tt4398222',
      score: 64,
      inWatchlist: false,
    },
    {
      mediaType: 'show',
      title: 'The Office',
      year: 2005,
      imdbId: 'tt0386676',
      score: 89,
      posterUrl: 'https://image.tmdb.org/t/p/w154/office.jpg',
      inWatchlist: true,
    },
  ];

  it('builds safe external MDBList URLs preferring mdblistId', () => {
    expect(
      getMdblistItemUrl({
        mediaType: 'movie',
        title: 'Kaakan',
        mdblistId: '2ztcv',
        imdbId: 'tt4602608',
      }),
    ).toBe('https://mdblist.com/movie/2ztcv');
    expect(getMdblistItemUrl(sampleCandidates[0]!)).toBe(
      'https://mdblist.com/movie/tt4398222',
    );
    expect(getMdblistItemUrl(sampleCandidates[1]!)).toBe(
      'https://mdblist.com/show/tt0386676',
    );
    expect(
      getMdblistItemUrl({ mediaType: 'movie', title: 'Unknown Film' }),
    ).toBe('https://mdblist.com/?q=Unknown%20Film');
  });

  it('renders text-first rows without broken poster placeholders and shows badges & saved state', () => {
    const container = mount(
      h(DisambiguationPicker, {
        initialQuery: 'The Office',
        candidates: sampleCandidates,
        hasSearched: true,
        onSearch: vi.fn(),
        onSelect: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    const options = container.querySelectorAll('[role="option"]');
    expect(options).toHaveLength(2);

    // First row has no posterUrl -> zero <img> elements rendered.
    expect(options[0]?.querySelectorAll('img')).toHaveLength(0);
    expect(options[0]?.textContent).toContain('Movie');
    expect(options[0]?.textContent).toContain('2015');
    expect(options[0]?.textContent).toContain('Score 64');
    expect(options[0]?.textContent).toContain('IMDb tt4398222');
    expect(options[0]?.textContent).not.toContain('Saved');

    // Second row has posterUrl -> renders <img>, TV show badge, and Saved badge.
    const posterImg = options[1]?.querySelector('img');
    expect(posterImg?.getAttribute('src')).toBe(
      'https://image.tmdb.org/t/p/w154/office.jpg',
    );
    expect(options[1]?.textContent).toContain('TV show');
    expect(options[1]?.textContent).toContain('Saved');

    const links = container.querySelectorAll<HTMLAnchorElement>('a.gtm-picker-external');
    expect(links).toHaveLength(2);
    expect(links[0]?.getAttribute('href')).toBe('https://mdblist.com/movie/tt4398222');
    expect(links[0]?.getAttribute('target')).toBe('_blank');
    expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('supports ArrowDown, ArrowUp, Enter selection, search submit, and Escape close', async () => {
    const onSearch = vi.fn();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    const container = mount(
      h(DisambiguationPicker, {
        initialQuery: 'The Office',
        candidates: sampleCandidates,
        hasSearched: true,
        onSearch,
        onSelect,
        onClose,
      }),
    );
    await flushMicrotasks();

    const dialog = container.querySelector<HTMLElement>('[role="dialog"]')!;
    const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    const options = container.querySelectorAll('[role="option"]');

    // Pressing Enter in input with no highlighted row submits search.
    const form = container.querySelector('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSearch).toHaveBeenCalledWith('The Office');

    // ArrowDown highlights row 0, then row 1; ArrowUp returns to row 0.
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await flushMicrotasks();
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await flushMicrotasks();
    expect(options[1]?.getAttribute('aria-selected')).toBe('true');

    // Enter selects active row 1.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith(sampleCandidates[1]);

    // ArrowUp moves back to row 0.
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await flushMicrotasks();
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');

    // Escape closes picker and requests focus restoration.
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it('dismisses on click outside Shadow DOM without dismissing clicks inside the shadow root', async () => {
    const onClose = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const mountPoint = document.createElement('div');
    shadow.appendChild(mountPoint);

    render(
      h(DisambiguationPicker, {
        initialQuery: 'The Office',
        candidates: sampleCandidates,
        hasSearched: true,
        onSearch: vi.fn(),
        onSelect: vi.fn(),
        onClose,
      }),
      mountPoint,
    );
    await flushEffects();

    const dialog = shadow.querySelector('[role="dialog"]')!;
    dialog.dispatchEvent(
      new Event('pointerdown', { bubbles: true, composed: true }),
    );
    expect(onClose).not.toHaveBeenCalled();

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.dispatchEvent(
      new Event('pointerdown', { bubbles: true, composed: true }),
    );
    expect(onClose).toHaveBeenCalledWith(false);

    render(null, mountPoint);
    host.remove();
    outside.remove();
  });

  it('renders ambiguous, not_found, and wrong match triggers on WatchlistCard', () => {
    const onOpenPicker = vi.fn();

    const ambiguousContainer = mount(
      h(WatchlistCard, {
        state: {
          kind: 'ambiguous',
          query: 'The Office',
          candidates: sampleCandidates,
        },
        onToggleWatchlist: vi.fn(),
        onSignInClick: vi.fn(),
        onDismissError: vi.fn(),
        onOpenPicker,
      }),
    );

    const chooseBtn = ambiguousContainer.querySelector<HTMLButtonElement>('button')!;
    expect(chooseBtn.textContent).toContain('Choose match (2)');
    chooseBtn.click();
    expect(onOpenPicker).toHaveBeenCalledWith('ambiguous');

    const notFoundContainer = mount(
      h(WatchlistCard, {
        state: { kind: 'not_found', query: 'Obscure Film' },
        onToggleWatchlist: vi.fn(),
        onSignInClick: vi.fn(),
        onDismissError: vi.fn(),
        onOpenPicker,
      }),
    );

    expect(notFoundContainer.textContent).toContain('Not found on MDBList.');
    const searchBtn = notFoundContainer.querySelector<HTMLButtonElement>('button')!;
    expect(searchBtn.textContent).toContain('Search MDBList');
    searchBtn.click();
    expect(onOpenPicker).toHaveBeenCalledWith('manual_search');

    const readyContainer = mount(
      h(WatchlistCard, {
        state: { kind: 'ready', candidate: sampleCandidates[0]! },
        onToggleWatchlist: vi.fn(),
        onSignInClick: vi.fn(),
        onDismissError: vi.fn(),
        onOpenPicker,
      }),
    );

    const wrongMatchBtn = readyContainer.querySelector<HTMLButtonElement>(
      '[data-gtm-picker-trigger]',
    )!;
    expect(wrongMatchBtn.textContent).toContain('Wrong match?');
    wrongMatchBtn.click();
    expect(onOpenPicker).toHaveBeenCalledWith('wrong_match');

    const cleanCard = mount(
      h(WatchlistCard, {
        state: {
          kind: 'ready',
          candidate: {
            mediaType: 'movie',
            title: 'Kaakan',
            year: 2015,
            mdblistId: '2ztcv',
            imdbId: 'tt4602608',
            score: 0,
          },
        },
        onToggleWatchlist: vi.fn(),
        onSignInClick: vi.fn(),
        onDismissError: vi.fn(),
        onOpenPicker,
      }),
    );

    expect(cleanCard.textContent).toContain('Kaakan (2015)');
    expect(cleanCard.textContent).not.toContain('Score 0');
    expect(cleanCard.textContent).not.toContain('tt4602608');
    const externalLink = cleanCard.querySelector<HTMLAnchorElement>('a.gtm-external-link')!;
    expect(externalLink).not.toBeNull();
    expect(externalLink.textContent).toContain('Open on MDBList');
    expect(externalLink.getAttribute('href')).toBe('https://mdblist.com/movie/2ztcv');
  });
});
