import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SHADOW_HOST_ATTRIBUTE,
  detectGoogleMedia,
  detectGoogleTheme,
  getMountedCard,
  mountCard,
  startGoogleMediaObserver,
  unmountCard,
} from '..';
import {
  MOBILE_MOVIE_WITH_IMDB_AND_RATINGS,
  MOBILE_NARROW_FLEX_HEADER_NO_RATINGS,
  MOBILE_TV_EPISODE,
  MOVIE_WITH_IMDB_SPLIT_LAYOUT,
  NARROW_VIEWPORT_NO_RHS,
  PERSON_ACTOR_PANEL,
  TV_EPISODE_SEASON_EPISODE,
  TV_SERIES_SPLIT_LAYOUT,
} from './fixtures';

describe('mountCard and Shadow DOM host management', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.removeAttribute('style');
    document.body.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-theme');
    unmountCard(document);
  });

  afterEach(() => {
    unmountCard(document);
    vi.useRealTimers();
  });

  it('mounts exactly one Shadow DOM card directly above Ratings in #rhs across repeated calls', () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    const detected = detectGoogleMedia(document);
    expect(detected.kind).toBe('media');
    if (detected.kind !== 'media') return;

    const first = mountCard(detected, document);
    const second = mountCard(detected, document);

    const hosts = document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`);
    expect(hosts).toHaveLength(1);
    expect(second.host).toBe(first.host);
    expect(second.shadowRoot).toBe(first.shadowRoot);
    expect(second.container).toBe(first.container);

    const ratingsCard = document.querySelector('.ratings-card');
    expect(first.host.nextElementSibling).toBe(ratingsCard);
    expect(first.shadowRoot.textContent).toContain('MDBList');
  });

  it('removes any stray duplicate hosts and preserves the single owned host', () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    const stray = document.createElement('div');
    stray.setAttribute(SHADOW_HOST_ATTRIBUTE, 'true');
    document.body.appendChild(stray);

    const detected = detectGoogleMedia(document);
    expect(detected.kind).toBe('media');
    if (detected.kind !== 'media') return;

    const handle = mountCard(detected, document);
    const hosts = document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`);
    expect(hosts).toHaveLength(1);
    expect(hosts[0]).toBe(handle.host);
  });

  it('places card inline directly below the entity subtitle when #rhs is absent', () => {
    document.body.innerHTML = NARROW_VIEWPORT_NO_RHS;
    const detected = detectGoogleMedia(document);
    expect(detected.kind).toBe('media');
    if (detected.kind !== 'media') return;

    const handle = mountCard(detected, document);
    const subtitle = document.getElementById('entity-subtitle');
    expect(subtitle?.nextElementSibling).toBe(handle.host);
  });

  it('detects dark mode from body background luminance and sets data-theme on host', () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    document.body.style.backgroundColor = 'rgb(32, 33, 36)';

    expect(detectGoogleTheme(document)).toBe('dark');

    const detected = detectGoogleMedia(document);
    expect(detected.kind).toBe('media');
    if (detected.kind !== 'media') return;

    const handle = mountCard(detected, document);
    expect(handle.theme).toBe('dark');
    expect(handle.host.getAttribute('data-theme')).toBe('dark');
  });

  it('mounts above standalone Ratings card on compact mobile panels with zero duplicate hosts and respects dark theme', () => {
    document.body.innerHTML = MOBILE_MOVIE_WITH_IMDB_AND_RATINGS;
    document.body.style.backgroundColor = 'rgb(32, 33, 36)';

    const detected = detectGoogleMedia(document);
    expect(detected.kind).toBe('media');
    if (detected.kind !== 'media') return;

    const first = mountCard(detected, document);
    const second = mountCard(detected, document);

    const hosts = document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`);
    expect(hosts).toHaveLength(1);
    expect(second.host).toBe(first.host);

    const ratingsCard = document.getElementById('mobile-ratings-card');
    expect(first.host.nextElementSibling).toBe(ratingsCard);
    expect(first.theme).toBe('dark');
    expect(first.host.getAttribute('data-theme')).toBe('dark');
  });

  it('mounts outside horizontal flex rows on narrow mobile headers when Ratings is absent', () => {
    document.body.innerHTML = MOBILE_NARROW_FLEX_HEADER_NO_RATINGS;

    const detected = detectGoogleMedia(document);
    expect(detected.kind).toBe('media');
    if (detected.kind !== 'media') return;

    const handle = mountCard(detected, document);
    const outerFlex = document.getElementById('mobile-header-outer-flex');
    expect(outerFlex?.nextElementSibling).toBe(handle.host);
    expect(outerFlex?.contains(handle.host)).toBe(false);
    expect(handle.theme).toBe('light');
    expect(handle.host.getAttribute('data-theme')).toBe('light');
    expect(handle.host.getAttribute('data-placement')).toBe('inline');
  });

  it('unmounts cleanly when mobile search navigates to an individual TV episode', () => {
    document.body.innerHTML = MOBILE_MOVIE_WITH_IMDB_AND_RATINGS;

    const onCleared = vi.fn();
    const controller = startGoogleMediaObserver({
      doc: document,
      win: window,
      debounceMs: 40,
      onCleared,
    });

    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(1);

    document.body.innerHTML = MOBILE_TV_EPISODE;
    controller.scanNow();

    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(0);
    expect(onCleared).toHaveBeenCalledWith('tv_episode');

    controller.stop();
  });
});

describe('startGoogleMediaObserver', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    unmountCard(document);
    vi.useFakeTimers();
  });

  afterEach(() => {
    unmountCard(document);
    vi.useRealTimers();
  });

  it('mounts on movie, updates on switch to TV show, preserves container on unchanged rescans, and cleans up on episode/person', () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;

    const onMediaChange = vi.fn();
    const onCleared = vi.fn();
    const controller = startGoogleMediaObserver({
      doc: document,
      win: window,
      debounceMs: 50,
      onMediaChange,
      onCleared,
    });

    // Initial mount for Inception
    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(1);
    expect(onMediaChange).toHaveBeenCalledTimes(1);
    expect(onMediaChange.mock.calls[0]?.[0].media.title).toBe('Inception');
    const initialContainer = onMediaChange.mock.calls[0]?.[0].container;

    // Ticket 04 mounts custom UI inside container; unchanged rescan must preserve it.
    initialContainer.textContent = 'Custom Ticket 04 UI';
    controller.scanNow();
    expect(onMediaChange).toHaveBeenCalledTimes(1);
    expect(getMountedCard(document)?.container.textContent).toBe('Custom Ticket 04 UI');

    // Navigate dynamically to Breaking Bad (TV show)
    document.body.innerHTML = TV_SERIES_SPLIT_LAYOUT;
    controller.scanNow();
    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(1);
    expect(onMediaChange).toHaveBeenCalledTimes(2);
    expect(onMediaChange.mock.calls[1]?.[0].media.title).toBe('Breaking Bad');
    expect(onMediaChange.mock.calls[1]?.[0].media.mediaType).toBe('show');

    // Navigate to individual TV episode -> card removed
    document.body.innerHTML = TV_EPISODE_SEASON_EPISODE;
    controller.scanNow();
    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(0);
    expect(onCleared).toHaveBeenCalledTimes(1);
    expect(onCleared).toHaveBeenCalledWith('tv_episode');

    // Navigate to person -> still nothing mounted
    document.body.innerHTML = PERSON_ACTOR_PANEL;
    controller.scanNow();
    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(0);

    controller.stop();
  });

  it('reacts to history pushState/replaceState and restores original history methods on stop()', () => {
    const originalPush = window.history.pushState;
    const originalReplace = window.history.replaceState;

    document.body.innerHTML = PERSON_ACTOR_PANEL;
    const onMediaChange = vi.fn();
    const controller = startGoogleMediaObserver({
      doc: document,
      win: window,
      debounceMs: 40,
      onMediaChange,
    });

    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(0);

    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    window.history.pushState({}, '', '/search?q=inception');
    vi.advanceTimersByTime(50);

    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(1);
    expect(onMediaChange).toHaveBeenCalledTimes(1);

    controller.stop();
    expect(window.history.pushState).toBe(originalPush);
    expect(window.history.replaceState).toBe(originalReplace);
    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(0);
  });

  it('debounces DOM mutations and detects newly rendered media panels', async () => {
    document.body.innerHTML = '<div id="rcnt"><div id="center_col"></div></div>';
    const onMediaChange = vi.fn();
    const controller = startGoogleMediaObserver({
      doc: document,
      win: window,
      debounceMs: 50,
      onMediaChange,
    });

    expect(onMediaChange).not.toHaveBeenCalled();

    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;
    // Allow microtask MutationObserver callback delivery before advancing fake timers
    await Promise.resolve();
    vi.advanceTimersByTime(60);

    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(1);
    expect(onMediaChange).toHaveBeenCalledTimes(1);

    controller.stop();
  });
});
