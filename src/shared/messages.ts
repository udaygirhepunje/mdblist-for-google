import type { ExtensionSettings } from './settings';
import type {
  AuthErrorPayload,
  AuthStatus,
  DeviceCodeState,
  MediaLookupInput,
  MediaLookupResult,
  WatchedToggleInput,
  WatchedToggleResult,
  WatchlistToggleInput,
  WatchlistToggleResult,
} from './types';

export interface MediaSearchInput {
  query: string;
  year?: number;
}

export type ExtensionMessage =
  | { type: 'PING' }
  | { type: 'AUTH_GET_STATUS' }
  | { type: 'AUTH_SIGN_IN_PKCE' }
  | { type: 'AUTH_DEVICE_START' }
  | { type: 'AUTH_DEVICE_STATUS' }
  | { type: 'AUTH_DEVICE_CANCEL' }
  | { type: 'AUTH_SIGN_OUT' }
  | { type: 'AUTH_REFRESH_ACCOUNT' }
  | { type: 'AUTH_OPEN_POPUP' }
  | { type: 'SETTINGS_GET' }
  | { type: 'SETTINGS_UPDATE'; payload: Partial<ExtensionSettings> }
  | { type: 'MEDIA_LOOKUP'; payload: MediaLookupInput }
  | { type: 'MEDIA_SEARCH'; payload: MediaSearchInput }
  | { type: 'WATCHLIST_TOGGLE'; payload: WatchlistToggleInput }
  | { type: 'WATCHED_TOGGLE'; payload: WatchedToggleInput };

export interface PingResponse {
  ok: true;
  source: 'background';
}

export type AuthStatusResult =
  | { ok: true; status: AuthStatus }
  | { ok: false; error: AuthErrorPayload; status?: AuthStatus };

export type AuthDeviceStartResult =
  | { ok: true; deviceFlow: DeviceCodeState }
  | { ok: false; error: AuthErrorPayload };

export interface AuthDeviceCancelResult {
  ok: true;
  deviceFlow: DeviceCodeState;
}

export interface AuthSignOutResult {
  ok: true;
  status: AuthStatus;
}

export const OPEN_POPUP_FALLBACK_MESSAGE =
  'Click the MDBList for Google icon in your browser toolbar or extensions menu to sign in.';

export interface AuthOpenPopupResult {
  ok: boolean;
  fallbackMessage?: string;
}

export type ExtensionResponse<M extends ExtensionMessage> = M extends { type: 'PING' }
  ? PingResponse
  : M extends { type: 'AUTH_GET_STATUS' }
    ? AuthStatus
    : M extends { type: 'AUTH_SIGN_IN_PKCE' }
      ? AuthStatusResult
      : M extends { type: 'AUTH_DEVICE_START' }
        ? AuthDeviceStartResult
        : M extends { type: 'AUTH_DEVICE_STATUS' }
          ? DeviceCodeState
          : M extends { type: 'AUTH_DEVICE_CANCEL' }
            ? AuthDeviceCancelResult
            : M extends { type: 'AUTH_SIGN_OUT' }
              ? AuthSignOutResult
              : M extends { type: 'AUTH_REFRESH_ACCOUNT' }
                ? AuthStatusResult
                : M extends { type: 'AUTH_OPEN_POPUP' }
                  ? AuthOpenPopupResult
                  : M extends { type: 'SETTINGS_GET' }
                    ? ExtensionSettings
                    : M extends { type: 'SETTINGS_UPDATE' }
                      ? ExtensionSettings
                      : M extends { type: 'MEDIA_LOOKUP' }
                        ? MediaLookupResult
                        : M extends { type: 'MEDIA_SEARCH' }
                          ? MediaLookupResult
                          : M extends { type: 'WATCHLIST_TOGGLE' }
                            ? WatchlistToggleResult
                            : M extends { type: 'WATCHED_TOGGLE' }
                              ? WatchedToggleResult
                              : never;

const VALID_MESSAGE_TYPES = new Set<string>([
  'PING',
  'AUTH_GET_STATUS',
  'AUTH_SIGN_IN_PKCE',
  'AUTH_DEVICE_START',
  'AUTH_DEVICE_STATUS',
  'AUTH_DEVICE_CANCEL',
  'AUTH_SIGN_OUT',
  'AUTH_REFRESH_ACCOUNT',
  'AUTH_OPEN_POPUP',
  'SETTINGS_GET',
  'SETTINGS_UPDATE',
  'MEDIA_LOOKUP',
  'MEDIA_SEARCH',
  'WATCHLIST_TOGGLE',
  'WATCHED_TOGGLE',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  if (!isPlainRecord(value) || typeof value.type !== 'string') {
    return false;
  }
  if (!VALID_MESSAGE_TYPES.has(value.type)) {
    return false;
  }
  if (value.type === 'SETTINGS_UPDATE') {
    if (!isPlainRecord(value.payload)) {
      return false;
    }
    if (
      value.payload.lazyLookup !== undefined &&
      typeof value.payload.lazyLookup !== 'boolean'
    ) {
      return false;
    }
    return true;
  }
  if (value.type === 'MEDIA_LOOKUP') {
    return (
      isPlainRecord(value.payload) &&
      typeof value.payload.title === 'string' &&
      (value.payload.mediaTypeHint === 'movie' ||
        value.payload.mediaTypeHint === 'show' ||
        value.payload.mediaTypeHint === 'any')
    );
  }
  if (value.type === 'MEDIA_SEARCH') {
    if (
      !isPlainRecord(value.payload) ||
      typeof value.payload.query !== 'string' ||
      value.payload.query.trim().length === 0
    ) {
      return false;
    }
    if (
      value.payload.year !== undefined &&
      (typeof value.payload.year !== 'number' || !Number.isFinite(value.payload.year))
    ) {
      return false;
    }
    return true;
  }
  if (value.type === 'WATCHLIST_TOGGLE') {
    return (
      isPlainRecord(value.payload) &&
      (value.payload.action === 'add' || value.payload.action === 'remove') &&
      isPlainRecord(value.payload.candidate) &&
      (value.payload.candidate.mediaType === 'movie' ||
        value.payload.candidate.mediaType === 'show')
    );
  }
  if (value.type === 'WATCHED_TOGGLE') {
    return (
      isPlainRecord(value.payload) &&
      (value.payload.action === 'mark' || value.payload.action === 'unmark') &&
      isPlainRecord(value.payload.candidate) &&
      (value.payload.candidate.mediaType === 'movie' ||
        value.payload.candidate.mediaType === 'show')
    );
  }
  return true;
}
