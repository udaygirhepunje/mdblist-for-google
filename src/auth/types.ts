import type {
  AuthErrorCode,
  AuthErrorPayload,
  AuthFlowKind,
  DeviceCodeState,
} from '../shared/types';

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
  tokenType?: string;
  clientId?: string;
}

export interface StoredDeviceSession {
  clientId: string;
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete?: string;
  expiresAt: number;
  intervalSeconds: number;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

export interface DeviceAuthorizationResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete?: string;
  expires_in: number;
  interval?: number;
}

export interface OAuthErrorBody {
  error?: string;
  error_description?: string;
}

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly status?: number;

  constructor(code: AuthErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.status = status;
  }

  toPayload(): AuthErrorPayload {
    return {
      code: this.code,
      message: this.message,
    };
  }
}

export interface StorageAreaLike {
  get(
    keys?: string | string[] | Record<string, unknown> | null,
  ): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface IdentityLike {
  getRedirectURL(path?: string): string;
  launchWebAuthFlow(details: {
    url: string;
    interactive?: boolean;
  }): Promise<string | undefined>;
}

export interface RuntimeLike {
  getPlatformInfo?: () => Promise<{ os?: string }>;
}

export function isCompleteIdentity(
  identity: Partial<IdentityLike> | null | undefined,
): identity is IdentityLike {
  return (
    typeof identity?.launchWebAuthFlow === 'function' &&
    typeof identity?.getRedirectURL === 'function'
  );
}

export type FetchFn = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export type SleepFn = (ms: number, signal?: AbortSignal) => Promise<void>;

export interface AuthDependencies {
  storage: StorageAreaLike;
  identity?: Partial<IdentityLike> | null;
  runtime?: RuntimeLike | null;
  fetchFn: FetchFn;
  now: () => number;
  sleep: SleepFn;
  clientId: string | null;
  deviceClientId: string | null;
}

export interface AuthAdapterContext {
  clientId: string;
  fetchFn: FetchFn;
  identity: IdentityLike;
  now: () => number;
  sleep: SleepFn;
  signal?: AbortSignal;
  onDeviceStateChange?: (state: DeviceCodeState) => void;
}

export interface AuthAdapter {
  readonly kind: AuthFlowKind;
  signIn(context: AuthAdapterContext): Promise<TokenResponse>;
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}

export function toAuthErrorPayload(error: unknown): AuthErrorPayload {
  if (error instanceof AuthError) {
    return error.toPayload();
  }
  return {
    code: 'oauth_error',
    message: 'Sign in failed. Please try again.',
  };
}

export async function abortableSleep(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    throw new AuthError('cancelled', 'Sign in was cancelled.');
  }

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(new AuthError('cancelled', 'Sign in was cancelled.'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function safeParseJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function ensureHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
