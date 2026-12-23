export type MediaType = 'movie' | 'show';

export type MediaTypeHint = MediaType | 'any';

export interface MediaCandidate {
  mediaType: MediaType;
  title: string;
  year?: number;
  imdbId?: string;
  tmdbId?: number;
  mdblistId?: string;
  posterUrl?: string;
  score?: number;
  inWatchlist?: boolean;
  watched?: boolean;
}

export interface RateLimitSnapshot {
  limit: number;
  remaining: number;
  resetAt?: string;
}

export interface UserSummary {
  username: string;
  displayName?: string;
  avatarUrl?: string;
  plan?: string;
  rateLimit?: RateLimitSnapshot;
}

export type AuthFlowKind = 'pkce' | 'device_code';

export type AuthErrorCode =
  | 'unconfigured'
  | 'state_mismatch'
  | 'access_denied'
  | 'expired_token'
  | 'invalid_grant'
  | 'cancelled'
  | 'network'
  | 'oauth_error'
  | 'signed_out';

export interface AuthErrorPayload {
  code: AuthErrorCode;
  message: string;
}

export type DeviceCodeState =
  | { status: 'idle' }
  | {
      status: 'authorizing';
      userCode: string;
      verificationUri: string;
      verificationUriComplete?: string;
      expiresAt: number;
      intervalSeconds: number;
      message?: string;
    }
  | {
      status: 'error';
      code: AuthErrorCode;
      message: string;
    };

export type AuthStatus =
  | {
      state: 'signed_out';
      clientConfigured?: boolean;
      deviceClientConfigured?: boolean;
      pkceSupported?: boolean;
    }
  | {
      state: 'signed_in';
      user?: UserSummary;
      clientConfigured?: boolean;
      deviceClientConfigured?: boolean;
      pkceSupported?: boolean;
    };

export type MdblistErrorKind =
  | 'rate_limit'
  | 'unauthorized'
  | 'not_found'
  | 'network'
  | 'http';

export type RateLimitScope = 'daily' | 'short_window';

export interface MdblistErrorPayload {
  kind: MdblistErrorKind;
  message: string;
  status?: number;
  retryAfterSeconds?: number;
  rateLimitScope?: RateLimitScope;
}

export interface MediaLookupInput {
  title: string;
  year?: number;
  imdbId?: string;
  mediaTypeHint: MediaTypeHint;
}

export type MediaLookupSource = 'imdb' | 'search_imdb' | 'search' | 'cache';

export type MediaLookupResult =
  | {
      status: 'resolved';
      candidate: MediaCandidate;
      inWatchlist: boolean;
      source: MediaLookupSource;
    }
  | {
      status: 'ambiguous';
      candidates: MediaCandidate[];
      query: string;
      year?: number;
    }
  | {
      status: 'unsupported_episode';
      reason: string;
    }
  | {
      status: 'not_found';
      query: string;
      year?: number;
    }
  | {
      status: 'unauthenticated';
    }
  | {
      status: 'needs_search';
      query: string;
      year?: number;
    }
  | {
      status: 'error';
      error: MdblistErrorPayload;
    };

export type WatchlistAction = 'add' | 'remove';

export interface WatchlistToggleInput {
  action: WatchlistAction;
  candidate: MediaCandidate;
}

export type WatchlistToggleResult =
  | {
      ok: true;
      action: WatchlistAction;
      inWatchlist: boolean;
      candidate: MediaCandidate;
    }
  | {
      ok: false;
      error: MdblistErrorPayload;
    };

export type WatchedAction = 'mark' | 'unmark';

export interface WatchedToggleInput {
  action: WatchedAction;
  candidate: MediaCandidate;
}

export type WatchedToggleResult =
  | {
      ok: true;
      action: WatchedAction;
      watched: boolean;
      candidate: MediaCandidate;
    }
  | {
      ok: false;
      error: MdblistErrorPayload;
    };
