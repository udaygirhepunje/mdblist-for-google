import {
  MDBLIST_TOKEN_URL,
  OAUTH_CALLBACK_PATH,
} from '../config';
import {
  buildAuthorizationUrl,
  createPkcePair,
  parseAuthorizationCallback,
} from '../pkce';
import {
  AuthError,
  safeParseJson,
  type AuthAdapter,
  type AuthAdapterContext,
  type OAuthErrorBody,
  type TokenResponse,
} from '../types';

function isUserCancelError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const msg = error.message.toLowerCase();
  return (
    msg.includes('did not approve') ||
    msg.includes('cancel') ||
    msg.includes('closed') ||
    msg.includes('user denied')
  );
}

export function isValidTokenResponse(value: unknown): value is TokenResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Partial<TokenResponse>;
  return typeof record.access_token === 'string' && record.access_token.length > 0;
}

export function createPkceAdapter(): AuthAdapter {
  return {
    kind: 'pkce',

    async signIn(context: AuthAdapterContext): Promise<TokenResponse> {
      const redirectUri = context.identity.getRedirectURL(OAUTH_CALLBACK_PATH);
      const pkce = await createPkcePair();
      const authUrl = buildAuthorizationUrl({
        clientId: context.clientId,
        redirectUri,
        codeChallenge: pkce.challenge,
        state: pkce.state,
      });

      let callbackUrl: string | undefined;
      try {
        callbackUrl = await context.identity.launchWebAuthFlow({
          url: authUrl,
          interactive: true,
        });
      } catch (error) {
        if (isUserCancelError(error)) {
          throw new AuthError('cancelled', 'Sign in was cancelled.');
        }
        throw new AuthError(
          'oauth_error',
          error instanceof Error
            ? error.message
            : 'Could not open MDBList sign-in window.',
        );
      }

      if (!callbackUrl) {
        throw new AuthError('cancelled', 'Sign in was cancelled.');
      }

      const { code } = parseAuthorizationCallback(callbackUrl, pkce.state);

      // Public PKCE apps must never send client_secret.
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: context.clientId,
        code,
        redirect_uri: redirectUri,
        code_verifier: pkce.verifier,
      });

      let response: Response;
      try {
        response = await context.fetchFn(MDBLIST_TOKEN_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: body.toString(),
          signal: context.signal,
        });
      } catch {
        throw new AuthError(
          'network',
          'Could not reach MDBList to complete sign in.',
        );
      }

      const data = await safeParseJson<TokenResponse & OAuthErrorBody>(response);

      if (!response.ok) {
        if (data?.error === 'access_denied') {
          throw new AuthError('access_denied', 'Access was denied on MDBList.', response.status);
        }
        if (data?.error === 'invalid_grant') {
          throw new AuthError(
            'invalid_grant',
            'Authorization code expired or was rejected.',
            response.status,
          );
        }
        throw new AuthError(
          'oauth_error',
          data?.error_description ||
            'MDBList rejected the token exchange request.',
          response.status,
        );
      }

      if (!isValidTokenResponse(data)) {
        throw new AuthError(
          'oauth_error',
          'MDBList returned an invalid token response.',
        );
      }

      return data;
    },
  };
}
