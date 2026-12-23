import type {
  AuthErrorPayload,
  AuthStatus,
  DeviceCodeState,
} from './types';

export type ExtensionMessage =
  | { type: 'PING' }
  | { type: 'AUTH_GET_STATUS' }
  | { type: 'AUTH_SIGN_IN_PKCE' }
  | { type: 'AUTH_DEVICE_START' }
  | { type: 'AUTH_DEVICE_STATUS' }
  | { type: 'AUTH_DEVICE_CANCEL' }
  | { type: 'AUTH_SIGN_OUT' }
  | { type: 'AUTH_REFRESH_ACCOUNT' };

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
]);

export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false;
  }
  const { type } = value as { type: unknown };
  return typeof type === 'string' && VALID_MESSAGE_TYPES.has(type);
}
