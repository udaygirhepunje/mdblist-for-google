export const MDBLIST_API_BASE_URL = 'https://api.mdblist.com';

// Trailing slashes are required by MDBList OAuth endpoints.
export const MDBLIST_AUTHORIZE_URL = 'https://mdblist.com/oauth/authorize/';
export const MDBLIST_TOKEN_URL = `${MDBLIST_API_BASE_URL}/oauth/token/`;
export const MDBLIST_DEVICE_AUTH_URL = `${MDBLIST_API_BASE_URL}/oauth/device-authorization/`;
export const MDBLIST_REVOKE_TOKEN_URL = `${MDBLIST_API_BASE_URL}/oauth/revoke_token/`;
export const MDBLIST_USER_URL = `${MDBLIST_API_BASE_URL}/user`;
export const MDBLIST_WATCHLIST_URL = 'https://mdblist.com/';

export function getMdblistWatchlistUrl(username?: string): string {
  const cleaned = username?.trim().replace(/^@+/, '');
  if (!cleaned) {
    return MDBLIST_WATCHLIST_URL;
  }
  return `https://mdblist.com/@${encodeURIComponent(cleaned)}/watchlist`;
}

export const MDBLIST_OAUTH_SCOPE = 'write';
export const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
export const DEFAULT_EXPIRES_IN_SECONDS = 30 * 24 * 60 * 60;
export const DEFAULT_DEVICE_INTERVAL_SECONDS = 5;
export const SLOW_DOWN_INCREMENT_SECONDS = 5;
export const OAUTH_CALLBACK_PATH = 'callback';

export const STORAGE_KEYS = {
  tokens: 'mdblist_auth_tokens',
  user: 'mdblist_user_summary',
  rateLimit: 'mdblist_rate_limit',
  deviceSession: 'mdblist_device_code_session',
} as const;

export const CLEAR_ON_SIGN_OUT_PREFIXES = [
  'mdblist_watchlist_',
  'mdblist_watched_',
  'mdblist_cache_',
] as const;

export function getClientId(): string | null {
  const raw = import.meta.env?.VITE_MDBLIST_CLIENT_ID;
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getDeviceClientId(): string | null {
  const raw = import.meta.env?.VITE_MDBLIST_DEVICE_CLIENT_ID;
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}
