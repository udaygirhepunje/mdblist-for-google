import { browser } from '../shared/browser';
import {
  createAuthService,
  type AuthService,
  type CreateAuthServiceOptions,
  type GetValidAccessTokenOptions,
  type SignOutListener,
} from './service';

let defaultAuthService: AuthService | null = null;

export function getAuthService(): AuthService {
  if (!defaultAuthService) {
    defaultAuthService = createAuthService({
      storage: browser.storage.local,
      identity: browser.identity,
      runtime: browser.runtime,
    });
  }
  return defaultAuthService;
}

export function getValidAccessToken(
  options?: GetValidAccessTokenOptions,
): Promise<string> {
  return getAuthService().getValidAccessToken(options);
}

export function authenticatedFetch(
  input: string | URL,
  init?: RequestInit,
): Promise<Response> {
  return getAuthService().authenticatedFetch(input, init);
}

export {
  createAuthService,
  type AuthService,
  type CreateAuthServiceOptions,
  type GetValidAccessTokenOptions,
  type SignOutListener,
};
export { createPkceAdapter } from './adapters/pkceAdapter';
export {
  createDeviceCodeAdapter,
  type ActiveDeviceAuthorization,
  type DeviceCodeAdapter,
} from './adapters/deviceCodeAdapter';
export {
  base64UrlEncode,
  buildAuthorizationUrl,
  createPkcePair,
  deriveCodeChallenge,
  generateCodeVerifier,
  generateState,
  parseAuthorizationCallback,
  type PkcePair,
} from './pkce';
export {
  normalizeResetTimestamp,
  parseRateLimitHeaders,
  parseUserRateLimit,
  parseUserResponse,
} from './rateLimit';
export {
  clearAuthStorage,
  clearStoredDeviceSession,
  getStoredDeviceSession,
  getStoredRateLimit,
  getStoredTokens,
  getStoredUser,
  setStoredDeviceSession,
  setStoredRateLimit,
  setStoredTokens,
  setStoredUser,
} from './storage';
export {
  CLEAR_ON_SIGN_OUT_PREFIXES,
  DEFAULT_DEVICE_INTERVAL_SECONDS,
  getClientId,
  getDeviceClientId,
  getMdblistWatchlistUrl,
  MDBLIST_API_BASE_URL,
  MDBLIST_AUTHORIZE_URL,
  MDBLIST_DEVICE_AUTH_URL,
  MDBLIST_OAUTH_SCOPE,
  MDBLIST_REVOKE_TOKEN_URL,
  MDBLIST_TOKEN_URL,
  MDBLIST_USER_URL,
  MDBLIST_WATCHLIST_URL,
  SLOW_DOWN_INCREMENT_SECONDS,
  STORAGE_KEYS,
  TOKEN_REFRESH_BUFFER_MS,
} from './config';
export {
  AuthError,
  isAuthError,
  isCompleteIdentity,
  toAuthErrorPayload,
  type AuthAdapter,
  type AuthAdapterContext,
  type AuthDependencies,
  type DeviceAuthorizationResponse,
  type FetchFn,
  type IdentityLike,
  type RuntimeLike,
  type SleepFn,
  type StorageAreaLike,
  type StoredDeviceSession,
  type StoredTokens,
  type TokenResponse,
} from './types';
