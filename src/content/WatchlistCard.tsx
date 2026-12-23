import type {
  MdblistErrorPayload,
  MediaCandidate,
  WatchlistAction,
} from '../shared/types';

export type WatchlistCardState =
  | { kind: 'loading' }
  | { kind: 'unauthenticated'; signInHint?: string }
  | {
      kind: 'ready';
      candidate: MediaCandidate;
      inlineError?: MdblistErrorPayload;
      signInHint?: string;
    }
  | {
      kind: 'in_watchlist';
      candidate: MediaCandidate;
      inlineError?: MdblistErrorPayload;
      signInHint?: string;
    }
  | {
      kind: 'saving';
      candidate: MediaCandidate;
      pendingAction: WatchlistAction;
    }
  | { kind: 'needs_search'; query: string }
  | { kind: 'not_found'; query: string }
  | { kind: 'error'; error: MdblistErrorPayload; signInHint?: string };

export interface WatchlistCardProps {
  state: WatchlistCardState;
  onToggleWatchlist: (action: WatchlistAction, candidate: MediaCandidate) => void;
  onSignInClick: () => void;
  onDismissError: () => void;
}

function PlusIcon() {
  return (
    <svg
      class="gtm-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      class="gtm-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M3.2 8.4l3 3 6.6-6.8" />
    </svg>
  );
}

function formatCandidateTitle(candidate: MediaCandidate): string {
  return candidate.year ? `${candidate.title} (${candidate.year})` : candidate.title;
}

function formatCandidateMeta(candidate: MediaCandidate): string | null {
  const parts: string[] = [];
  if (candidate.imdbId) {
    parts.push(`IMDb ${candidate.imdbId}`);
  }
  if (candidate.score !== undefined) {
    parts.push(`Score ${Math.round(candidate.score)}`);
  }
  return parts.length > 0 ? parts.join(' / ') : null;
}

function formatTypeBadge(candidate: MediaCandidate): string {
  return candidate.mediaType === 'movie' ? 'Movie' : 'TV show';
}

function CandidateDetails({ candidate }: { candidate: MediaCandidate }) {
  const meta = formatCandidateMeta(candidate);
  return (
    <>
      <div class="gtm-header">
        <p class="gtm-brand">MDBList watchlist</p>
        <span class="gtm-badge">{formatTypeBadge(candidate)}</span>
      </div>
      <p class="gtm-media-title">{formatCandidateTitle(candidate)}</p>
      {meta ? <p class="gtm-meta">{meta}</p> : null}
    </>
  );
}

export function WatchlistCard({
  state,
  onToggleWatchlist,
  onSignInClick,
  onDismissError,
}: WatchlistCardProps) {
  let announcement = '';
  if (state.kind === 'loading') {
    announcement = 'Checking MDBList.';
  } else if (state.kind === 'saving') {
    announcement =
      state.pendingAction === 'add'
        ? 'Adding to MDBList watchlist.'
        : 'Removing from MDBList watchlist.';
  } else if (state.kind === 'in_watchlist') {
    announcement = `${state.candidate.title} is in your MDBList watchlist.`;
  }

  return (
    <div class="gtm-card" data-state={state.kind}>
      <span class="gtm-sr-only" aria-live="polite">
        {announcement}
      </span>

      {state.kind === 'loading' ? (
        <>
          <div class="gtm-header">
            <p class="gtm-brand">MDBList watchlist</p>
          </div>
          <div class="gtm-status-row">
            <span class="gtm-spinner" aria-hidden="true" />
            <span>Checking MDBList...</span>
          </div>
        </>
      ) : null}

      {state.kind === 'unauthenticated' ? (
        <>
          <div class="gtm-header">
            <p class="gtm-brand">MDBList watchlist</p>
          </div>
          <p class="gtm-meta">
            Sign in to save movies and shows to your watchlist.
          </p>
          <button
            type="button"
            class="gtm-btn gtm-btn-primary"
            onClick={onSignInClick}
          >
            Sign in to MDBList
          </button>
          {state.signInHint ? <p class="gtm-note">{state.signInHint}</p> : null}
        </>
      ) : null}

      {state.kind === 'ready' ? (
        <>
          <CandidateDetails candidate={state.candidate} />
          <button
            type="button"
            class="gtm-btn gtm-btn-primary"
            onClick={() => onToggleWatchlist('add', state.candidate)}
          >
            <PlusIcon />
            <span>Add to MDBList watchlist</span>
          </button>
          {state.inlineError ? (
            <div class="gtm-alert" role="alert">
              <span>{state.inlineError.message}</span>
              <button
                type="button"
                class="gtm-dismiss-btn"
                onClick={onDismissError}
              >
                Dismiss
              </button>
            </div>
          ) : null}
          {state.inlineError?.kind === 'unauthorized' ? (
            <button
              type="button"
              class="gtm-btn gtm-btn-secondary"
              onClick={onSignInClick}
            >
              Sign in to MDBList
            </button>
          ) : null}
          {state.signInHint ? <p class="gtm-note">{state.signInHint}</p> : null}
        </>
      ) : null}

      {state.kind === 'in_watchlist' ? (
        <>
          <CandidateDetails candidate={state.candidate} />
          <button
            type="button"
            class="gtm-btn gtm-btn-saved"
            aria-label="In MDBList watchlist. Click to remove."
            onClick={() => onToggleWatchlist('remove', state.candidate)}
          >
            <span class="gtm-saved-default">
              <CheckIcon />
              <span>In MDBList watchlist</span>
            </span>
            <span class="gtm-saved-hover">
              <span>Remove from watchlist</span>
            </span>
          </button>
          {state.inlineError ? (
            <div class="gtm-alert" role="alert">
              <span>{state.inlineError.message}</span>
              <button
                type="button"
                class="gtm-dismiss-btn"
                onClick={onDismissError}
              >
                Dismiss
              </button>
            </div>
          ) : null}
          {state.inlineError?.kind === 'unauthorized' ? (
            <button
              type="button"
              class="gtm-btn gtm-btn-secondary"
              onClick={onSignInClick}
            >
              Sign in to MDBList
            </button>
          ) : null}
          {state.signInHint ? <p class="gtm-note">{state.signInHint}</p> : null}
        </>
      ) : null}

      {state.kind === 'saving' ? (
        <>
          <CandidateDetails candidate={state.candidate} />
          <button type="button" class="gtm-btn gtm-btn-secondary" disabled>
            <span class="gtm-spinner" aria-hidden="true" />
            <span>{state.pendingAction === 'add' ? 'Adding...' : 'Removing...'}</span>
          </button>
        </>
      ) : null}

      {state.kind === 'needs_search' ? (
        <>
          <div class="gtm-header">
            <p class="gtm-brand">MDBList watchlist</p>
          </div>
          <p class="gtm-meta">
            No IMDb ID found on this page. Title search is coming soon.
          </p>
        </>
      ) : null}

      {state.kind === 'not_found' ? (
        <>
          <div class="gtm-header">
            <p class="gtm-brand">MDBList watchlist</p>
          </div>
          <p class="gtm-meta">Not found on MDBList.</p>
        </>
      ) : null}

      {state.kind === 'error' ? (
        <>
          <div class="gtm-header">
            <p class="gtm-brand">MDBList watchlist</p>
          </div>
          <div class="gtm-alert" role="alert">
            <span>{state.error.message}</span>
          </div>
          {state.error.kind === 'unauthorized' ? (
            <button
              type="button"
              class="gtm-btn gtm-btn-primary"
              onClick={onSignInClick}
            >
              Sign in to MDBList
            </button>
          ) : null}
          {state.signInHint ? <p class="gtm-note">{state.signInHint}</p> : null}
        </>
      ) : null}
    </div>
  );
}
