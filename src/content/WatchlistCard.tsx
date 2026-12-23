import { useId, useRef } from 'preact/hooks';
import type { Ref } from 'preact';
import type {
  MdblistErrorPayload,
  MediaCandidate,
  WatchedAction,
  WatchlistAction,
} from '../shared/types';
import { MdblistLogo } from '../shared/MdblistLogo';
import { DisambiguationPicker } from './DisambiguationPicker';
import { formatTypeBadge, getMdblistItemUrl } from './format';

export type PickerOpenMode = 'ambiguous' | 'wrong_match' | 'manual_search';

export interface PickerState {
  open: boolean;
  query: string;
  candidates: MediaCandidate[];
  isSearching: boolean;
  hasSearched: boolean;
  error: MdblistErrorPayload | null;
  signInHint?: string;
}

export type WatchlistCardState =
  | { kind: 'lazy' }
  | { kind: 'loading' }
  | { kind: 'unauthenticated'; signInHint?: string }
  | {
      kind: 'ready';
      candidate: MediaCandidate;
      watchedSaving?: WatchedAction;
      inlineError?: MdblistErrorPayload;
      signInHint?: string;
    }
  | {
      kind: 'in_watchlist';
      candidate: MediaCandidate;
      watchedSaving?: WatchedAction;
      inlineError?: MdblistErrorPayload;
      signInHint?: string;
    }
  | {
      kind: 'saving';
      candidate: MediaCandidate;
      pendingAction: WatchlistAction;
    }
  | {
      kind: 'ambiguous';
      candidates: MediaCandidate[];
      query: string;
      year?: number;
    }
  | { kind: 'needs_search'; query: string; year?: number }
  | { kind: 'not_found'; query: string; year?: number }
  | { kind: 'error'; error: MdblistErrorPayload; signInHint?: string };

export interface WatchlistCardProps {
  state: WatchlistCardState;
  picker?: PickerState;
  onToggleWatchlist: (action: WatchlistAction, candidate: MediaCandidate) => void;
  onToggleWatched?: (action: WatchedAction, candidate: MediaCandidate) => void;
  onSignInClick: () => void;
  onDismissError: () => void;
  onCheckClick?: () => void;
  onOpenPicker?: (mode: PickerOpenMode) => void;
  onClosePicker?: (restoreFocus?: boolean) => void;
  onSearchPicker?: (query: string) => void;
  onSelectCandidate?: (candidate: MediaCandidate) => void;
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

function EyeIcon() {
  return (
    <svg
      class="gtm-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M1.5 8s2.4-4.2 6.5-4.2S14.5 8 14.5 8s-2.4 4.2-6.5 4.2S1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
    </svg>
  );
}

function BrandLabel() {
  return (
    <p class="gtm-brand">
      <MdblistLogo size={18} className="gtm-brand-logo" />
      <span>MDBList</span>
    </p>
  );
}

function ExternalLinkIcon() {
  return (
    <svg
      class="gtm-icon gtm-icon-sm"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M9.5 2.5h4v4" />
      <path d="M13.5 2.5L7.5 8.5" />
      <path d="M12.5 9.2v3.3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3.3" />
    </svg>
  );
}

function formatCandidateTitle(candidate: MediaCandidate): string {
  return candidate.year ? `${candidate.title} (${candidate.year})` : candidate.title;
}

function CandidateDetails({ candidate }: { candidate: MediaCandidate }) {
  return (
    <>
      <div class="gtm-header">
        <BrandLabel />
        <span class="gtm-badge">{formatTypeBadge(candidate)}</span>
      </div>
      <p class="gtm-media-title">{formatCandidateTitle(candidate)}</p>
    </>
  );
}

interface CandidateFeedbackProps {
  candidate: MediaCandidate;
  triggerRef: Ref<HTMLButtonElement>;
  showPicker: boolean;
  pickerId: string;
  inlineError?: MdblistErrorPayload;
  signInHint?: string;
  onOpenPicker?: (mode: PickerOpenMode) => void;
  onDismissError: () => void;
  onSignInClick: () => void;
  onAlertKeyDown: (event: KeyboardEvent) => void;
}

function CandidateFeedback({
  candidate,
  triggerRef,
  showPicker,
  pickerId,
  inlineError,
  signInHint,
  onOpenPicker,
  onDismissError,
  onSignInClick,
  onAlertKeyDown,
}: CandidateFeedbackProps) {
  return (
    <>
      <div class="gtm-footer-row">
        <a
          class="gtm-link-btn gtm-external-link"
          href={getMdblistItemUrl(candidate)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${candidate.title} on MDBList (opens in new tab)`}
        >
          <span>Open on MDBList</span>
          <ExternalLinkIcon />
        </a>
        {onOpenPicker ? (
          <button
            ref={triggerRef}
            type="button"
            class="gtm-link-btn"
            data-gtm-picker-trigger="true"
            aria-expanded={showPicker}
            aria-haspopup="dialog"
            aria-controls={showPicker ? pickerId : undefined}
            onClick={() => onOpenPicker('wrong_match')}
          >
            Wrong match?
          </button>
        ) : null}
      </div>
      {inlineError ? (
        <div class="gtm-alert" role="alert" onKeyDown={onAlertKeyDown}>
          <span>{inlineError.message}</span>
          <button
            type="button"
            class="gtm-dismiss-btn"
            aria-label="Dismiss error"
            onClick={onDismissError}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      {inlineError?.kind === 'unauthorized' ? (
        <button
          type="button"
          class="gtm-btn gtm-btn-secondary"
          onClick={onSignInClick}
        >
          Sign in to MDBList
        </button>
      ) : null}
      {signInHint ? <p class="gtm-note">{signInHint}</p> : null}
    </>
  );
}

interface WatchedButtonProps {
  candidate: MediaCandidate;
  watchedSaving?: WatchedAction;
  disabled?: boolean;
  onToggleWatched?: (action: WatchedAction, candidate: MediaCandidate) => void;
}

function WatchedButton({
  candidate,
  watchedSaving,
  disabled = false,
  onToggleWatched,
}: WatchedButtonProps) {
  const isWatched = Boolean(candidate.watched);

  if (watchedSaving) {
    const label =
      watchedSaving === 'mark'
        ? `Marking ${candidate.title} as watched`
        : `Removing ${candidate.title} from watched history`;
    return (
      <button
        type="button"
        class="gtm-btn gtm-btn-secondary gtm-btn-watched"
        aria-label={label}
        aria-pressed={isWatched}
        disabled
      >
        <span class="gtm-spinner" aria-hidden="true" />
        <span>{watchedSaving === 'mark' ? 'Marking...' : 'Removing...'}</span>
      </button>
    );
  }

  if (isWatched) {
    return (
      <button
        type="button"
        class="gtm-btn gtm-btn-watched gtm-btn-watched-active"
        aria-label={`Watched. Remove ${candidate.title} from MDBList watched history.`}
        aria-pressed="true"
        disabled={disabled}
        onClick={() => onToggleWatched?.('unmark', candidate)}
      >
        <span class="gtm-watched-default">
          <CheckIcon />
          <span>Watched</span>
        </span>
        <span class="gtm-watched-hover">
          <span>Remove</span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      class="gtm-btn gtm-btn-secondary gtm-btn-watched"
      aria-label={`Mark ${candidate.title} as watched on MDBList`}
      aria-pressed="false"
      disabled={disabled}
      onClick={() => onToggleWatched?.('mark', candidate)}
    >
      <EyeIcon />
      <span>Mark watched</span>
    </button>
  );
}

export function WatchlistCard({
  state,
  picker,
  onToggleWatchlist,
  onToggleWatched,
  onSignInClick,
  onDismissError,
  onCheckClick,
  onOpenPicker,
  onClosePicker,
  onSearchPicker,
  onSelectCandidate,
}: WatchlistCardProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const primaryActionRef = useRef<HTMLButtonElement | null>(null);
  const pickerId = `gtm-picker-${useId()}`;

  const handleClosePicker = (restoreFocus?: boolean) => {
    onClosePicker?.(restoreFocus);
    if (restoreFocus) {
      queueMicrotask(() => {
        triggerRef.current?.focus();
      });
    }
  };

  const handleSelectCandidate = (candidate: MediaCandidate) => {
    onSelectCandidate?.(candidate);
    queueMicrotask(() => {
      triggerRef.current?.focus();
    });
  };

  const handleAlertKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onDismissError();
      queueMicrotask(() => {
        primaryActionRef.current?.focus();
      });
    }
  };

  let announcement = '';
  if (state.kind === 'lazy') {
    announcement = 'Automatic lookup is turned off. Click Check MDBList to look up this title.';
  } else if (state.kind === 'loading') {
    announcement = 'Checking MDBList.';
  } else if (state.kind === 'unauthenticated') {
    announcement = 'Sign in to MDBList to check your watchlist.';
  } else if (state.kind === 'saving') {
    announcement =
      state.pendingAction === 'add'
        ? 'Adding to MDBList watchlist.'
        : 'Removing from MDBList watchlist.';
  } else if (state.kind === 'ready') {
    if (state.watchedSaving === 'mark') {
      announcement = `Marking ${state.candidate.title} as watched.`;
    } else if (state.watchedSaving === 'unmark') {
      announcement = `Removing ${state.candidate.title} from watched history.`;
    } else {
      announcement = `${state.candidate.title} is ready to add to your MDBList watchlist.${
        state.candidate.watched ? ' Marked as watched.' : ''
      }`;
    }
  } else if (state.kind === 'in_watchlist') {
    if (state.watchedSaving === 'mark') {
      announcement = `Marking ${state.candidate.title} as watched.`;
    } else if (state.watchedSaving === 'unmark') {
      announcement = `Removing ${state.candidate.title} from watched history.`;
    } else {
      announcement = `${state.candidate.title} is in your MDBList watchlist.${
        state.candidate.watched ? ' Marked as watched.' : ''
      }`;
    }
  } else if (state.kind === 'ambiguous') {
    announcement = `${state.candidates.length} matches found on MDBList.`;
  } else if (state.kind === 'needs_search') {
    announcement = 'No IMDb ID found on this page.';
  } else if (state.kind === 'not_found') {
    announcement = 'Not found on MDBList.';
  }

  const isWatchedBusy =
    (state.kind === 'ready' || state.kind === 'in_watchlist') &&
    Boolean(state.watchedSaving);
  const isBusy = state.kind === 'loading' || state.kind === 'saving' || isWatchedBusy;
  const showPicker =
    Boolean(picker?.open) &&
    state.kind !== 'lazy' &&
    state.kind !== 'loading' &&
    state.kind !== 'saving' &&
    state.kind !== 'unauthenticated';

  return (
    <div
      class="gtm-card"
      role="region"
      aria-label="MDBList watchlist"
      aria-busy={isBusy ? 'true' : undefined}
      data-state={state.kind}
    >
      <span class="gtm-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>

      {state.kind === 'lazy' ? (
        <>
          <div class="gtm-header">
            <BrandLabel />
          </div>
          <p class="gtm-meta">Automatic lookup is turned off.</p>
          <button
            type="button"
            class="gtm-btn gtm-btn-secondary"
            aria-label="Check MDBList for this title"
            onClick={onCheckClick}
          >
            Check MDBList
          </button>
        </>
      ) : null}

      {state.kind === 'loading' ? (
        <>
          <div class="gtm-header">
            <BrandLabel />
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
            <BrandLabel />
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
          <div class="gtm-action-row">
            <button
              ref={primaryActionRef}
              type="button"
              class="gtm-btn gtm-btn-secondary gtm-btn-watchlist"
              aria-label={`Add ${state.candidate.title} to MDBList watchlist`}
              disabled={Boolean(state.watchedSaving)}
              onClick={() => onToggleWatchlist('add', state.candidate)}
            >
              <PlusIcon />
              <span>Add to watchlist</span>
            </button>
            <WatchedButton
              candidate={state.candidate}
              watchedSaving={state.watchedSaving}
              onToggleWatched={onToggleWatched}
            />
          </div>
          <CandidateFeedback
            candidate={state.candidate}
            triggerRef={triggerRef}
            showPicker={showPicker}
            pickerId={pickerId}
            inlineError={state.inlineError}
            signInHint={state.signInHint}
            onOpenPicker={onOpenPicker}
            onDismissError={onDismissError}
            onSignInClick={onSignInClick}
            onAlertKeyDown={handleAlertKeyDown}
          />
        </>
      ) : null}

      {state.kind === 'in_watchlist' ? (
        <>
          <CandidateDetails candidate={state.candidate} />
          <div class="gtm-action-row">
            <button
              ref={primaryActionRef}
              type="button"
              class="gtm-btn gtm-btn-saved gtm-btn-watchlist"
              aria-label={`In watchlist. Remove ${state.candidate.title} from MDBList watchlist.`}
              disabled={Boolean(state.watchedSaving)}
              onClick={() => onToggleWatchlist('remove', state.candidate)}
            >
              <span class="gtm-saved-default">
                <CheckIcon />
                <span>In watchlist</span>
              </span>
              <span class="gtm-saved-hover">
                <span>Remove</span>
              </span>
            </button>
            <WatchedButton
              candidate={state.candidate}
              watchedSaving={state.watchedSaving}
              onToggleWatched={onToggleWatched}
            />
          </div>
          <CandidateFeedback
            candidate={state.candidate}
            triggerRef={triggerRef}
            showPicker={showPicker}
            pickerId={pickerId}
            inlineError={state.inlineError}
            signInHint={state.signInHint}
            onOpenPicker={onOpenPicker}
            onDismissError={onDismissError}
            onSignInClick={onSignInClick}
            onAlertKeyDown={handleAlertKeyDown}
          />
        </>
      ) : null}

      {state.kind === 'saving' ? (
        <>
          <CandidateDetails candidate={state.candidate} />
          <div class="gtm-action-row">
            <button
              type="button"
              class="gtm-btn gtm-btn-secondary gtm-btn-watchlist"
              aria-label={
                state.pendingAction === 'add'
                  ? `Adding ${state.candidate.title} to MDBList watchlist`
                  : `Removing ${state.candidate.title} from MDBList watchlist`
              }
              disabled
            >
              <span class="gtm-spinner" aria-hidden="true" />
              <span>{state.pendingAction === 'add' ? 'Adding...' : 'Removing...'}</span>
            </button>
            <WatchedButton
              candidate={state.candidate}
              disabled
              onToggleWatched={onToggleWatched}
            />
          </div>
          <CandidateFeedback
            candidate={state.candidate}
            triggerRef={triggerRef}
            showPicker={showPicker}
            pickerId={pickerId}
            onOpenPicker={onOpenPicker}
            onDismissError={onDismissError}
            onSignInClick={onSignInClick}
            onAlertKeyDown={handleAlertKeyDown}
          />
        </>
      ) : null}

      {state.kind === 'ambiguous' ? (
        <>
          <div class="gtm-header">
            <BrandLabel />
          </div>
          <p class="gtm-meta">Multiple matches found on MDBList.</p>
          <button
            ref={triggerRef}
            type="button"
            class="gtm-btn gtm-btn-primary"
            data-gtm-picker-trigger="true"
            aria-expanded={showPicker}
            aria-haspopup="dialog"
            aria-controls={showPicker ? pickerId : undefined}
            onClick={() => onOpenPicker?.('ambiguous')}
          >
            Choose match ({state.candidates.length})
          </button>
        </>
      ) : null}

      {state.kind === 'needs_search' ? (
        <>
          <div class="gtm-header">
            <BrandLabel />
          </div>
          <p class="gtm-meta">No IMDb ID found on this page.</p>
          {onOpenPicker ? (
            <button
              ref={triggerRef}
              type="button"
              class="gtm-btn gtm-btn-secondary"
              data-gtm-picker-trigger="true"
              aria-expanded={showPicker}
              aria-haspopup="dialog"
              aria-controls={showPicker ? pickerId : undefined}
              onClick={() => onOpenPicker('manual_search')}
            >
              Search MDBList
            </button>
          ) : null}
        </>
      ) : null}

      {state.kind === 'not_found' ? (
        <>
          <div class="gtm-header">
            <BrandLabel />
          </div>
          <p class="gtm-meta">Not found on MDBList.</p>
          {onOpenPicker ? (
            <button
              ref={triggerRef}
              type="button"
              class="gtm-btn gtm-btn-secondary"
              data-gtm-picker-trigger="true"
              aria-expanded={showPicker}
              aria-haspopup="dialog"
              aria-controls={showPicker ? pickerId : undefined}
              onClick={() => onOpenPicker('manual_search')}
            >
              Search MDBList
            </button>
          ) : null}
        </>
      ) : null}

      {state.kind === 'error' ? (
        <>
          <div class="gtm-header">
            <BrandLabel />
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

      {showPicker && picker && onSearchPicker && onSelectCandidate ? (
        <DisambiguationPicker
          id={pickerId}
          initialQuery={picker.query}
          candidates={picker.candidates}
          isSearching={picker.isSearching}
          hasSearched={picker.hasSearched}
          error={picker.error}
          signInHint={picker.signInHint}
          onSearch={onSearchPicker}
          onSelect={handleSelectCandidate}
          onClose={handleClosePicker}
          onSignInClick={onSignInClick}
        />
      ) : null}
    </div>
  );
}
