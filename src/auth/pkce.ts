import { MDBLIST_AUTHORIZE_URL, MDBLIST_OAUTH_SCOPE } from './config';
import { AuthError } from './types';

export interface PkcePair {
  verifier: string;
  challenge: string;
  method: 'S256';
  state: string;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function generateCodeVerifier(byteLength = 32): string {
  return generateRandomBase64Url(byteLength);
}

export function generateState(byteLength = 32): string {
  return generateRandomBase64Url(byteLength);
}

export async function deriveCodeChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

export async function createPkcePair(): Promise<PkcePair> {
  const verifier = generateCodeVerifier(32);
  const challenge = await deriveCodeChallenge(verifier);
  const state = generateState(32);

  return {
    verifier,
    challenge,
    method: 'S256',
    state,
  };
}

export interface BuildAuthorizeUrlParams {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
  scope?: string;
}

export function buildAuthorizationUrl(params: BuildAuthorizeUrlParams): string {
  const url = new URL(MDBLIST_AUTHORIZE_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('scope', params.scope ?? MDBLIST_OAUTH_SCOPE);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', params.state);
  return url.toString();
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function parseAuthorizationCallback(
  callbackUrl: string,
  expectedState: string,
): { code: string; state: string } {
  let parsed: URL;
  try {
    parsed = new URL(callbackUrl);
  } catch {
    throw new AuthError('oauth_error', 'Invalid authorization callback URL.');
  }

  const error = parsed.searchParams.get('error');
  if (error) {
    if (error === 'access_denied') {
      throw new AuthError('access_denied', 'Access was denied on MDBList.');
    }
    const description = parsed.searchParams.get('error_description');
    throw new AuthError(
      'oauth_error',
      description || `Authorization failed (${error}).`,
    );
  }

  const state = parsed.searchParams.get('state');
  if (!state || !constantTimeEquals(state, expectedState)) {
    throw new AuthError(
      'state_mismatch',
      'Authorization state did not match. Please try signing in again.',
    );
  }

  const code = parsed.searchParams.get('code');
  if (!code) {
    throw new AuthError('oauth_error', 'Authorization code was missing.');
  }

  return { code, state };
}
