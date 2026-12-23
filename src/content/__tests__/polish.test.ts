import { h, render, type ComponentChild } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sendMessageMock, storageOnChangedAddMock, storageOnChangedRemoveMock } =
  vi.hoisted(() => ({
    sendMessageMock: vi.fn(),
    storageOnChangedAddMock: vi.fn(),
    storageOnChangedRemoveMock: vi.fn(),
  }));

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: {
      sendMessage: sendMessageMock,
    },
    storage: {
      onChanged: {
        addListener: storageOnChangedAddMock,
        removeListener: storageOnChangedRemoveMock,
      },
    },
  },
}));

import { clearAuthStorage, setStoredTokens } from '../../auth/storage';
import type { StorageAreaLike } from '../../auth/types';
import contentScript from '../../entrypoints/content';
import {
  DARK_THEME_VARS,
  LIGHT_THEME_VARS,
  SHADOW_HOST_ATTRIBUTE,
  detectGoogleMedia,
  detectGoogleTheme,
  mountCard,
  unmountCard,
} from '../../google';
import {
  MOVIE_WITH_IMDB_SPLIT_LAYOUT,
  NARROW_VIEWPORT_NO_RHS,
} from '../../google/__tests__/fixtures';
import { isExtensionMessage } from '../../shared/messages';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  getSettings,
  setSettings,
} from '../../shared/settings';
import type { MediaCandidate } from '../../shared/types';
import { DisambiguationPicker } from '../DisambiguationPicker';
import { WATCHLIST_CARD_STYLES } from '../cardStyles';
import { WatchlistCard } from '../WatchlistCard';

function createMemoryStorage(initial: Record<string, unknown> = {}): StorageAreaLike {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    async get(keys) {
      if (keys === null || keys === undefined) {
        return Object.fromEntries(data.entries());
      }
      if (typeof keys === 'string') {
        return data.has(keys) ? { [keys]: data.get(keys) } : {};
      }
      if (Array.isArray(keys)) {
        const out: Record<string, unknown> = {};
        for (const key of keys) {
          if (data.has(key)) out[key] = data.get(key);
        }
        return out;
      }
      const out: Record<string, unknown> = {};
      for (const [key, fallback] of Object.entries(keys)) {
        out[key] = data.has(key) ? data.get(key) : fallback;
      }
      return out;
    },
    async set(items) {
      for (const [key, value] of Object.entries(items)) {
        data.set(key, value);
      }
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) {
        data.delete(key);
      }
    },
  };
}

function flushAsync(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function flushEffects(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      setTimeout(resolve, 0);
    });
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

const SAMPLE_MOVIE: MediaCandidate = {
  mediaType: 'movie',
  title: 'Inception',
  year: 2010,
  imdbId: 'tt1375666',
  tmdbId: 27205,
  score: 88,
};

const SECOND_MOVIE: MediaCandidate = {
  mediaType: 'movie',
  title: 'Interstellar',
  year: 2014,
  imdbId: 'tt0816692',
  tmdbId: 157336,
  score: 86,
};

describe('settings persistence and message contracts', () => {
  it('defaults lazyLookup to false, persists updates, and ignores invalid stored data', async () => {
    const storage = createMemoryStorage();
    expect(await getSettings(storage)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.lazyLookup).toBe(false);

    const updated = await setSettings(storage, { lazyLookup: true });
    expect(updated).toEqual({ lazyLookup: true });
    expect(await getSettings(storage)).toEqual({ lazyLookup: true });

    const corrupt = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: { lazyLookup: 'yes' },
    });
    expect(await getSettings(corrupt)).toEqual({ lazyLookup: false });
  });

  it('preserves user settings across sign-out storage cleanup', async () => {
    const storage = createMemoryStorage({
      mdblist_watchlist_snapshot_v1: { movies: [1] },
      mdblist_cache_imdb_tt1375666: { value: {} },
    });

    await setStoredTokens(storage, {
      accessToken: 'token-123',
      expiresAt: Date.now() + 60_000,
    });
    await setSettings(storage, { lazyLookup: true });

    await clearAuthStorage(storage);

    expect(await getSettings(storage)).toEqual({ lazyLookup: true });
    const remaining = await storage.get(null);
    expect(remaining.mdblist_auth_tokens).toBeUndefined();
    expect(remaining.mdblist_watchlist_snapshot_v1).toBeUndefined();
    expect(remaining.mdblist_cache_imdb_tt1375666).toBeUndefined();
  });

  it('validates SETTINGS_GET and SETTINGS_UPDATE runtime messages', () => {
    expect(isExtensionMessage({ type: 'SETTINGS_GET' })).toBe(true);
    expect(
      isExtensionMessage({
        type: 'SETTINGS_UPDATE',
        payload: { lazyLookup: true },
      }),
    ).toBe(true);
    expect(
      isExtensionMessage({
        type: 'SETTINGS_UPDATE',
        payload: { lazyLookup: 'nope' },
      }),
    ).toBe(false);
    expect(isExtensionMessage({ type: 'SETTINGS_UPDATE' })).toBe(false);
  });
});

describe('lazy lookup content script behavior', () => {
  let invalidatedCallbacks: Array<() => void> = [];

  beforeEach(() => {
    document.body.innerHTML = '';
    unmountCard(document);
    sendMessageMock.mockReset();
    storageOnChangedAddMock.mockReset();
    storageOnChangedRemoveMock.mockReset();
    invalidatedCallbacks = [];
  });

  afterEach(() => {
    for (const fn of invalidatedCallbacks) {
      fn();
    }
    unmountCard(document);
    document.body.innerHTML = '';
  });

  function startContent() {
    const fakeCtx = {
      onInvalidated(cb: () => void) {
        invalidatedCallbacks.push(cb);
      },
    };
    contentScript.main(
      fakeCtx as unknown as NonNullable<Parameters<typeof contentScript.main>[0]>,
    );
  }

  it('makes 0 MEDIA_LOOKUP calls when lazyLookup is true until user clicks Check MDBList', async () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    sendMessageMock.mockImplementation(async (message: { type: string }) => {
      if (message.type === 'SETTINGS_GET') {
        return { lazyLookup: true };
      }
      if (message.type === 'MEDIA_LOOKUP') {
        return {
          status: 'resolved',
          candidate: SAMPLE_MOVIE,
          inWatchlist: false,
          source: 'imdb',
        };
      }
      return undefined;
    });

    startContent();
    await flushAsync();
    await flushAsync();

    const lookupCallsBefore = sendMessageMock.mock.calls.filter(
      ([msg]) => (msg as { type: string }).type === 'MEDIA_LOOKUP',
    );
    expect(lookupCallsBefore).toHaveLength(0);

    const host = document.querySelector<HTMLElement>(`[${SHADOW_HOST_ATTRIBUTE}]`);
    expect(host?.shadowRoot).not.toBeNull();
    const checkButton = host!.shadowRoot!.querySelector<HTMLButtonElement>('button');
    expect(checkButton?.textContent).toContain('Check MDBList');

    checkButton!.click();
    await flushAsync();
    await flushAsync();

    const lookupCallsAfter = sendMessageMock.mock.calls.filter(
      ([msg]) => (msg as { type: string }).type === 'MEDIA_LOOKUP',
    );
    expect(lookupCallsAfter).toHaveLength(1);
    expect(host!.shadowRoot!.textContent).toContain('Add to watchlist');
  });

  it('runs MEDIA_LOOKUP automatically when lazyLookup is false', async () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    sendMessageMock.mockImplementation(async (message: { type: string }) => {
      if (message.type === 'SETTINGS_GET') {
        return { lazyLookup: false };
      }
      if (message.type === 'MEDIA_LOOKUP') {
        return {
          status: 'resolved',
          candidate: SAMPLE_MOVIE,
          inWatchlist: false,
          source: 'imdb',
        };
      }
      return undefined;
    });

    startContent();
    await flushAsync();
    await flushAsync();

    const lookupCalls = sendMessageMock.mock.calls.filter(
      ([msg]) => (msg as { type: string }).type === 'MEDIA_LOOKUP',
    );
    expect(lookupCalls).toHaveLength(1);
  });

  it('shows signInHint in picker and ready card when AUTH_OPEN_POPUP rejects after a picker 401', async () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    sendMessageMock.mockImplementation(async (message: { type: string }) => {
      if (message.type === 'SETTINGS_GET') {
        return { lazyLookup: false };
      }
      if (message.type === 'MEDIA_LOOKUP') {
        return {
          status: 'resolved',
          candidate: SAMPLE_MOVIE,
          inWatchlist: false,
          source: 'imdb',
        };
      }
      if (message.type === 'MEDIA_SEARCH') {
        return {
          status: 'unauthenticated',
        };
      }
      if (message.type === 'AUTH_OPEN_POPUP') {
        throw new Error('popup blocked');
      }
      return undefined;
    });

    startContent();
    await flushAsync();
    await flushAsync();

    const shadow = document.querySelector<HTMLElement>(
      `[${SHADOW_HOST_ATTRIBUTE}]`,
    )!.shadowRoot!;
    const wrongMatchBtn = shadow.querySelector<HTMLButtonElement>(
      '[data-gtm-picker-trigger="true"]',
    )!;
    wrongMatchBtn.click();
    await flushAsync();
    await flushAsync();

    const picker = shadow.querySelector<HTMLElement>('[role="dialog"]')!;
    const pickerSignInBtn = picker.querySelector<HTMLButtonElement>(
      '.gtm-picker-error .gtm-btn-primary',
    )!;
    expect(pickerSignInBtn.textContent).toContain('Sign in to MDBList');

    pickerSignInBtn.click();
    await flushAsync();
    await flushAsync();

    expect(picker.querySelector('.gtm-note')?.textContent).toContain(
      'browser toolbar',
    );
    const cardNotes = shadow.querySelectorAll('.gtm-note');
    expect(cardNotes.length).toBeGreaterThanOrEqual(2);
  });
});

describe('accessibility attributes, keyboard flow, and focus management', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    render(null, host);
    host.remove();
  });

  function mountUi(node: ComponentChild) {
    render(node, host);
  }

  it('sets role="region", aria-busy, and polite live-region announcements across states', () => {
    const noop = vi.fn();

    mountUi(
      h(WatchlistCard, {
        state: { kind: 'loading' },
        onToggleWatchlist: noop,
        onSignInClick: noop,
        onDismissError: noop,
      }),
    );
    const loadingCard = host.querySelector('.gtm-card')!;
    expect(loadingCard.getAttribute('role')).toBe('region');
    expect(loadingCard.getAttribute('aria-label')).toBe('MDBList watchlist');
    expect(loadingCard.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Checking MDBList',
    );

    mountUi(
      h(WatchlistCard, {
        state: { kind: 'saving', candidate: SAMPLE_MOVIE, pendingAction: 'add' },
        onToggleWatchlist: noop,
        onSignInClick: noop,
        onDismissError: noop,
        onOpenPicker: noop,
      }),
    );
    expect(host.querySelector('.gtm-card')?.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Adding to MDBList watchlist',
    );
    expect(host.querySelector('.gtm-action-row')).not.toBeNull();
    expect(host.querySelector<HTMLButtonElement>('.gtm-btn-watchlist')?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('.gtm-btn-watchlist')?.textContent).toContain(
      'Adding...',
    );
    expect(host.querySelector<HTMLButtonElement>('.gtm-btn-watched')?.disabled).toBe(true);
    expect(host.querySelector('.gtm-footer-row')).not.toBeNull();

    mountUi(
      h(WatchlistCard, {
        state: { kind: 'lazy' },
        onToggleWatchlist: noop,
        onSignInClick: noop,
        onDismissError: noop,
        onCheckClick: noop,
      }),
    );
    expect(host.querySelector('.gtm-card')?.getAttribute('aria-busy')).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Check MDBList',
    );

    mountUi(
      h(WatchlistCard, {
        state: { kind: 'ready', candidate: SAMPLE_MOVIE },
        onToggleWatchlist: noop,
        onSignInClick: noop,
        onDismissError: noop,
      }),
    );
    expect(host.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Add Inception to MDBList watchlist',
    );
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Inception',
    );
  });

  it('dismisses inline error on Escape and returns focus to primary action button', async () => {
    const onDismissError = vi.fn();
    mountUi(
      h(WatchlistCard, {
        state: {
          kind: 'ready',
          candidate: SAMPLE_MOVIE,
          inlineError: { kind: 'network', message: 'Network failed.' },
        },
        onToggleWatchlist: vi.fn(),
        onSignInClick: vi.fn(),
        onDismissError,
      }),
    );

    const primaryBtn = host.querySelector<HTMLButtonElement>('.gtm-btn-watchlist')!;
    const alert = host.querySelector<HTMLElement>('[role="alert"]')!;
    const dismissBtn = alert.querySelector<HTMLButtonElement>('button')!;
    dismissBtn.focus();

    dismissBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await Promise.resolve();

    expect(onDismissError).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(primaryBtn);
  });

  it('handles picker ArrowDown/ArrowUp with safe scrollIntoView and returns focus on Escape', async () => {
    const onClosePicker = vi.fn();

    mountUi(
      h(WatchlistCard, {
        state: {
          kind: 'ambiguous',
          query: 'Inception',
          candidates: [SAMPLE_MOVIE, SECOND_MOVIE],
        },
        picker: {
          open: true,
          query: 'Inception',
          candidates: [SAMPLE_MOVIE, SECOND_MOVIE],
          isSearching: false,
          hasSearched: true,
          error: null,
        },
        onToggleWatchlist: vi.fn(),
        onSignInClick: vi.fn(),
        onDismissError: vi.fn(),
        onOpenPicker: vi.fn(),
        onClosePicker,
        onSearchPicker: vi.fn(),
        onSelectCandidate: vi.fn(),
      }),
    );
    await flushEffects();

    const triggerBtn = host.querySelector<HTMLButtonElement>(
      '[data-gtm-picker-trigger="true"]',
    )!;
    const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(triggerBtn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(triggerBtn.getAttribute('aria-expanded')).toBe('true');
    expect(triggerBtn.getAttribute('aria-controls')).toBe(dialog.id);

    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('role')).toBe('combobox');

    const options = host.querySelectorAll<HTMLElement>('[role="option"]');
    const originalScroll = options[0]!.scrollIntoView;
    const scrollSpy = vi.fn();
    options[0]!.scrollIntoView = scrollSpy;
    // Also verify missing scrollIntoView does not throw on option[1].
    Object.defineProperty(options[1]!, 'scrollIntoView', {
      value: undefined,
      configurable: true,
    });

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await flushAsync();
    await flushEffects();
    expect(options[0]!.getAttribute('aria-selected')).toBe('true');
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' });

    expect(() => {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    }).not.toThrow();
    await flushAsync();
    await flushEffects();
    expect(options[1]!.getAttribute('aria-selected')).toBe('true');

    // Restore original property if any.
    if (originalScroll) {
      options[0]!.scrollIntoView = originalScroll;
    }

    const externalLink = host.querySelector<HTMLAnchorElement>('.gtm-picker-external')!;
    expect(externalLink.getAttribute('aria-label')).toContain('Inception');
    expect(externalLink.getAttribute('aria-label')).toContain('new tab');

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await Promise.resolve();
    expect(onClosePicker).toHaveBeenCalledWith(true);
    expect(document.activeElement).toBe(triggerBtn);
  });

  it('renders DisambiguationPicker standalone with aria-busy while searching', () => {
    mountUi(
      h(DisambiguationPicker, {
        id: 'picker-test',
        initialQuery: 'Dune',
        candidates: [],
        isSearching: true,
        onSearch: vi.fn(),
        onSelect: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    const dialog = host.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Searching MDBList',
    );
  });

  it('renders signInHint inside DisambiguationPicker on unauthorized errors', () => {
    mountUi(
      h(DisambiguationPicker, {
        id: 'picker-unauth',
        initialQuery: 'Dune',
        candidates: [],
        error: {
          kind: 'unauthorized',
          message: 'Your MDBList session expired. Sign in again.',
        },
        signInHint: 'Click the MDBList for Google icon in your browser toolbar to sign in.',
        onSearch: vi.fn(),
        onSelect: vi.fn(),
        onClose: vi.fn(),
        onSignInClick: vi.fn(),
      }),
    );

    expect(host.querySelector('.gtm-picker-error .gtm-btn-primary')?.textContent).toContain(
      'Sign in to MDBList',
    );
    expect(host.querySelector('.gtm-picker-error .gtm-note')?.textContent).toBe(
      'Click the MDBList for Google icon in your browser toolbar to sign in.',
    );
  });
});

describe('theme contrast and narrow-viewport inline mounting', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.removeAttribute('style');
    document.body.removeAttribute('data-theme');
    document.body.removeAttribute('data-darkmode');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-darkmode');
    unmountCard(document);
  });

  afterEach(() => {
    unmountCard(document);
  });

  it('meets WCAG AA contrast for light and dark theme palettes', () => {
    expect(LIGHT_THEME_VARS['--gtm-bg']).not.toBe(DARK_THEME_VARS['--gtm-bg']);
    expect(LIGHT_THEME_VARS['--gtm-text']).not.toBe(DARK_THEME_VARS['--gtm-text']);

    for (const palette of [LIGHT_THEME_VARS, DARK_THEME_VARS]) {
      expect(contrastRatio(palette['--gtm-text'], palette['--gtm-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-muted'], palette['--gtm-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-muted'], palette['--gtm-surface-hover'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-accent-text'], palette['--gtm-accent'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-accent-text'], palette['--gtm-accent-hover'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-tonal-text'], palette['--gtm-tonal-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-tonal-text'], palette['--gtm-tonal-hover'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-danger'], palette['--gtm-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-success'], palette['--gtm-bg'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette['--gtm-accent'], palette['--gtm-bg'])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('detects Google dark mode from data-darkmode attribute', () => {
    document.documentElement.setAttribute('data-darkmode', 'true');
    expect(detectGoogleTheme(document)).toBe('dark');
  });

  it('sets data-placement attribute for inline and sidebar mounts and includes responsive rules', () => {
    document.body.innerHTML = NARROW_VIEWPORT_NO_RHS;
    const inlineMedia = detectGoogleMedia(document);
    expect(inlineMedia.kind).toBe('media');
    if (inlineMedia.kind !== 'media') return;

    const inlineHandle = mountCard(inlineMedia, document);
    expect(inlineHandle.host.getAttribute('data-placement')).toBe('inline');
    expect(inlineHandle.host.style.maxWidth).toBe('min(100%, 420px)');

    unmountCard(document);

    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    const sidebarMedia = detectGoogleMedia(document);
    expect(sidebarMedia.kind).toBe('media');
    if (sidebarMedia.kind !== 'media') return;

    const sidebarHandle = mountCard(sidebarMedia, document);
    expect(sidebarHandle.host.getAttribute('data-placement')).toBe('sidebar');

    expect(WATCHLIST_CARD_STYLES).toContain('box-sizing: border-box');
    expect(WATCHLIST_CARD_STYLES).toContain('@media (max-width: 520px)');
    expect(WATCHLIST_CARD_STYLES).toContain(':focus-visible');
  });

  it('guards active hover label swaps with @media (hover: hover), enlarges touch targets, and contains picker overscroll', () => {
    const hoverMediaMatch = WATCHLIST_CARD_STYLES.match(/@media \(hover: hover\)\s*\{[\s\S]*?\n\}/);
    expect(hoverMediaMatch).not.toBeNull();
    const hoverBlock = hoverMediaMatch![0];
    expect(hoverBlock).toContain('.gtm-btn-saved:hover:not(:disabled)');
    expect(hoverBlock).toContain('.gtm-btn-watched-active:hover:not(:disabled)');
    expect(hoverBlock).toContain('.gtm-saved-default');
    expect(hoverBlock).toContain('.gtm-saved-hover');
    expect(hoverBlock).toContain('.gtm-watched-default');
    expect(hoverBlock).toContain('.gtm-watched-hover');

    // Ensure :hover label-swap rules are not left outside @media (hover: hover).
    const withoutHoverMedia = WATCHLIST_CARD_STYLES.replace(hoverBlock, '');
    expect(withoutHoverMedia).not.toContain('.gtm-btn-saved:hover:not(:disabled)');
    expect(withoutHoverMedia).not.toContain('.gtm-btn-watched-active:hover:not(:disabled)');
    // Keyboard focus-visible label swap stays available everywhere.
    expect(withoutHoverMedia).toContain('.gtm-btn-saved:focus-visible .gtm-saved-hover');
    expect(withoutHoverMedia).toContain('.gtm-btn-watched-active:focus-visible .gtm-watched-hover');

    const coarseMediaMatch = WATCHLIST_CARD_STYLES.match(/@media \(pointer: coarse\)\s*\{[\s\S]*?\n\}/);
    expect(coarseMediaMatch).not.toBeNull();
    const coarseBlock = coarseMediaMatch![0];
    expect(coarseBlock).toMatch(/\.gtm-btn\s*\{[^}]*min-height:\s*44px/);
    expect(coarseBlock).toMatch(/\.gtm-link-btn\s*\{[^}]*min-height:\s*40px/);
    expect(coarseBlock).toMatch(/\.gtm-dismiss-btn\s*\{[^}]*min-height:\s*40px/);
    expect(coarseBlock).toMatch(/\.gtm-picker-input\s*\{[^}]*height:\s*42px[^}]*font-size:\s*16px/);
    expect(coarseBlock).toMatch(/\.gtm-picker-submit\s*\{[^}]*min-height:\s*42px/);
    expect(coarseBlock).toMatch(/\.gtm-picker-row\s*\{[^}]*min-height:\s*48px/);
    expect(coarseBlock).toMatch(/\.gtm-picker-external\s*\{[^}]*min-height:\s*36px/);

    const pickerListMatch = WATCHLIST_CARD_STYLES.match(/\.gtm-picker-list\s*\{[^}]*\}/);
    expect(pickerListMatch).not.toBeNull();
    expect(pickerListMatch![0]).toContain('overscroll-behavior: contain');
    expect(pickerListMatch![0]).toContain('-webkit-overflow-scrolling: touch');
  });
});
