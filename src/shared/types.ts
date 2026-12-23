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

export type AuthStatus =
  | { state: 'signed_out' }
  | { state: 'signed_in'; user?: UserSummary };
