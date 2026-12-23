import { detectGoogleMedia } from './detector';
import {
  SHADOW_HOST_ATTRIBUTE,
  isSameMediaIdentity,
  mountCard,
  unmountCard,
} from './mount';
import { isElement } from './selectors';
import type { MediaDetectionResult, MountedCardHandle } from './types';

export interface GoogleMediaObserverOptions {
  doc?: Document;
  win?: Window;
  debounceMs?: number;
  unmountOnStop?: boolean;
  onMediaChange?: (handle: MountedCardHandle, previous: MediaDetectionResult | null) => void;
  onCleared?: (reason?: string) => void;
}

export interface GoogleMediaObserverController {
  /** Triggers an immediate detection pass (cancelling any pending debounced run). */
  scanNow: () => void;
  /** Stops observing, restores history hooks, and cleans up timers/card. */
  stop: () => void;
}

function isHostNode(node: Node): boolean {
  return isElement(node) && node.hasAttribute(SHADOW_HOST_ATTRIBUTE);
}

function isMutationOwnedByExtension(record: MutationRecord): boolean {
  if (isElement(record.target) && record.target.closest(`[${SHADOW_HOST_ATTRIBUTE}]`)) {
    return true;
  }

  if (record.type === 'childList') {
    const affected = [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)];
    if (affected.length > 0 && affected.every(isHostNode)) {
      return true;
    }
  }

  return false;
}

function selectObservationRoot(doc: Document): Node | null {
  return doc.querySelector('#rcnt') ?? doc.querySelector('#main') ?? doc.body ?? doc.documentElement;
}

/**
 * Watches a Google Search page for initial load, dynamic DOM mutations, and SPA/history
 * navigation, keeping at most one Shadow DOM card mounted at the right anchor.
 */
export function startGoogleMediaObserver(
  options: GoogleMediaObserverOptions = {},
): GoogleMediaObserverController {
  const doc = options.doc ?? document;
  const win = options.win ?? doc.defaultView ?? window;
  const debounceMs = options.debounceMs ?? 120;
  const unmountOnStop = options.unmountOnStop ?? true;

  let active = true;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let lastMedia: MediaDetectionResult | null = null;
  let lastCleared = false;
  let observer: MutationObserver | null = null;
  let observedRoot: Node | null = null;

  const clearPendingTimer = (): void => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const ensureObserving = (): void => {
    if (!active || typeof MutationObserver !== 'function') {
      return;
    }
    const root = doc.body ?? selectObservationRoot(doc);
    if (!root || (observer && observedRoot === root)) {
      return;
    }
    if (observer) {
      observer.disconnect();
    }
    observer = new MutationObserver((records) => {
      if (!active) {
        return;
      }
      if (records.every(isMutationOwnedByExtension)) {
        return;
      }
      scheduleScan();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
    });
    observedRoot = root;
  };

  const runScan = (): void => {
    if (!active) {
      return;
    }
    clearPendingTimer();
    ensureObserving();

    const result = detectGoogleMedia(doc);

    if (result.kind === 'not_supported') {
      unmountCard(doc);
      const shouldNotify = lastMedia !== null || !lastCleared;
      lastMedia = null;
      lastCleared = true;
      if (shouldNotify) {
        options.onCleared?.(result.reason);
      }
      return;
    }

    const previous = lastMedia;
    const identityChanged = !isSameMediaIdentity(previous, result);
    const handle = mountCard(result, doc);
    lastMedia = result;
    lastCleared = false;

    if (identityChanged) {
      options.onMediaChange?.(handle, previous);
    }
  };

  const scheduleScan = (): void => {
    if (!active) {
      return;
    }
    clearPendingTimer();
    timerId = setTimeout(runScan, debounceMs);
  };

  const onNavigation = (): void => {
    scheduleScan();
  };

  const originalPushState = win.history.pushState;
  const originalReplaceState = win.history.replaceState;

  const wrappedPushState: History['pushState'] = function (...args) {
    originalPushState.apply(win.history, args);
    onNavigation();
  };
  const wrappedReplaceState: History['replaceState'] = function (...args) {
    originalReplaceState.apply(win.history, args);
    onNavigation();
  };

  win.history.pushState = wrappedPushState;
  win.history.replaceState = wrappedReplaceState;
  win.addEventListener('popstate', onNavigation);
  win.addEventListener('hashchange', onNavigation);

  // Initial scan runs synchronously so callers/tests see immediate state.
  runScan();

  const stop = (): void => {
    if (!active) {
      return;
    }
    active = false;
    clearPendingTimer();
    observer?.disconnect();
    observer = null;
    observedRoot = null;

    win.removeEventListener('popstate', onNavigation);
    win.removeEventListener('hashchange', onNavigation);

    if (win.history.pushState === wrappedPushState) {
      win.history.pushState = originalPushState;
    }
    if (win.history.replaceState === wrappedReplaceState) {
      win.history.replaceState = originalReplaceState;
    }

    if (unmountOnStop) {
      unmountCard(doc);
    }
    lastMedia = null;
  };

  return {
    scanNow: runScan,
    stop,
  };
}
