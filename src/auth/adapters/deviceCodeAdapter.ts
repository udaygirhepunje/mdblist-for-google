import type { DeviceCodeState } from '../../shared/types';
import {
  DEFAULT_DEVICE_INTERVAL_SECONDS,
  MDBLIST_DEVICE_AUTH_URL,
  MDBLIST_OAUTH_SCOPE,
  MDBLIST_TOKEN_URL,
  SLOW_DOWN_INCREMENT_SECONDS,
} from '../config';
import {
  AuthError,
  ensureHttpsUrl,
  safeParseJson,
  type AuthAdapter,
  type AuthAdapterContext,
  type DeviceAuthorizationResponse,
  type FetchFn,
  type OAuthErrorBody,
  type SleepFn,
  type TokenResponse,
} from '../types';
import { isValidTokenResponse } from './pkceAdapter';

const DEVICE_CODE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

export interface ActiveDeviceAuthorization {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete?: string;
  expiresAt: number;
  intervalSeconds: number;
}

export interface StartDeviceAuthParams {
  clientId: string;
  fetchFn: FetchFn;
  now: () => number;
  signal?: AbortSignal;
}

export interface PollDeviceTokenParams {
  clientId: string;
  fetchFn: FetchFn;
  now: () => number;
  sleep: SleepFn;
  authorization: ActiveDeviceAuthorization;
  signal?: AbortSignal;
  onDeviceStateChange?: (state: DeviceCodeState) => void;
}

export interface DeviceCodeAdapter extends AuthAdapter {
  startAuthorization(
    params: StartDeviceAuthParams,
  ): Promise<ActiveDeviceAuthorization>;
  pollForToken(params: PollDeviceTokenParams): Promise<TokenResponse>;
}

function isValidDeviceAuthResponse(
  value: unknown,
): value is DeviceAuthorizationResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Partial<DeviceAuthorizationResponse>;
  return (
    typeof record.device_code === 'string' &&
    record.device_code.length > 0 &&
    typeof record.user_code === 'string' &&
    record.user_code.length > 0 &&
    typeof record.verification_uri === 'string' &&
    record.verification_uri.length > 0 &&
    typeof record.expires_in === 'number' &&
    Number.isFinite(record.expires_in) &&
    record.expires_in > 0
  );
}

export function toAuthorizingState(
  auth: ActiveDeviceAuthorization,
  intervalSeconds: number,
  message?: string,
): DeviceCodeState {
  return {
    status: 'authorizing',
    userCode: auth.userCode,
    verificationUri: auth.verificationUri,
    ...(auth.verificationUriComplete
      ? { verificationUriComplete: auth.verificationUriComplete }
      : {}),
    expiresAt: auth.expiresAt,
    intervalSeconds,
    ...(message ? { message } : {}),
  };
}

export function createDeviceCodeAdapter(): DeviceCodeAdapter {
  async function startAuthorization(
    params: StartDeviceAuthParams,
  ): Promise<ActiveDeviceAuthorization> {
    const body = new URLSearchParams({
      client_id: params.clientId,
      scope: MDBLIST_OAUTH_SCOPE,
    });

    let response: Response;
    try {
      response = await params.fetchFn(MDBLIST_DEVICE_AUTH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        signal: params.signal,
      });
    } catch (error) {
      if (params.signal?.aborted) {
        throw new AuthError('cancelled', 'Sign in was cancelled.');
      }
      throw new AuthError(
        'network',
        'Could not reach MDBList to start device code sign in.',
      );
    }

    const data = await safeParseJson<
      DeviceAuthorizationResponse & OAuthErrorBody
    >(response);

    if (!response.ok) {
      const detail =
        data?.error_description ||
        (data?.error === 'unauthorized_client'
          ? 'This MDBList app is not enabled for device code sign-in. Use Sign in with MDBList instead.'
          : data?.error
            ? `Could not start device code sign-in (${data.error}).`
            : `Could not start device code sign-in (HTTP ${response.status}).`);
      throw new AuthError('oauth_error', detail, response.status);
    }

    if (!isValidDeviceAuthResponse(data)) {
      throw new AuthError(
        'oauth_error',
        'MDBList returned an invalid device authorization response.',
      );
    }

    const verificationUri = ensureHttpsUrl(data.verification_uri);
    if (!verificationUri) {
      throw new AuthError(
        'oauth_error',
        'MDBList returned an invalid verification URL.',
      );
    }

    const verificationUriComplete = data.verification_uri_complete
      ? ensureHttpsUrl(data.verification_uri_complete) ?? undefined
      : undefined;

    const intervalSeconds =
      typeof data.interval === 'number' &&
      Number.isFinite(data.interval) &&
      data.interval > 0
        ? data.interval
        : DEFAULT_DEVICE_INTERVAL_SECONDS;

    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri,
      ...(verificationUriComplete ? { verificationUriComplete } : {}),
      expiresAt: params.now() + data.expires_in * 1000,
      intervalSeconds,
    };
  }

  async function pollForToken(
    params: PollDeviceTokenParams,
  ): Promise<TokenResponse> {
    let intervalSeconds = params.authorization.intervalSeconds;

    params.onDeviceStateChange?.(
      toAuthorizingState(
        params.authorization,
        intervalSeconds,
        'Waiting for approval in your browser.',
      ),
    );

    while (true) {
      if (params.signal?.aborted) {
        throw new AuthError('cancelled', 'Sign in was cancelled.');
      }

      if (params.now() >= params.authorization.expiresAt) {
        throw new AuthError(
          'expired_token',
          'Device code expired. Start a new code to sign in.',
        );
      }

      await params.sleep(intervalSeconds * 1000, params.signal);

      if (params.signal?.aborted) {
        throw new AuthError('cancelled', 'Sign in was cancelled.');
      }

      if (params.now() >= params.authorization.expiresAt) {
        throw new AuthError(
          'expired_token',
          'Device code expired. Start a new code to sign in.',
        );
      }

      const body = new URLSearchParams({
        grant_type: DEVICE_CODE_GRANT_TYPE,
        client_id: params.clientId,
        device_code: params.authorization.deviceCode,
      });

      let response: Response;
      try {
        response = await params.fetchFn(MDBLIST_TOKEN_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: body.toString(),
          signal: params.signal,
        });
      } catch {
        if (params.signal?.aborted) {
          throw new AuthError('cancelled', 'Sign in was cancelled.');
        }
        throw new AuthError(
          'network',
          'Network error while checking device code approval.',
        );
      }

      const data = await safeParseJson<TokenResponse & OAuthErrorBody>(response);

      if (response.ok) {
        if (!isValidTokenResponse(data)) {
          throw new AuthError(
            'oauth_error',
            'MDBList returned an invalid token response.',
          );
        }
        return data;
      }

      const oauthError = data?.error;

      if (oauthError === 'authorization_pending') {
        params.onDeviceStateChange?.(
          toAuthorizingState(
            params.authorization,
            intervalSeconds,
            'Waiting for approval in your browser.',
          ),
        );
        continue;
      }

      if (oauthError === 'slow_down') {
        intervalSeconds += SLOW_DOWN_INCREMENT_SECONDS;
        params.onDeviceStateChange?.(
          toAuthorizingState(
            params.authorization,
            intervalSeconds,
            `Waiting for approval. Checking every ${intervalSeconds} seconds.`,
          ),
        );
        continue;
      }

      if (oauthError === 'access_denied') {
        throw new AuthError(
          'access_denied',
          'Access was denied on MDBList.',
          response.status,
        );
      }

      if (oauthError === 'expired_token') {
        throw new AuthError(
          'expired_token',
          'Device code expired. Start a new code to sign in.',
          response.status,
        );
      }

      if (oauthError === 'unauthorized_client') {
        throw new AuthError(
          'oauth_error',
          'This MDBList app is not enabled for device code sign-in. Use Sign in with MDBList instead.',
          response.status,
        );
      }

      const detail =
        data?.error_description ||
        (oauthError
          ? `Device code sign-in failed (${oauthError}).`
          : `Device code sign-in failed (HTTP ${response.status}).`);
      throw new AuthError('oauth_error', detail, response.status);
    }
  }

  return {
    kind: 'device_code',
    startAuthorization,
    pollForToken,

    async signIn(context: AuthAdapterContext): Promise<TokenResponse> {
      const authorization = await startAuthorization({
        clientId: context.clientId,
        fetchFn: context.fetchFn,
        now: context.now,
        signal: context.signal,
      });

      return pollForToken({
        clientId: context.clientId,
        fetchFn: context.fetchFn,
        now: context.now,
        sleep: context.sleep,
        authorization,
        signal: context.signal,
        onDeviceStateChange: context.onDeviceStateChange,
      });
    },
  };
}
