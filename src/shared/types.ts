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
}

export interface RateLimitSnapshot {
  limit: number;
  remaining: number;
  resetAt?: string;
}

export interface UserSummary {
  username: string;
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
  | { state: 'signed_out'; clientConfigured?: boolean }
  | { state: 'signed_in'; user?: UserSummary; clientConfigured?: boolean };
