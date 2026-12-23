import type {
  AuthStatus,
  DeviceCodeState,
  RateLimitSnapshot,
  UserSummary,
} from '../shared/types';
import {
  createDeviceCodeAdapter,
  toAuthorizingState,
  type ActiveDeviceAuthorization,
  type DeviceCodeAdapter,
} from './adapters/deviceCodeAdapter';
import { createPkceAdapter, isValidTokenResponse } from './adapters/pkceAdapter';
import {
  DEFAULT_EXPIRES_IN_SECONDS,
  getClientId,
  getDeviceClientId,
  MDBLIST_OAUTH_SCOPE,
  MDBLIST_REVOKE_TOKEN_URL,
  MDBLIST_TOKEN_URL,
  MDBLIST_USER_URL,
  TOKEN_REFRESH_BUFFER_MS,
} from './config';
import { parseRateLimitHeaders, parseUserResponse } from './rateLimit';
import {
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
import {
  abortableSleep,
  AuthError,
  isCompleteIdentity,
  safeParseJson,
  toAuthErrorPayload,
  type AuthAdapter,
  type AuthDependencies,
  type OAuthErrorBody,
  type StoredDeviceSession,
  type StoredTokens,
  type TokenResponse,
} from './types';

export interface GetValidAccessTokenOptions {
  forceRefresh?: boolean;
}

export type SignOutListener = () => void | Promise<void>;

export interface AuthService {
  getStatus(): Promise<AuthStatus>;
  getDeviceFlowState(): DeviceCodeState;
  restoreDeviceFlowState(): Promise<DeviceCodeState>;
  signInWithPkce(): Promise<AuthStatus>;
  startDeviceCodeFlow(): Promise<DeviceCodeState>;
  cancelDeviceCodeFlow(): DeviceCodeState;
  refreshAccount(): Promise<AuthStatus>;
  signOut(): Promise<AuthStatus>;
  onSignOut(listener: SignOutListener): () => void;
  getValidAccessToken(options?: GetValidAccessTokenOptions): Promise<string>;
  authenticatedFetch(
    input: string | URL,
    init?: RequestInit,
  ): Promise<Response>;
}

export interface CreateAuthServiceOptions
  extends Pick<AuthDependencies, 'storage'>,
    Partial<Omit<AuthDependencies, 'storage'>> {
  pkceAdapter?: AuthAdapter;
  deviceCodeAdapter?: DeviceCodeAdapter;
  onSignOut?: SignOutListener;
}

function toStoredDeviceSession(
  clientId: string,
  authorization: ActiveDeviceAuthorization,
  intervalSeconds = authorization.intervalSeconds,
): StoredDeviceSession {
  return {
    clientId,
    deviceCode: authorization.deviceCode,
    userCode: authorization.userCode,
    verificationUri: authorization.verificationUri,
    ...(authorization.verificationUriComplete
      ? { verificationUriComplete: authorization.verificationUriComplete }
      : {}),
    expiresAt: authorization.expiresAt,
    intervalSeconds,
  };
}

function toStoredTokens(
  tokenResponse: TokenResponse,
  nowMs: number,
  existingRefreshToken?: string,
  clientId?: string,
): StoredTokens {
  const expiresInSeconds =
    typeof tokenResponse.expires_in === 'number' &&
    Number.isFinite(tokenResponse.expires_in) &&
    tokenResponse.expires_in > 0
      ? tokenResponse.expires_in
      : DEFAULT_EXPIRES_IN_SECONDS;

  const refreshToken = tokenResponse.refresh_token ?? existingRefreshToken;

  return {
    accessToken: tokenResponse.access_token,
    ...(refreshToken ? { refreshToken } : {}),
    expiresAt: nowMs + expiresInSeconds * 1000,
    scope: tokenResponse.scope ?? MDBLIST_OAUTH_SCOPE,
    tokenType: tokenResponse.token_type ?? 'Bearer',
    ...(clientId ? { clientId } : {}),
  };
}

function mergeAuthorizationHeader(
  init: RequestInit | undefined,
  accessToken: string,
): RequestInit {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  return {
    ...init,
    headers,
  };
}

export function createAuthService(
  options: CreateAuthServiceOptions,
): AuthService {
  const deps: AuthDependencies = {
    storage: options.storage,
    identity: options.identity ?? null,
    runtime: options.runtime ?? null,
    fetchFn: options.fetchFn ?? ((...args) => globalThis.fetch(...args)),
    now: options.now ?? (() => Date.now()),
    sleep: options.sleep ?? abortableSleep,
    clientId: options.clientId !== undefined ? options.clientId : getClientId(),
    deviceClientId:
      options.deviceClientId !== undefined
        ? options.deviceClientId
        : getDeviceClientId(),
  };

  const pkceAdapter = options.pkceAdapter ?? createPkceAdapter();
  const deviceCodeAdapter =
    options.deviceCodeAdapter ?? createDeviceCodeAdapter();

  let refreshPromise: Promise<string> | null = null;
  let pkceSupportedPromise: Promise<boolean> | null = null;
  let deviceFlowState: DeviceCodeState = { status: 'idle' };
  let deviceAbortController: AbortController | null = null;
  let deviceRunId = 0;
  let restoreDeviceFlowPromise: Promise<DeviceCodeState> | null = null;
  const signOutListeners = new Set<SignOutListener>();
  if (options.onSignOut) {
    signOutListeners.add(options.onSignOut);
  }

  function onSignOut(listener: SignOutListener): () => void {
    signOutListeners.add(listener);
    return () => {
      signOutListeners.delete(listener);
    };
  }

  async function notifySignOutListeners(): Promise<void> {
    for (const listener of signOutListeners) {
      try {
        await listener();
      } catch {
        // Best-effort cleanup; always proceed to clear auth storage.
      }
    }
  }

  function requireClientId(): string {
    if (!deps.clientId) {
      throw new AuthError(
        'unconfigured',
        'OAuth client ID is not configured in this build. Set VITE_MDBLIST_CLIENT_ID and rebuild.',
      );
    }
    return deps.clientId;
  }

  function requireDeviceClientId(): string {
    if (!deps.deviceClientId) {
      throw new AuthError(
        'unconfigured',
        'Device code client ID is not configured in this build. Set VITE_MDBLIST_DEVICE_CLIENT_ID and rebuild.',
      );
    }
    return deps.deviceClientId;
  }

  function isClientConfigured(): boolean {
    return deps.clientId !== null && deps.clientId.length > 0;
  }

  function isDeviceClientConfigured(): boolean {
    return deps.deviceClientId !== null && deps.deviceClientId.length > 0;
  }

  function isPkceSupported(): Promise<boolean> {
    if (!pkceSupportedPromise) {
      pkceSupportedPromise = (async () => {
        if (!isCompleteIdentity(deps.identity)) {
          return false;
        }
        const getPlatformInfo = deps.runtime?.getPlatformInfo;
        if (typeof getPlatformInfo !== 'function') {
          return true;
        }
        try {
          const info = await getPlatformInfo.call(deps.runtime);
          return info?.os?.toLowerCase() !== 'android';
        } catch {
          return true;
        }
      })();
    }
    return pkceSupportedPromise;
  }

  async function buildAuthConfigFlags(): Promise<{
    clientConfigured: boolean;
    deviceClientConfigured: boolean;
    pkceSupported: boolean;
  }> {
    return {
      clientConfigured: isClientConfigured(),
      deviceClientConfigured: isDeviceClientConfigured(),
      pkceSupported: await isPkceSupported(),
    };
  }

  async function persistRateLimitFromHeaders(
    headers: Headers,
  ): Promise<RateLimitSnapshot | null> {
    const parsed = parseRateLimitHeaders(headers);
    if (!parsed) {
      return null;
    }

    const existing = parsed.resetAt
      ? null
      : await getStoredRateLimit(deps.storage);
    const snapshot: RateLimitSnapshot =
      !parsed.resetAt && existing?.resetAt
        ? { ...parsed, resetAt: existing.resetAt }
        : parsed;

    await setStoredRateLimit(deps.storage, snapshot);
    const existingUser = await getStoredUser(deps.storage);
    if (existingUser) {
      await setStoredUser(deps.storage, {
        ...existingUser,
        rateLimit: snapshot,
      });
    }
    return snapshot;
  }

  async function buildSignedInStatus(): Promise<AuthStatus> {
    const [user, rateLimit, configFlags] = await Promise.all([
      getStoredUser(deps.storage),
      getStoredRateLimit(deps.storage),
      buildAuthConfigFlags(),
    ]);

    let mergedUser: UserSummary | undefined;
    if (user) {
      mergedUser = rateLimit ? { ...user, rateLimit } : user;
    }

    return {
      state: 'signed_in',
      ...(mergedUser ? { user: mergedUser } : {}),
      ...configFlags,
    };
  }

  async function getStatus(): Promise<AuthStatus> {
    const tokens = await getStoredTokens(deps.storage);
    if (!tokens) {
      return {
        state: 'signed_out',
        ...(await buildAuthConfigFlags()),
      };
    }

    return buildSignedInStatus();
  }

  function getDeviceFlowState(): DeviceCodeState {
    return deviceFlowState;
  }

  function clearDeviceSessionBestEffort(): Promise<void> {
    return clearStoredDeviceSession(deps.storage).catch(() => {
      // Best-effort cleanup of persisted device code session.
    });
  }

  function cancelDeviceCodeFlow(): DeviceCodeState {
    deviceRunId += 1;
    if (deviceAbortController) {
      deviceAbortController.abort();
      deviceAbortController = null;
    }
    deviceFlowState = { status: 'idle' };
    void clearDeviceSessionBestEffort();
    return deviceFlowState;
  }

  async function performRefresh(failedToken?: string): Promise<string> {
    // Single-flight lock so concurrent expiring requests share one refresh call.
    if (refreshPromise) {
      return refreshPromise;
    }

    refreshPromise = (async () => {
      const current = await getStoredTokens(deps.storage);
      if (!current) {
        throw new AuthError('signed_out', 'Not signed in to MDBList.');
      }

      // If another request already rotated the token after our failed call, reuse it.
      if (
        failedToken &&
        current.accessToken !== failedToken &&
        current.expiresAt - deps.now() > TOKEN_REFRESH_BUFFER_MS
      ) {
        return current.accessToken;
      }

      if (!current.refreshToken) {
        await clearAuthStorage(deps.storage);
        throw new AuthError(
          'signed_out',
          'Session expired. Please sign in to MDBList again.',
        );
      }

      const clientId = current.clientId ?? deps.clientId ?? deps.deviceClientId;
      if (!clientId) {
        await clearAuthStorage(deps.storage);
        throw new AuthError(
          'unconfigured',
          'OAuth client ID is not configured in this build.',
        );
      }

      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: current.refreshToken,
      });

      let response: Response;
      try {
        response = await deps.fetchFn(MDBLIST_TOKEN_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: body.toString(),
        });
      } catch {
        await clearAuthStorage(deps.storage);
        throw new AuthError(
          'signed_out',
          'Could not refresh your MDBList session. Please sign in again.',
        );
      }

      const data = await safeParseJson<TokenResponse & OAuthErrorBody>(response);

      if (!response.ok || !isValidTokenResponse(data)) {
        await clearAuthStorage(deps.storage);
        throw new AuthError(
          'invalid_grant',
          'Your MDBList session expired. Please sign in again.',
          response.status,
        );
      }

      const updatedTokens = toStoredTokens(
        data,
        deps.now(),
        current.refreshToken,
        clientId,
      );
      await setStoredTokens(deps.storage, updatedTokens);
      return updatedTokens.accessToken;
    })();

    try {
      return await refreshPromise;
    } finally {
      refreshPromise = null;
    }
  }

  async function getValidAccessToken(
    options: GetValidAccessTokenOptions = {},
  ): Promise<string> {
    if (options.forceRefresh) {
      return performRefresh();
    }

    const tokens = await getStoredTokens(deps.storage);
    if (!tokens) {
      throw new AuthError('signed_out', 'Not signed in to MDBList.');
    }

    const remainingMs = tokens.expiresAt - deps.now();
    if (remainingMs > TOKEN_REFRESH_BUFFER_MS) {
      return tokens.accessToken;
    }

    return performRefresh();
  }

  async function authenticatedFetch(
    input: string | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const accessToken = await getValidAccessToken();
    const firstResponse = await deps.fetchFn(
      input,
      mergeAuthorizationHeader(init, accessToken),
    );

    await persistRateLimitFromHeaders(firstResponse.headers);

    if (firstResponse.status !== 401) {
      return firstResponse;
    }

    // Retry once after a single-flight refresh; if refresh fails, tokens are cleared.
    let refreshedToken: string;
    try {
      refreshedToken = await performRefresh(accessToken);
    } catch {
      return firstResponse;
    }

    const retryResponse = await deps.fetchFn(
      input,
      mergeAuthorizationHeader(init, refreshedToken),
    );

    await persistRateLimitFromHeaders(retryResponse.headers);

    return retryResponse;
  }

  async function fetchAndStoreUser(): Promise<UserSummary> {
    const response = await authenticatedFetch(MDBLIST_USER_URL, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (response.status === 401) {
      await clearAuthStorage(deps.storage);
      throw new AuthError(
        'signed_out',
        'Your MDBList session expired. Please sign in again.',
        401,
      );
    }

    if (!response.ok) {
      throw new AuthError(
        'oauth_error',
        'Could not load your MDBList account details.',
        response.status,
      );
    }

    const data = await safeParseJson<unknown>(response);
    const headerRateLimit = parseRateLimitHeaders(response.headers);
    const existingRateLimit = await getStoredRateLimit(deps.storage);
    const parsedUser = parseUserResponse(data, existingRateLimit);
    const user: UserSummary = headerRateLimit
      ? {
          ...parsedUser,
          rateLimit: {
            ...headerRateLimit,
            ...(!headerRateLimit.resetAt && parsedUser.rateLimit?.resetAt
              ? { resetAt: parsedUser.rateLimit.resetAt }
              : {}),
          },
        }
      : parsedUser;

    await setStoredUser(deps.storage, user);
    if (user.rateLimit) {
      await setStoredRateLimit(deps.storage, user.rateLimit);
    }

    return user;
  }

  async function completeSignIn(
    tokenResponse: TokenResponse,
    clientId: string,
  ): Promise<AuthStatus> {
    const storedTokens = toStoredTokens(
      tokenResponse,
      deps.now(),
      undefined,
      clientId,
    );
    await setStoredTokens(deps.storage, storedTokens);

    try {
      await fetchAndStoreUser();
    } catch {
      // Keep the user signed in even if /user fails transiently; popup can retry refresh.
    }

    return buildSignedInStatus();
  }

  async function signInWithPkce(): Promise<AuthStatus> {
    if (!(await isPkceSupported()) || !isCompleteIdentity(deps.identity)) {
      throw new AuthError(
        'oauth_error',
        'Browser redirect sign-in is not supported on this platform. Use device code sign-in instead.',
      );
    }

    const clientId = requireClientId();
    cancelDeviceCodeFlow();

    const tokenResponse = await pkceAdapter.signIn({
      clientId,
      fetchFn: deps.fetchFn,
      identity: deps.identity,
      now: deps.now,
      sleep: deps.sleep,
    });

    return completeSignIn(tokenResponse, clientId);
  }

  function startDevicePolling(
    clientId: string,
    authorization: ActiveDeviceAuthorization,
    runId: number,
    controller: AbortController,
  ): void {
    let persistedIntervalSeconds = authorization.intervalSeconds;

    // Poll in the background so the popup can immediately show user_code and link.
    void deviceCodeAdapter
      .pollForToken({
        clientId,
        fetchFn: deps.fetchFn,
        now: deps.now,
        sleep: deps.sleep,
        authorization,
        signal: controller.signal,
        onDeviceStateChange(nextState) {
          if (runId !== deviceRunId || controller.signal.aborted) {
            return;
          }
          deviceFlowState = nextState;
          if (
            nextState.status === 'authorizing' &&
            nextState.intervalSeconds !== persistedIntervalSeconds
          ) {
            persistedIntervalSeconds = nextState.intervalSeconds;
            void setStoredDeviceSession(
              deps.storage,
              toStoredDeviceSession(
                clientId,
                authorization,
                nextState.intervalSeconds,
              ),
            ).catch(() => {
              // Best-effort persistence of updated polling interval.
            });
          }
        },
      })
      .then(async (tokenResponse) => {
        if (runId !== deviceRunId || controller.signal.aborted) {
          return;
        }
        await clearDeviceSessionBestEffort();
        if (runId !== deviceRunId || controller.signal.aborted) {
          return;
        }
        await completeSignIn(tokenResponse, clientId);
        if (runId === deviceRunId) {
          deviceAbortController = null;
          deviceFlowState = { status: 'idle' };
        }
      })
      .catch(async (error) => {
        if (runId !== deviceRunId) {
          return;
        }
        deviceAbortController = null;
        if (error instanceof AuthError && error.code === 'cancelled') {
          deviceFlowState = { status: 'idle' };
        } else {
          const payload = toAuthErrorPayload(error);
          deviceFlowState = {
            status: 'error',
            code: payload.code,
            message: payload.message,
          };
        }
        await clearDeviceSessionBestEffort();
      });
  }

  async function startDeviceCodeFlow(): Promise<DeviceCodeState> {
    const clientId = requireDeviceClientId();
    cancelDeviceCodeFlow();

    const runId = deviceRunId;
    const controller = new AbortController();
    deviceAbortController = controller;

    let authorization: ActiveDeviceAuthorization;
    try {
      authorization = await deviceCodeAdapter.startAuthorization({
        clientId,
        fetchFn: deps.fetchFn,
        now: deps.now,
        signal: controller.signal,
      });

      if (runId !== deviceRunId || controller.signal.aborted) {
        return deviceFlowState;
      }

      await setStoredDeviceSession(
        deps.storage,
        toStoredDeviceSession(clientId, authorization),
      );

      if (runId !== deviceRunId || controller.signal.aborted) {
        await clearDeviceSessionBestEffort();
        return deviceFlowState;
      }
    } catch (error) {
      if (runId === deviceRunId) {
        deviceAbortController = null;
        deviceFlowState = { status: 'idle' };
      }
      throw error;
    }

    deviceFlowState = toAuthorizingState(
      authorization,
      authorization.intervalSeconds,
      'Waiting for approval in your browser.',
    );

    startDevicePolling(clientId, authorization, runId, controller);
    return deviceFlowState;
  }

  async function restoreDeviceFlowState(): Promise<DeviceCodeState> {
    if (deviceAbortController !== null) {
      return deviceFlowState;
    }

    if (restoreDeviceFlowPromise) {
      return restoreDeviceFlowPromise;
    }

    restoreDeviceFlowPromise = (async () => {
      try {
        const startRunId = deviceRunId;
        const session = await getStoredDeviceSession(deps.storage);

        if (deviceAbortController !== null || startRunId !== deviceRunId) {
          return deviceFlowState;
        }

        if (!session) {
          return deviceFlowState;
        }

        const existingTokens = await getStoredTokens(deps.storage);
        if (deviceAbortController !== null || startRunId !== deviceRunId) {
          return deviceFlowState;
        }

        if (existingTokens) {
          await clearDeviceSessionBestEffort();
          if (deviceAbortController === null && startRunId === deviceRunId) {
            deviceFlowState = { status: 'idle' };
          }
          return deviceFlowState;
        }

        if (deps.now() >= session.expiresAt) {
          await clearDeviceSessionBestEffort();
          if (deviceAbortController === null && startRunId === deviceRunId) {
            deviceFlowState = {
              status: 'error',
              code: 'expired_token',
              message: 'Device code expired. Start a new code to sign in.',
            };
          }
          return deviceFlowState;
        }

        const authorization: ActiveDeviceAuthorization = {
          deviceCode: session.deviceCode,
          userCode: session.userCode,
          verificationUri: session.verificationUri,
          ...(session.verificationUriComplete
            ? { verificationUriComplete: session.verificationUriComplete }
            : {}),
          expiresAt: session.expiresAt,
          intervalSeconds: session.intervalSeconds,
        };

        const runId = deviceRunId;
        const controller = new AbortController();
        deviceAbortController = controller;
        deviceFlowState = toAuthorizingState(
          authorization,
          authorization.intervalSeconds,
          'Waiting for approval in your browser.',
        );

        startDevicePolling(session.clientId, authorization, runId, controller);
        return deviceFlowState;
      } finally {
        restoreDeviceFlowPromise = null;
      }
    })();

    return restoreDeviceFlowPromise;
  }

  async function refreshAccount(): Promise<AuthStatus> {
    const tokens = await getStoredTokens(deps.storage);
    if (!tokens) {
      return {
        state: 'signed_out',
        ...(await buildAuthConfigFlags()),
      };
    }

    await fetchAndStoreUser();
    return buildSignedInStatus();
  }

  async function signOut(): Promise<AuthStatus> {
    cancelDeviceCodeFlow();
    const tokens = await getStoredTokens(deps.storage);
    // Notify listeners (e.g. watchlist snapshot store) before any async revocation
    // so an in-flight sync completing during sign-out cannot write stale data back.
    await notifySignOutListeners();

    try {
      const revokeClientId =
        tokens?.clientId ?? deps.clientId ?? deps.deviceClientId;
      if (tokens?.accessToken && revokeClientId) {
        const body = new URLSearchParams({
          token: tokens.accessToken,
          token_type_hint: 'access_token',
          client_id: revokeClientId,
        });

        await deps.fetchFn(MDBLIST_REVOKE_TOKEN_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: body.toString(),
        });
      }
    } catch {
      // Token revocation is best-effort; always clear local credentials below.
    } finally {
      await clearAuthStorage(deps.storage);
    }

    return {
      state: 'signed_out',
      ...(await buildAuthConfigFlags()),
    };
  }

  return {
    getStatus,
    getDeviceFlowState,
    restoreDeviceFlowState,
    signInWithPkce,
    startDeviceCodeFlow,
    cancelDeviceCodeFlow,
    refreshAccount,
    signOut,
    onSignOut,
    getValidAccessToken,
    authenticatedFetch,
  };
}
