import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { MdblistErrorPayload, MediaCandidate } from '../shared/types';

export interface DisambiguationPickerProps {
  id?: string;
  initialQuery: string;
  candidates: MediaCandidate[];
  isSearching?: boolean;
  hasSearched?: boolean;
  error?: MdblistErrorPayload | null;
  heading?: string;
  onSearch: (query: string) => void;
  onSelect: (candidate: MediaCandidate) => void;
  onClose: (restoreFocus?: boolean) => void;
  onSignInClick?: () => void;
}

export function getMdblistItemUrl(candidate: MediaCandidate): string {
  const segment = candidate.mediaType === 'movie' ? 'movie' : 'show';
  if (candidate.imdbId) {
    return `https://mdblist.com/${segment}/${encodeURIComponent(candidate.imdbId)}`;
  }
  if (candidate.mdblistId) {
    return `https://mdblist.com/${segment}/${encodeURIComponent(candidate.mdblistId)}`;
  }
  return `https://mdblist.com/?q=${encodeURIComponent(candidate.title)}`;
}

function formatTypeBadge(candidate: MediaCandidate): string {
  return candidate.mediaType === 'movie' ? 'Movie' : 'TV show';
}

function formatCandidateMeta(candidate: MediaCandidate): string | null {
  const parts: string[] = [];
  if (candidate.year !== undefined) {
    parts.push(String(candidate.year));
  }
  if (candidate.score !== undefined) {
    parts.push(`Score ${Math.round(candidate.score)}`);
  }
  if (candidate.imdbId) {
    parts.push(`IMDb ${candidate.imdbId}`);
  }
  return parts.length > 0 ? parts.join(' / ') : null;
}

function isSafePosterUrl(url: string | undefined): url is string {
  return Boolean(url && (url.startsWith('https://') || url.startsWith('http://')));
}

export function DisambiguationPicker({
  id,
  initialQuery,
  candidates,
  isSearching = false,
  hasSearched = false,
  error = null,
  heading = 'Choose a match on MDBList',
  onSearch,
  onSelect,
  onClose,
  onSignInClick,
}: DisambiguationPickerProps) {
  const [query, setQuery] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(-1);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const prevCandidatesRef = useRef(candidates);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const reactId = useId();
  const listboxId = `gtm-picker-list-${reactId}`;
  const getOptionId = (index: number) => `gtm-picker-option-${reactId}-${index}`;

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (prevCandidatesRef.current === candidates) {
      return;
    }
    prevCandidatesRef.current = candidates;
    setActiveIndex(-1);
    optionRefs.current = [];
  }, [candidates]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (activeIndex >= 0) {
      const el = optionRefs.current[activeIndex];
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [activeIndex]);

  useEffect(() => {
    const doc = dialogRef.current?.ownerDocument ?? document;

    const handleOutsidePointerDown = (event: Event) => {
      const dialog = dialogRef.current;
      if (!dialog) {
        return;
      }

      const path =
        typeof event.composedPath === 'function' ? event.composedPath() : [];
      if (path.includes(dialog)) {
        return;
      }

      const target = event.target as Node | null;
      if (target && dialog.contains(target)) {
        return;
      }

      // Let the trigger button handle its own toggle click.
      const clickedTrigger = path.some(
        (node) =>
          typeof (node as Element)?.hasAttribute === 'function' &&
          (node as Element).hasAttribute('data-gtm-picker-trigger'),
      );
      if (clickedTrigger) {
        return;
      }

      onCloseRef.current(false);
    };

    doc.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => {
      doc.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    };
  }, []);

  const handleSubmit = (event: Event) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length === 0 || isSearching) {
      return;
    }
    setActiveIndex(-1);
    onSearch(trimmed);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
      return;
    }

    if (event.key === 'ArrowDown') {
      if (candidates.length === 0) {
        return;
      }
      event.preventDefault();
      setActiveIndex((prev) => (prev < 0 ? 0 : (prev + 1) % candidates.length));
      return;
    }

    if (event.key === 'ArrowUp') {
      if (candidates.length === 0) {
        return;
      }
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? candidates.length - 1 : prev - 1));
      return;
    }

    if (event.key === 'Enter' && activeIndex >= 0 && activeIndex < candidates.length) {
      const target = event.target as Element | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'a' || tag === 'button') {
        return;
      }
      const activeCandidate = candidates[activeIndex];
      if (activeCandidate) {
        event.preventDefault();
        onSelect(activeCandidate);
      }
    }
  };

  const activeDescendant =
    activeIndex >= 0 && activeIndex < candidates.length
      ? getOptionId(activeIndex)
      : undefined;

  return (
    <div
      id={id}
      ref={dialogRef}
      class="gtm-picker"
      role="dialog"
      aria-modal="false"
      aria-label={heading}
      aria-busy={isSearching ? 'true' : undefined}
      onKeyDown={handleKeyDown}
    >
      <div class="gtm-picker-header">
        <p class="gtm-picker-title">{heading}</p>
        <button
          type="button"
          class="gtm-dismiss-btn gtm-picker-close"
          onClick={() => onClose(true)}
          aria-label="Close match picker"
        >
          Close
        </button>
      </div>

      <form class="gtm-picker-form" onSubmit={handleSubmit}>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          class="gtm-picker-input"
          value={query}
          aria-label="Search MDBList"
          aria-autocomplete="list"
          aria-expanded={!isSearching && !error && candidates.length > 0}
          aria-controls={listboxId}
          aria-activedescendant={activeDescendant}
          placeholder="Title"
          onInput={(event) => {
            setQuery((event.currentTarget as HTMLInputElement).value);
            setActiveIndex(-1);
          }}
        />
        <button
          type="submit"
          class="gtm-btn gtm-btn-secondary gtm-picker-submit"
          disabled={isSearching || query.trim().length === 0}
        >
          Search
        </button>
      </form>

      {isSearching ? (
        <div class="gtm-status-row gtm-picker-empty" role="status" aria-live="polite">
          <span class="gtm-spinner" aria-hidden="true" />
          <span>Searching MDBList...</span>
        </div>
      ) : null}

      {!isSearching && error ? (
        <div class="gtm-picker-error">
          <div class="gtm-alert" role="alert">
            <span>{error.message}</span>
          </div>
          {error.kind === 'unauthorized' && onSignInClick ? (
            <button
              type="button"
              class="gtm-btn gtm-btn-primary"
              onClick={onSignInClick}
            >
              Sign in to MDBList
            </button>
          ) : null}
        </div>
      ) : null}

      {!isSearching && !error && candidates.length === 0 ? (
        <p class="gtm-meta gtm-picker-empty">
          {hasSearched
            ? 'No matching movies or TV shows found.'
            : 'Search MDBList by title to choose a match.'}
        </p>
      ) : null}

      {!isSearching && !error && candidates.length > 0 ? (
        <div
          id={listboxId}
          class="gtm-picker-list"
          role="listbox"
          aria-label="MDBList search results"
        >
          {candidates.map((candidate, index) => {
            const isActive = index === activeIndex;
            const meta = formatCandidateMeta(candidate);
            const showPoster = isSafePosterUrl(candidate.posterUrl);
            const key = `${candidate.mediaType}:${candidate.mdblistId ?? candidate.imdbId ?? candidate.tmdbId ?? index}`;

            return (
              <div
                key={key}
                id={getOptionId(index)}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                role="option"
                aria-selected={isActive}
                data-active={isActive ? 'true' : undefined}
                class="gtm-picker-row"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => onSelect(candidate)}
              >
                {showPoster ? (
                  <img
                    class="gtm-picker-poster"
                    src={candidate.posterUrl}
                    alt=""
                    loading="lazy"
                  />
                ) : null}
                <div class="gtm-picker-row-body">
                  <div class="gtm-picker-row-top">
                    <span class="gtm-picker-row-title">{candidate.title}</span>
                    <div class="gtm-picker-badges">
                      <span class="gtm-badge">{formatTypeBadge(candidate)}</span>
                      {candidate.inWatchlist ? (
                        <span class="gtm-badge gtm-badge-saved">Saved</span>
                      ) : null}
                    </div>
                  </div>
                  <div class="gtm-picker-row-bottom">
                    {meta ? <span class="gtm-meta">{meta}</span> : <span />}
                    <a
                      class="gtm-picker-external"
                      href={getMdblistItemUrl(candidate)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${candidate.title} on MDBList (opens in new tab)`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      Open on MDBList
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
