import { h, render } from 'preact';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { ensureWatchlistCardStyles } from '../content/cardStyles';
import {
  WatchlistCard,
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
import type {
  MediaCandidate,
  MediaLookupResult,
  WatchlistAction,
  WatchlistToggleResult,
} from '../shared/types';

export { SHADOW_HOST_ATTRIBUTE };

const OPEN_POPUP_FALLBACK =
  'Click the Google to MDBList icon in your browser toolbar to sign in.';

/**
 * Retained for scaffold contract tests (`src/shared/__tests__/scaffold.test.ts`).
 * Production `main()` uses `startGoogleMediaObserver` from `src/google`.
 */
export function ensureShadowSmokeHost(root: ParentNode = document): HTMLElement | null {
  const existing = root.querySelector<HTMLElement>(`[${SHADOW_HOST_ATTRIBUTE}]`);
  if (existing) {
    return existing;
  }

  const host = document.createElement('div');
  host.setAttribute(SHADOW_HOST_ATTRIBUTE, 'true');
  host.setAttribute('hidden', '');

  const shadow = host.attachShadow({ mode: 'open' });
  const marker = document.createElement('span');
  marker.textContent = 'Google to MDBList ready';
  shadow.appendChild(marker);

  const parent: Element | null =
    root.nodeType === 9
      ? (root as Document).body
      : root.nodeType === 1
        ? (root as Element)
        : null;
  if (!parent) {
    return null;
  }

  parent.appendChild(host);
  return host;
}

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
      return { kind: 'needs_search', query: result.query };
    case 'not_found':
      return { kind: 'not_found', query: result.query };
    case 'ambiguous':
      return { kind: 'needs_search', query: result.query };
    case 'error':
      return { kind: 'error', error: result.error };
  }
}

export default defineContentScript({
  matches: [...GOOGLE_SEARCH_MATCH_PATTERNS],
  runAt: 'document_idle',
  main(ctx) {
    let disposed = false;
    let requestSeq = 0;
    let activeHandle: MountedCardHandle | null = null;
    let activeIdentity: MediaIdentity | null = null;
    let activeState: WatchlistCardState = { kind: 'loading' };

    const isCurrentRequest = (seq: number, identity: MediaIdentity): boolean =>
      !disposed &&
      seq === requestSeq &&
      activeHandle !== null &&
      isSameMediaIdentity(activeIdentity, identity);

    const renderState = (nextState: WatchlistCardState): void => {
      activeState = nextState;
      if (!activeHandle || disposed) {
        return;
      }
      ensureWatchlistCardStyles(activeHandle.shadowRoot);
      render(
        h(WatchlistCard, {
          state: nextState,
          onToggleWatchlist: handleToggleWatchlist,
          onSignInClick: handleSignInClick,
          onDismissError: handleDismissError,
        }),
        activeHandle.container,
      );
    };

    const handleDismissError = (): void => {
      if (activeState.kind === 'ready') {
        renderState({ kind: 'ready', candidate: activeState.candidate });
      } else if (activeState.kind === 'in_watchlist') {
        renderState({ kind: 'in_watchlist', candidate: activeState.candidate });
      }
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
          const hint = response?.fallbackMessage ?? OPEN_POPUP_FALLBACK;
          if (activeState.kind === 'unauthenticated') {
            renderState({ kind: 'unauthenticated', signInHint: hint });
          } else if (activeState.kind === 'error') {
            renderState({ ...activeState, signInHint: hint });
          } else if (activeState.kind === 'ready') {
            renderState({ ...activeState, signInHint: hint });
          } else if (activeState.kind === 'in_watchlist') {
            renderState({ ...activeState, signInHint: hint });
          }
        })
        .catch(() => {
          if (!isCurrentRequest(seq, identity)) {
            return;
          }
          if (activeState.kind === 'unauthenticated') {
            renderState({ kind: 'unauthenticated', signInHint: OPEN_POPUP_FALLBACK });
          } else if (activeState.kind === 'error') {
            renderState({ ...activeState, signInHint: OPEN_POPUP_FALLBACK });
          }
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

    const unmountActiveCard = (): void => {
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
        const seq = requestSeq;
        const identity = toMediaIdentity(handle);

        activeHandle = handle;
        activeIdentity = identity;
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
      },
      onCleared() {
        requestSeq += 1;
        unmountActiveCard();
      },
    });

    ctx.onInvalidated(() => {
      disposed = true;
      requestSeq += 1;
      unmountActiveCard();
      controller.stop();
    });
  },
});
