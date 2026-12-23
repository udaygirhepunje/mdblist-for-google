import { h, render } from 'preact';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { ensureWatchlistCardStyles } from '../content/cardStyles';
import {
  WatchlistCard,
  type PickerOpenMode,
  type PickerState,
  type WatchlistCardState,
} from '../content/WatchlistCard';
import {
  SHADOW_HOST_ATTRIBUTE,
  isSameMediaIdentity,
  startGoogleMediaObserver,
  type MediaIdentity,
  type MountedCardHandle,
} from '../google';
import { browser } from '../shared/browser';
import { GOOGLE_SEARCH_MATCH_PATTERNS } from '../shared/googleDomains';
import type { AuthOpenPopupResult } from '../shared/messages';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  normalizeSettings,
  type ExtensionSettings,
} from '../shared/settings';
import type {
  MediaCandidate,
  MediaLookupResult,
  WatchedAction,
  WatchedToggleResult,
  WatchlistAction,
  WatchlistToggleResult,
} from '../shared/types';

export { SHADOW_HOST_ATTRIBUTE };

const OPEN_POPUP_FALLBACK =
  'Click the MDBList for Google icon in your browser toolbar or extensions menu to sign in.';

function toMediaIdentity(handle: MountedCardHandle): MediaIdentity {
  return {
    mediaType: handle.media.mediaType,
    title: handle.media.title,
    year: handle.media.year,
    imdbId: handle.media.imdbId,
  };
}

function mapLookupResultToCardState(result: MediaLookupResult): WatchlistCardState | null {
  switch (result.status) {
    case 'unsupported_episode':
      return null;
    case 'unauthenticated':
      return { kind: 'unauthenticated' };
    case 'resolved':
      return result.inWatchlist
        ? { kind: 'in_watchlist', candidate: result.candidate }
        : { kind: 'ready', candidate: result.candidate };
    case 'needs_search':
      return {
        kind: 'needs_search',
        query: result.query,
        ...(result.year !== undefined ? { year: result.year } : {}),
      };
    case 'not_found':
      return {
        kind: 'not_found',
        query: result.query,
        ...(result.year !== undefined ? { year: result.year } : {}),
      };
    case 'ambiguous':
      return {
        kind: 'ambiguous',
        candidates: result.candidates,
        query: result.query,
        ...(result.year !== undefined ? { year: result.year } : {}),
      };
    case 'error':
      return { kind: 'error', error: result.error };
  }
}

function createClosedPickerState(): PickerState {
  return {
    open: false,
    query: '',
    candidates: [],
    isSearching: false,
    hasSearched: false,
    error: null,
  };
}

export default defineContentScript({
  matches: [...GOOGLE_SEARCH_MATCH_PATTERNS],
  runAt: 'document_idle',
  main(ctx) {
    let disposed = false;
    let requestSeq = 0;
    let searchSeq = 0;
    let activeHandle: MountedCardHandle | null = null;
    let activeIdentity: MediaIdentity | null = null;
    let activeState: WatchlistCardState = { kind: 'loading' };
    let pickerState: PickerState = createClosedPickerState();
    let cachedSettings: ExtensionSettings = { ...DEFAULT_SETTINGS };

    const isCurrentRequest = (seq: number, identity: MediaIdentity): boolean =>
      !disposed &&
      seq === requestSeq &&
      activeHandle !== null &&
      isSameMediaIdentity(activeIdentity, identity);

    const readSettings = async (): Promise<ExtensionSettings> => {
      try {
        const result = (await browser.runtime.sendMessage({
          type: 'SETTINGS_GET',
        })) as ExtensionSettings | undefined;
        cachedSettings = normalizeSettings(result);
      } catch {
        // Keep last known settings if reading fails.
      }
      return cachedSettings;
    };

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string,
    ): void => {
      if (areaName !== 'local' || !(SETTINGS_STORAGE_KEY in changes)) {
        return;
      }
      cachedSettings = normalizeSettings(changes[SETTINGS_STORAGE_KEY]?.newValue);
    };

    const storageOnChanged = (
      browser as unknown as {
        storage?: {
          onChanged?: {
            addListener?: (
              fn: (
                changes: Record<string, { newValue?: unknown }>,
                areaName: string,
              ) => void,
            ) => void;
            removeListener?: (
              fn: (
                changes: Record<string, { newValue?: unknown }>,
                areaName: string,
              ) => void,
            ) => void;
          };
        };
      }
    ).storage?.onChanged;
    storageOnChanged?.addListener?.(handleStorageChange);

    const renderCurrent = (): void => {
      if (!activeHandle || disposed) {
        return;
      }
      ensureWatchlistCardStyles(activeHandle.shadowRoot);
      render(
        h(WatchlistCard, {
          state: activeState,
          picker: pickerState,
          onToggleWatchlist: handleToggleWatchlist,
          onToggleWatched: handleToggleWatched,
          onSignInClick: handleSignInClick,
          onDismissError: handleDismissError,
          onCheckClick: handleCheckClick,
          onOpenPicker: handleOpenPicker,
          onClosePicker: handleClosePicker,
          onSearchPicker: handleSearchPicker,
          onSelectCandidate: handleSelectCandidate,
        }),
        activeHandle.container,
      );
    };

    const renderState = (nextState: WatchlistCardState): void => {
      activeState = nextState;
      renderCurrent();
    };

    const setPickerState = (nextPicker: PickerState): void => {
      pickerState = nextPicker;
      renderCurrent();
    };

    const runManualSearch = (rawQuery: string): void => {
      const query = rawQuery.trim();
      const identity = activeIdentity;
      if (!query || !identity) {
        return;
      }

      searchSeq += 1;
      const lookupSeq = requestSeq;
      const currentSearchSeq = searchSeq;

      setPickerState({
        open: true,
        query,
        candidates: pickerState.candidates,
        isSearching: true,
        hasSearched: pickerState.hasSearched,
        error: null,
      });

      void (browser.runtime.sendMessage({
        type: 'MEDIA_SEARCH',
        payload: { query },
      }) as Promise<MediaLookupResult>)
        .then((result) => {
          if (
            !isCurrentRequest(lookupSeq, identity) ||
            currentSearchSeq !== searchSeq ||
            !pickerState.open
          ) {
            return;
          }

          if (!result || result.status === 'error') {
            setPickerState({
              open: true,
              query,
              candidates: [],
              isSearching: false,
              hasSearched: true,
              error: result?.error ?? {
                kind: 'network',
                message: 'Could not reach MDBList. Check your connection and try again.',
              },
            });
            return;
          }

          if (result.status === 'unauthenticated') {
            setPickerState({
              open: true,
              query,
              candidates: [],
              isSearching: false,
              hasSearched: true,
              error: {
                kind: 'unauthorized',
                message: 'Your MDBList session expired. Sign in again.',
              },
            });
            return;
          }

          if (result.status === 'not_found') {
            setPickerState({
              open: true,
              query,
              candidates: [],
              isSearching: false,
              hasSearched: true,
              error: null,
            });
            return;
          }

          if (result.status === 'ambiguous') {
            setPickerState({
              open: true,
              query,
              candidates: result.candidates,
              isSearching: false,
              hasSearched: true,
              error: null,
            });
            return;
          }

          if (result.status === 'resolved') {
            setPickerState({
              open: true,
              query,
              candidates: [result.candidate],
              isSearching: false,
              hasSearched: true,
              error: null,
            });
          }
        })
        .catch(() => {
          if (
            !isCurrentRequest(lookupSeq, identity) ||
            currentSearchSeq !== searchSeq ||
            !pickerState.open
          ) {
            return;
          }
          setPickerState({
            open: true,
            query,
            candidates: [],
            isSearching: false,
            hasSearched: true,
            error: {
              kind: 'network',
              message: 'Could not reach MDBList. Check your connection and try again.',
            },
          });
        });
    };

    const handleClosePicker = (): void => {
      searchSeq += 1;
      if (!pickerState.open) {
        return;
      }
      setPickerState({
        ...pickerState,
        open: false,
        isSearching: false,
      });
    };

    const handleOpenPicker = (mode: PickerOpenMode): void => {
      if (pickerState.open) {
        handleClosePicker();
        return;
      }

      if (mode === 'ambiguous' && activeState.kind === 'ambiguous') {
        setPickerState({
          open: true,
          query: activeState.query,
          candidates: activeState.candidates,
          isSearching: false,
          hasSearched: true,
          error: null,
        });
        return;
      }

      if (
        mode === 'wrong_match' &&
        (activeState.kind === 'ready' || activeState.kind === 'in_watchlist')
      ) {
        const query = activeState.candidate.title || activeIdentity?.title || '';
        pickerState = {
          open: true,
          query,
          candidates: [],
          isSearching: true,
          hasSearched: false,
          error: null,
        };
        runManualSearch(query);
        return;
      }

      if (
        mode === 'manual_search' &&
        (activeState.kind === 'not_found' || activeState.kind === 'needs_search')
      ) {
        setPickerState({
          open: true,
          query: activeState.query,
          candidates: [],
          isSearching: false,
          hasSearched: false,
          error: null,
        });
      }
    };

    const handleSearchPicker = (query: string): void => {
      runManualSearch(query);
    };

    const handleSelectCandidate = (candidate: MediaCandidate): void => {
      searchSeq += 1;
      pickerState = {
        ...pickerState,
        open: false,
        isSearching: false,
      };
      renderState(
        candidate.inWatchlist
          ? { kind: 'in_watchlist', candidate }
          : { kind: 'ready', candidate },
      );
    };

    const handleDismissError = (): void => {
      if (activeState.kind === 'ready') {
        renderState({
          kind: 'ready',
          candidate: activeState.candidate,
          ...(activeState.watchedSaving ? { watchedSaving: activeState.watchedSaving } : {}),
        });
      } else if (activeState.kind === 'in_watchlist') {
        renderState({
          kind: 'in_watchlist',
          candidate: activeState.candidate,
          ...(activeState.watchedSaving ? { watchedSaving: activeState.watchedSaving } : {}),
        });
      }
    };

    const applySignInHint = (hint: string): void => {
      if (
        activeState.kind === 'unauthenticated' ||
        activeState.kind === 'error' ||
        activeState.kind === 'ready' ||
        activeState.kind === 'in_watchlist'
      ) {
        activeState = { ...activeState, signInHint: hint };
      }
      if (pickerState.open && pickerState.error?.kind === 'unauthorized') {
        pickerState = { ...pickerState, signInHint: hint };
      }
      renderCurrent();
    };

    const handleSignInClick = (): void => {
      const seq = requestSeq;
      const identity = activeIdentity;
      if (!identity) {
        return;
      }

      void (browser.runtime.sendMessage({
        type: 'AUTH_OPEN_POPUP',
      }) as Promise<AuthOpenPopupResult>)
        .then((response) => {
          if (!isCurrentRequest(seq, identity) || response?.ok) {
            return;
          }
          applySignInHint(response?.fallbackMessage ?? OPEN_POPUP_FALLBACK);
        })
        .catch(() => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          applySignInHint(OPEN_POPUP_FALLBACK);
        });
    };

    const handleToggleWatchlist = (
      action: WatchlistAction,
      candidate: MediaCandidate,
    ): void => {
      const seq = requestSeq;
      const identity = activeIdentity;
      if (!identity || !isCurrentRequest(seq, identity)) {
        return;
      }

      searchSeq += 1;
      pickerState = createClosedPickerState();
      const previousKind = action === 'add' ? 'ready' : 'in_watchlist';
      renderState({ kind: 'saving', candidate, pendingAction: action });

      void (browser.runtime.sendMessage({
        type: 'WATCHLIST_TOGGLE',
        payload: { action, candidate },
      }) as Promise<WatchlistToggleResult>)
        .then((result) => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          if (!result || !result.ok) {
            renderState({
              kind: previousKind,
              candidate,
              inlineError: result?.error ?? {
                kind: 'network',
                message: 'Could not update your watchlist. Try again.',
              },
            });
            return;
          }
          renderState(
            result.inWatchlist
              ? { kind: 'in_watchlist', candidate: result.candidate }
              : { kind: 'ready', candidate: result.candidate },
          );
        })
        .catch(() => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          renderState({
            kind: previousKind,
            candidate,
            inlineError: {
              kind: 'network',
              message: 'Could not update your watchlist. Try again.',
            },
          });
        });
    };

    const handleToggleWatched = (
      action: WatchedAction,
      candidate: MediaCandidate,
    ): void => {
      const seq = requestSeq;
      const identity = activeIdentity;
      if (!identity || !isCurrentRequest(seq, identity)) {
        return;
      }
      if (activeState.kind !== 'ready' && activeState.kind !== 'in_watchlist') {
        return;
      }

      searchSeq += 1;
      pickerState = createClosedPickerState();
      const currentKind = activeState.kind;
      renderState({ kind: currentKind, candidate, watchedSaving: action });

      void (browser.runtime.sendMessage({
        type: 'WATCHED_TOGGLE',
        payload: { action, candidate },
      }) as Promise<WatchedToggleResult>)
        .then((result) => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          if (!result || !result.ok) {
            renderState({
              kind: currentKind,
              candidate,
              inlineError: result?.error ?? {
                kind: 'network',
                message: 'Could not update your watched history. Try again.',
              },
            });
            return;
          }
          renderState({
            kind: currentKind,
            candidate: result.candidate,
          });
        })
        .catch(() => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          renderState({
            kind: currentKind,
            candidate,
            inlineError: {
              kind: 'network',
              message: 'Could not update your watched history. Try again.',
            },
          });
        });
    };

    const runMediaLookup = (
      handle: MountedCardHandle,
      seq: number,
      identity: MediaIdentity,
    ): void => {
      renderState({ kind: 'loading' });

      void (browser.runtime.sendMessage({
        type: 'MEDIA_LOOKUP',
        payload: {
          title: handle.media.title,
          ...(handle.media.year !== undefined ? { year: handle.media.year } : {}),
          ...(handle.media.imdbId ? { imdbId: handle.media.imdbId } : {}),
          mediaTypeHint: handle.media.mediaType,
        },
      }) as Promise<MediaLookupResult>)
        .then((result) => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          const nextState = mapLookupResultToCardState(result);
          if (!nextState) {
            // Unexpected episode/season response: hide and remove the card.
            render(null, handle.container);
            handle.unmount();
            activeHandle = null;
            activeIdentity = null;
            return;
          }
          renderState(nextState);
        })
        .catch(() => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          renderState({
            kind: 'error',
            error: {
              kind: 'network',
              message: 'Could not reach MDBList. Check your connection and try again.',
            },
          });
        });
    };

    const handleCheckClick = (): void => {
      if (!activeHandle || !activeIdentity || disposed) {
        return;
      }
      requestSeq += 1;
      searchSeq += 1;
      pickerState = createClosedPickerState();
      runMediaLookup(activeHandle, requestSeq, activeIdentity);
    };

    const unmountActiveCard = (): void => {
      searchSeq += 1;
      pickerState = createClosedPickerState();
      if (activeHandle) {
        render(null, activeHandle.container);
        activeHandle = null;
      }
      activeIdentity = null;
    };

    const controller = startGoogleMediaObserver({
      doc: document,
      win: window,
      onMediaChange(handle) {
        if (disposed) {
          return;
        }
        requestSeq += 1;
        searchSeq += 1;
        pickerState = createClosedPickerState();
        const seq = requestSeq;
        const identity = toMediaIdentity(handle);

        activeHandle = handle;
        activeIdentity = identity;

        void readSettings().then((settings) => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          if (settings.lazyLookup) {
            renderState({ kind: 'lazy' });
            return;
          }
          runMediaLookup(handle, seq, identity);
        });
      },
      onCleared() {
        requestSeq += 1;
        unmountActiveCard();
      },
    });

    ctx.onInvalidated(() => {
      disposed = true;
      requestSeq += 1;
      storageOnChanged?.removeListener?.(handleStorageChange);
      unmountActiveCard();
      controller.stop();
    });
  },
});
