import type {
  MdblistErrorKind,
  MdblistErrorPayload,
  MediaCandidate,
  MediaLookupInput,
  MediaLookupResult,
  RateLimitScope,
  WatchedAction,
  WatchedToggleInput,
  WatchedToggleResult,
  WatchlistAction,
  WatchlistToggleInput,
  WatchlistToggleResult,
} from '../shared/types';

export type {
  MdblistErrorKind,
  MdblistErrorPayload,
  MediaCandidate,
  MediaLookupInput,
  MediaLookupResult,
  RateLimitScope,
  WatchedAction,
  WatchedToggleInput,
  WatchedToggleResult,
  WatchlistAction,
  WatchlistToggleInput,
  WatchlistToggleResult,
};

export const WATCHLIST_STORAGE_PREFIX = 'mdblist_watchlist_';
export const WATCHED_STORAGE_PREFIX = 'mdblist_watched_';
export const CACHE_STORAGE_PREFIX = 'mdblist_cache_';

export type FetchFn = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface MdblistApiErrorOptions {
  status?: number;
  retryAfterSeconds?: number;
  rateLimitScope?: RateLimitScope;
  cause?: unknown;
}

export class MdblistApiError extends Error {
  readonly kind: MdblistErrorKind;
  readonly status?: number;
  readonly retryAfterSeconds?: number;
  readonly rateLimitScope?: RateLimitScope;

  constructor(
    kind: MdblistErrorKind,
    message: string,
    options: MdblistApiErrorOptions = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'MdblistApiError';
    this.kind = kind;
    this.status = options.status;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.rateLimitScope = options.rateLimitScope;
  }
}

export type NormalizedItemResult =
  | { kind: 'candidate'; candidate: MediaCandidate }
  | { kind: 'unsupported_episode'; reason: string }
  | { kind: 'invalid' };

export type NormalizedLookupOutcome =
  | { status: 'resolved'; candidate: MediaCandidate; source: 'imdb' | 'search_imdb' }
  | { status: 'unsupported_episode'; reason: string }
  | { status: 'not_found' };

/**
 * Optional hook for Ticket 05 (local watchlist ID snapshot).
 */
export interface WatchlistMembershipStore {
  hasItem(candidate: MediaCandidate): Promise<boolean>;
  setItem?(candidate: MediaCandidate, inWatchlist: boolean): Promise<void>;
}

/**
 * Optional hook for Ticket 09 (local watched ID snapshot).
 */
export interface WatchedMembershipStore {
  hasItem(candidate: MediaCandidate): Promise<boolean>;
  setItem?(candidate: MediaCandidate, watched: boolean): Promise<void>;
}

/**
 * Optional hook for Ticket 05 (24h metadata lookup cache).
 */
export interface MediaLookupCache {
  get(key: string): Promise<MediaLookupResult | null>;
  set(key: string, value: MediaLookupResult): Promise<void>;
}

/**
 * Optional hook for Ticket 06 (title/year fallback search & disambiguation).
 */
export type FallbackSearchHandler = (
  input: MediaLookupInput,
) => Promise<MediaLookupResult>;
