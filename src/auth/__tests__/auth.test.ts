import { describe, expect, it, vi } from 'vitest';
import { isExtensionMessage } from '../../shared/messages';
import { createDeviceCodeAdapter } from '../adapters/deviceCodeAdapter';
import { createPkceAdapter } from '../adapters/pkceAdapter';
import {
  getMdblistWatchlistUrl,
  MDBLIST_AUTHORIZE_URL,
  MDBLIST_DEVICE_AUTH_URL,
  MDBLIST_OAUTH_SCOPE,
  MDBLIST_REVOKE_TOKEN_URL,
  MDBLIST_TOKEN_URL,
  MDBLIST_USER_URL,
  STORAGE_KEYS,
  TOKEN_REFRESH_BUFFER_MS,
} from '../config';
import {
  buildAuthorizationUrl,
  createPkcePair,
  deriveCodeChallenge,
  parseAuthorizationCallback,
} from '../pkce';
import { parseRateLimitHeaders, parseUserResponse } from '../rateLimit';
import { createAuthService } from '../service';
import {
  getStoredDeviceSession,
  getStoredRateLimit,
  getStoredTokens,
  setStoredDeviceSession,
  setStoredTokens,
} from '../storage';
import type { IdentityLike, RuntimeLike, StorageAreaLike } from '../types';

function createMemoryStorage(
  initial: Record<string, unknown> = {},
): StorageAreaLike & { dump(): Record<string, unknown> } {
  const data = new Map<string, unknown>(Object.entries(initial));

  return {
    async get(keys) {
      if (keys === null || keys === undefined) {
        return Object.fromEntries(data.entries());
      }
      if (typeof keys === 'string') {
        return data.has(keys) ? { [keys]: data.get(keys) } : {};
      }
      if (Array.isArray(keys)) {
        const result: Record<string, unknown> = {};
        for (const key of keys) {
          if (data.has(key)) {
            result[key] = data.get(key);
          }
        }
        return result;
      }
      const result: Record<string, unknown> = {};
      for (const [key, fallback] of Object.entries(keys)) {
        result[key] = data.has(key) ? data.get(key) : fallback;
      }
      return result;
    },
    async set(items) {
      for (const [key, value] of Object.entries(items)) {
        data.set(key, value);
      }
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) {
        data.delete(key);
      }
    },
    dump() {
      return Object.fromEntries(data.entries());
    },
  };
}

function createFakeIdentity(
  callbackFactory: (authUrl: string) => string | undefined | Promise<string | undefined>,
  redirectUri = 'https://ext-id.chromiumapp.org/callback',
): IdentityLike {
  return {
    getRedirectURL: () => redirectUri,
    async launchWebAuthFlow({ url }) {
      return callbackFactory(url);
    },
  };
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

describe('MDBList OAuth PKCE contracts', () => {
  it('uses required trailing slashes and scope=write', async () => {
    expect(MDBLIST_AUTHORIZE_URL).toBe('https://mdblist.com/oauth/authorize/');
    expect(MDBLIST_TOKEN_URL).toBe('https://api.mdblist.com/oauth/token/');
    expect(MDBLIST_DEVICE_AUTH_URL).toBe(
      'https://api.mdblist.com/oauth/device-authorization/',
    );
    expect(MDBLIST_REVOKE_TOKEN_URL).toBe(
      'https://api.mdblist.com/oauth/revoke_token/',
    );
    expect(MDBLIST_OAUTH_SCOPE).toBe('write');

    const pair = await createPkcePair();
    expect(pair.method).toBe('S256');
    expect(pair.verifier).not.toMatch(/[+/=]/);
    expect(pair.challenge).not.toMatch(/[+/=]/);
    expect(pair.challenge).toBe(await deriveCodeChallenge(pair.verifier));
    expect(pair.state.length).toBeGreaterThanOrEqual(43);

    const authUrl = new URL(
      buildAuthorizationUrl({
        clientId: 'client-123',
        redirectUri: 'https://ext-id.chromiumapp.org/callback',
        codeChallenge: pair.challenge,
        state: pair.state,
      }),
    );

    expect(`${authUrl.origin}${authUrl.pathname}`).toBe(MDBLIST_AUTHORIZE_URL);
    expect(authUrl.searchParams.get('response_type')).toBe('code');
    expect(authUrl.searchParams.get('client_id')).toBe('client-123');
    expect(authUrl.searchParams.get('scope')).toBe('write');
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authUrl.searchParams.get('code_challenge')).toBe(pair.challenge);
    expect(authUrl.searchParams.get('state')).toBe(pair.state);
    expect(authUrl.searchParams.has('client_secret')).toBe(false);
  });

  it('rejects callback state mismatches', () => {
    expect(() =>
      parseAuthorizationCallback(
        'https://ext-id.chromiumapp.org/callback?code=abc&state=wrong-state',
        'expected-state',
      ),
    ).toThrow(/state did not match/i);

    const parsed = parseAuthorizationCallback(
      'https://ext-id.chromiumapp.org/callback?code=abc&state=expected-state',
      'expected-state',
    );
    expect(parsed).toEqual({ code: 'abc', state: 'expected-state' });
  });

  it('exchanges PKCE code without client_secret and stores tokens and /user quota', async () => {
    const storage = createMemoryStorage();
    let capturedAuthUrl = '';
    const identity = createFakeIdentity((url) => {
      capturedAuthUrl = url;
      const state = new URL(url).searchParams.get('state') ?? '';
      return `https://ext-id.chromiumapp.org/callback?code=auth-code-1&state=${encodeURIComponent(state)}`;
    });

    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === MDBLIST_TOKEN_URL) {
        const params = new URLSearchParams(String(init?.body ?? ''));
        expect(params.get('grant_type')).toBe('authorization_code');
        expect(params.get('client_id')).toBe('test-client');
        expect(params.get('code')).toBe('auth-code-1');
        expect(params.get('code_verifier')).toBeTruthy();
        expect(params.has('client_secret')).toBe(false);
        return jsonResponse({
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          expires_in: 2592000,
          scope: 'write',
          token_type: 'Bearer',
        });
      }
      if (url === MDBLIST_USER_URL) {
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer access-1');
        return jsonResponse({
          username: 'alex',
          plan: 'Supporter',
          rate_limit: 10000,
          rate_limit_remaining: 9998,
          rate_limit_reset: '2026-12-24T00:00:00.000Z',
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);
    const service = createAuthService({
      storage,
      identity,
      fetchFn,
      now: () => nowMs,
      clientId: 'test-client',
      deviceClientId: null,
      pkceAdapter: createPkceAdapter(),
    });

    const status = await service.signInWithPkce();

    expect(capturedAuthUrl).toContain(MDBLIST_AUTHORIZE_URL);
    expect(status).toEqual({
      state: 'signed_in',
      clientConfigured: true,
      deviceClientConfigured: false,
      pkceSupported: true,
      user: {
        username: 'alex',
        plan: 'Supporter',
        rateLimit: {
          limit: 10000,
          remaining: 9998,
          resetAt: '2026-12-24T00:00:00.000Z',
        },
      },
    });

    const stored = await getStoredTokens(storage);
    expect(stored?.accessToken).toBe('access-1');
    expect(stored?.refreshToken).toBe('refresh-1');
    expect(stored?.expiresAt).toBe(nowMs + 2592000 * 1000);
  });

  it('rejects sign-in cleanly when VITE_MDBLIST_CLIENT_ID is unconfigured', async () => {
    const service = createAuthService({
      storage: createMemoryStorage(),
      identity: createFakeIdentity(() => undefined),
      fetchFn: vi.fn(),
      clientId: null,
      deviceClientId: null,
    });

    expect(await service.getStatus()).toEqual({
      state: 'signed_out',
      clientConfigured: false,
      deviceClientConfigured: false,
      pkceSupported: true,
    });
    await expect(service.signInWithPkce()).rejects.toMatchObject({
      code: 'unconfigured',
    });
    await expect(service.startDeviceCodeFlow()).rejects.toMatchObject({
      code: 'unconfigured',
    });
  });

  it('uses VITE_MDBLIST_DEVICE_CLIENT_ID for device code flow, refresh, and revocation', async () => {
    const storage = createMemoryStorage();
    const seenClientIds: Array<{ url: string; grantType: string | null; clientId: string | null }> = [];
    let currentTime = Date.UTC(2026, 11, 23, 12, 0, 0);

    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const params = new URLSearchParams(String(init?.body ?? ''));
      if (url === MDBLIST_DEVICE_AUTH_URL) {
        seenClientIds.push({
          url,
          grantType: null,
          clientId: params.get('client_id'),
        });
        return jsonResponse({
          device_code: 'dev-code-2',
          user_code: 'EFGH-5678',
          verification_uri: 'https://mdblist.com/oauth/device/',
          expires_in: 600,
          interval: 5,
        });
      }

      if (url === MDBLIST_TOKEN_URL) {
        const grantType = params.get('grant_type');
        seenClientIds.push({
          url,
          grantType,
          clientId: params.get('client_id'),
        });
        if (grantType === 'urn:ietf:params:oauth:grant-type:device_code') {
          return jsonResponse({
            access_token: 'device-access-1',
            refresh_token: 'device-refresh-1',
            expires_in: 3600,
          });
        }
        if (grantType === 'refresh_token') {
          return jsonResponse({
            access_token: 'device-access-2',
            refresh_token: 'device-refresh-2',
            expires_in: 2592000,
          });
        }
      }

      if (url === MDBLIST_USER_URL) {
        return jsonResponse({ username: 'sam', is_supporter: false });
      }

      if (url === MDBLIST_REVOKE_TOKEN_URL) {
        seenClientIds.push({
          url,
          grantType: null,
          clientId: params.get('client_id'),
        });
        return jsonResponse({});
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const service = createAuthService({
      storage,
      identity: createFakeIdentity(() => undefined),
      fetchFn,
      now: () => currentTime,
      sleep: async () => {},
      clientId: 'pkce-client',
      deviceClientId: 'device-client-separate',
    });

    expect(await service.getStatus()).toEqual({
      state: 'signed_out',
      clientConfigured: true,
      deviceClientConfigured: true,
      pkceSupported: true,
    });

    await service.startDeviceCodeFlow();
    await vi.waitFor(async () => {
      expect((await getStoredTokens(storage))?.accessToken).toBe('device-access-1');
    });

    expect((await getStoredTokens(storage))?.clientId).toBe('device-client-separate');

    // Advance clock into the 5-minute proactive refresh window.
    currentTime += 3600 * 1000;
    const refreshedToken = await service.getValidAccessToken();
    expect(refreshedToken).toBe('device-access-2');

    await service.signOut();

    expect(seenClientIds).toEqual([
      { url: MDBLIST_DEVICE_AUTH_URL, grantType: null, clientId: 'device-client-separate' },
      {
        url: MDBLIST_TOKEN_URL,
        grantType: 'urn:ietf:params:oauth:grant-type:device_code',
        clientId: 'device-client-separate',
      },
      {
        url: MDBLIST_TOKEN_URL,
        grantType: 'refresh_token',
        clientId: 'device-client-separate',
      },
      { url: MDBLIST_REVOKE_TOKEN_URL, grantType: null, clientId: 'device-client-separate' },
    ]);
  });
});

describe('MDBList Device Code adapter contracts', () => {
  it('handles authorization_pending, slow_down (+5s), and success without client_secret', async () => {
    const sleepCalls: number[] = [];
    const seenIntervals: number[] = [];
    let pollAttempt = 0;

    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === MDBLIST_DEVICE_AUTH_URL) {
        const params = new URLSearchParams(String(init?.body ?? ''));
        expect(params.get('client_id')).toBe('device-client');
        expect(params.get('scope')).toBe('write');
        expect(params.has('client_secret')).toBe(false);
        return jsonResponse({
          device_code: 'dev-code-1',
          user_code: 'ABCD-1234',
          verification_uri: 'https://mdblist.com/oauth/device/',
          verification_uri_complete: 'https://mdblist.com/oauth/device/?code=ABCD-1234',
          expires_in: 600,
          interval: 5,
        });
      }

      if (url === MDBLIST_TOKEN_URL) {
        const params = new URLSearchParams(String(init?.body ?? ''));
        expect(params.get('grant_type')).toBe(
          'urn:ietf:params:oauth:grant-type:device_code',
        );
        expect(params.get('client_id')).toBe('device-client');
        expect(params.get('device_code')).toBe('dev-code-1');
        expect(params.has('client_secret')).toBe(false);

        pollAttempt += 1;
        if (pollAttempt === 1) {
          return jsonResponse({ error: 'authorization_pending' }, 400);
        }
        if (pollAttempt === 2) {
          return jsonResponse({ error: 'slow_down' }, 400);
        }
        return jsonResponse({
          access_token: 'device-access',
          refresh_token: 'device-refresh',
          expires_in: 2592000,
        });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const adapter = createDeviceCodeAdapter();
    const token = await adapter.signIn({
      clientId: 'device-client',
      fetchFn,
      identity: createFakeIdentity(() => undefined),
      now: () => 1_000,
      sleep: async (ms) => {
        sleepCalls.push(ms);
      },
      onDeviceStateChange: (state) => {
        if (state.status === 'authorizing') {
          seenIntervals.push(state.intervalSeconds);
        }
      },
    });

    expect(token.access_token).toBe('device-access');
    expect(sleepCalls).toEqual([5000, 5000, 10000]);
    expect(seenIntervals).toContain(10);
  });

  it('throws typed errors for access_denied, expired_token, and cancellation', async () => {
    const adapter = createDeviceCodeAdapter();
    const baseAuth = {
      deviceCode: 'dev-code',
      userCode: 'WXYZ-9999',
      verificationUri: 'https://mdblist.com/oauth/device/',
      expiresAt: 100_000,
      intervalSeconds: 5,
    };

    await expect(
      adapter.pollForToken({
        clientId: 'c',
        fetchFn: vi.fn(async () => jsonResponse({ error: 'access_denied' }, 400)),
        now: () => 1_000,
        sleep: async () => {},
        authorization: baseAuth,
      }),
    ).rejects.toMatchObject({ code: 'access_denied' });

    await expect(
      adapter.pollForToken({
        clientId: 'c',
        fetchFn: vi.fn(async () => jsonResponse({ error: 'expired_token' }, 400)),
        now: () => 1_000,
        sleep: async () => {},
        authorization: baseAuth,
      }),
    ).rejects.toMatchObject({ code: 'expired_token' });

    await expect(
      adapter.pollForToken({
        clientId: 'c',
        fetchFn: vi.fn(async () =>
          jsonResponse({ error: 'unauthorized_client' }, 400),
        ),
        now: () => 1_000,
        sleep: async () => {},
        authorization: baseAuth,
      }),
    ).rejects.toMatchObject({
      code: 'oauth_error',
      message: expect.stringContaining('not enabled for device code sign-in'),
    });

    await expect(
      adapter.pollForToken({
        clientId: 'c',
        fetchFn: vi.fn(async () =>
          jsonResponse({ error: 'invalid_request' }, 400),
        ),
        now: () => 1_000,
        sleep: async () => {},
        authorization: baseAuth,
      }),
    ).rejects.toMatchObject({
      code: 'oauth_error',
      message: 'Device code sign-in failed (invalid_request).',
    });

    const controller = new AbortController();
    controller.abort();
    await expect(
      adapter.pollForToken({
        clientId: 'c',
        fetchFn: vi.fn(),
        now: () => 1_000,
        sleep: async () => {},
        authorization: baseAuth,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: 'cancelled' });
  });
});

describe('single-flight token refresh, 401 retry, rate limits, and sign-out', () => {
  it('deduplicates concurrent refreshes when token is expiring within 5 minutes', async () => {
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);
    const storage = createMemoryStorage();
    await setStoredTokens(storage, {
      accessToken: 'expiring-token',
      refreshToken: 'refresh-old',
      expiresAt: nowMs + TOKEN_REFRESH_BUFFER_MS - 1_000,
    });

    let refreshCount = 0;
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === MDBLIST_TOKEN_URL) {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        const params = new URLSearchParams(String(init?.body ?? ''));
        expect(params.get('grant_type')).toBe('refresh_token');
        expect(params.get('refresh_token')).toBe('refresh-old');
        expect(params.has('client_secret')).toBe(false);
        return jsonResponse({
          access_token: 'fresh-token',
          refresh_token: 'refresh-new',
          expires_in: 2592000,
        });
      }

      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fresh-token');
      return jsonResponse(
        { ok: true },
        200,
        {
          'X-RateLimit-Limit': '1000',
          'X-RateLimit-Remaining': '995',
          'X-RateLimit-Reset': String(Math.floor(nowMs / 1000) + 3600),
        },
      );
    });

    const service = createAuthService({
      storage,
      identity: createFakeIdentity(() => undefined),
      fetchFn,
      now: () => nowMs,
      clientId: 'test-client',
      deviceClientId: null,
    });

    const [r1, r2, r3] = await Promise.all([
      service.authenticatedFetch('https://api.mdblist.com/sync/last_activities'),
      service.authenticatedFetch('https://api.mdblist.com/search/any?query=dune'),
      service.authenticatedFetch('https://api.mdblist.com/watchlist/items'),
    ]);

    expect(refreshCount).toBe(1);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(200);

    const rateLimit = await getStoredRateLimit(storage);
    expect(rateLimit?.limit).toBe(1000);
    expect(rateLimit?.remaining).toBe(995);
    expect(rateLimit?.resetAt).toBeTruthy();
  });

  it('retries once on 401 after a successful refresh', async () => {
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);
    const storage = createMemoryStorage();
    await setStoredTokens(storage, {
      accessToken: 'stale-token',
      refreshToken: 'refresh-1',
      expiresAt: nowMs + 60 * 60 * 1000,
    });

    let apiCalls = 0;
    let refreshCalls = 0;

    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === MDBLIST_TOKEN_URL) {
        refreshCalls += 1;
        return jsonResponse({
          access_token: 'new-token',
          refresh_token: 'refresh-2',
          expires_in: 2592000,
        });
      }

      apiCalls += 1;
      const auth = new Headers(init?.headers).get('Authorization');
      if (auth === 'Bearer stale-token') {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
      return jsonResponse({ watchlisted_at: '2026-12-23T00:00:00Z' }, 200);
    });

    const service = createAuthService({
      storage,
      identity: createFakeIdentity(() => undefined),
      fetchFn,
      now: () => nowMs,
      clientId: 'test-client',
      deviceClientId: null,
    });

    const response = await service.authenticatedFetch(
      'https://api.mdblist.com/sync/last_activities',
    );

    expect(response.status).toBe(200);
    expect(refreshCalls).toBe(1);
    expect(apiCalls).toBe(2);
    expect((await getStoredTokens(storage))?.accessToken).toBe('new-token');
  });

  it('clears tokens and transitions to signed_out when refresh fails on 401', async () => {
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);
    const storage = createMemoryStorage({
      mdblist_watchlist_ids: { movies: [1] },
      mdblist_cache_imdb_tt1: { title: 'Dune' },
    });
    await setStoredTokens(storage, {
      accessToken: 'stale-token',
      refreshToken: 'revoked-refresh',
      expiresAt: nowMs + 60 * 60 * 1000,
    });

    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      if (String(input) === MDBLIST_TOKEN_URL) {
        return jsonResponse({ error: 'invalid_grant' }, 400);
      }
      return jsonResponse({ error: 'Unauthorized' }, 401);
    });

    const service = createAuthService({
      storage,
      identity: createFakeIdentity(() => undefined),
      fetchFn,
      now: () => nowMs,
      clientId: 'test-client',
      deviceClientId: null,
    });

    const response = await service.authenticatedFetch(
      'https://api.mdblist.com/sync/last_activities',
    );

    expect(response.status).toBe(401);
    expect(await getStoredTokens(storage)).toBeNull();
    expect(await service.getStatus()).toEqual({
      state: 'signed_out',
      clientConfigured: true,
      deviceClientConfigured: false,
      pkceSupported: true,
    });
    expect(storage.dump()).toEqual({});
  });

  it('revokes token best-effort and clears tokens, user, and cached keys on sign-out', async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEYS.tokens]: {
        accessToken: 'token-to-revoke',
        refreshToken: 'refresh-to-clear',
        expiresAt: Date.now() + 60_000,
      },
      [STORAGE_KEYS.user]: { username: 'sam' },
      [STORAGE_KEYS.rateLimit]: { limit: 1000, remaining: 900 },
      mdblist_watchlist_snapshot: { movies: [123] },
      mdblist_cache_search_dune: { items: [] },
      unrelated_setting: true,
    });

    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe(MDBLIST_REVOKE_TOKEN_URL);
      const params = new URLSearchParams(String(init?.body ?? ''));
      expect(params.get('token')).toBe('token-to-revoke');
      expect(params.get('client_id')).toBe('test-client');
      // Simulate server error to verify best-effort cleanup still succeeds.
      return jsonResponse({ error: 'server_error' }, 500);
    });

    const service = createAuthService({
      storage,
      identity: createFakeIdentity(() => undefined),
      fetchFn,
      clientId: 'test-client',
      deviceClientId: null,
    });

    const status = await service.signOut();

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(status).toEqual({
      state: 'signed_out',
      clientConfigured: true,
      deviceClientConfigured: false,
      pkceSupported: true,
    });
    expect(storage.dump()).toEqual({ unrelated_setting: true });
  });

  it('parses /user JSON-body quota and X-RateLimit-* HTTP headers', () => {
    const user = parseUserResponse({
      username: 'pat',
      is_supporter: false,
      rate_limit: 1000,
      rate_limit_remaining: 842,
      rate_limit_reset: 1798070400,
    });

    expect(user).toEqual({
      username: 'pat',
      plan: 'Free',
      rateLimit: {
        limit: 1000,
        remaining: 842,
        resetAt: new Date(1798070400 * 1000).toISOString(),
      },
    });

    const headers = new Headers({
      'X-RateLimit-Limit': '1000',
      'X-RateLimit-Remaining': '841',
      'X-RateLimit-Reset': '2026-12-24T00:00:00Z',
    });

    expect(parseRateLimitHeaders(headers)).toEqual({
      limit: 1000,
      remaining: 841,
      resetAt: '2026-12-24T00:00:00.000Z',
    });

    expect(parseRateLimitHeaders(new Headers())).toBeNull();

    const withProfile = parseUserResponse({
      username: 'uday_girhepunje',
      name: 'Uday Girhepunje',
      avatar_url: 'https://mdblist.com/media/avatar.png',
      plan: 'supporter',
    });
    expect(withProfile).toEqual({
      username: 'uday_girhepunje',
      displayName: 'Uday Girhepunje',
      avatarUrl: 'https://mdblist.com/media/avatar.png',
      plan: 'supporter',
    });

    const unsafeAvatar = parseUserResponse({
      username: 'alex',
      avatar_url: 'javascript:alert(1)',
    });
    expect(unsafeAvatar.avatarUrl).toBeUndefined();

    const apiRequestsUser = parseUserResponse(
      {
        username: 'pat',
        api_requests: 1000,
        api_requests_count: 22,
      },
      {
        limit: 1000,
        remaining: 990,
        resetAt: '2026-12-24T00:00:00.000Z',
      },
    );
    expect(apiRequestsUser.rateLimit).toEqual({
      limit: 1000,
      remaining: 978,
      resetAt: '2026-12-24T00:00:00.000Z',
    });

    const overQuotaUser = parseUserResponse({
      username: 'pat',
      api_requests: 1000,
      api_requests_count: 1200,
    });
    expect(overQuotaUser.rateLimit).toEqual({
      limit: 1000,
      remaining: 0,
    });
  });

  it('bypasses HTTP cache and prefers X-RateLimit headers when refreshing /user', async () => {
    const storage = createMemoryStorage();
    await storage.set({
      mdblist_auth_tokens: {
        accessToken: 'access-1',
        expiresAt: Date.UTC(2027, 0, 1),
        scope: 'write',
        tokenType: 'Bearer',
        clientId: 'test-client',
      },
      mdblist_rate_limit: {
        limit: 1000,
        remaining: 999,
        resetAt: '2026-12-24T00:00:00.000Z',
      },
    });

    let capturedCache: RequestCache | undefined;
    const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input) === MDBLIST_USER_URL) {
        capturedCache = init?.cache;
        return new Response(
          JSON.stringify({
            username: 'alex',
            api_requests: 1000,
            api_requests_count: 50,
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-RateLimit-Limit': '1000',
              'X-RateLimit-Remaining': '940',
            },
          },
        );
      }
      throw new Error(`Unexpected URL: ${String(input)}`);
    });

    const service = createAuthService({
      storage,
      fetchFn,
      now: () => Date.UTC(2026, 11, 23, 12, 0, 0),
      clientId: 'test-client',
      deviceClientId: null,
    });

    const status = await service.refreshAccount();
    expect(capturedCache).toBe('no-store');
    expect(status.state).toBe('signed_in');
    if (status.state === 'signed_in') {
      expect(status.user?.rateLimit).toEqual({
        limit: 1000,
        remaining: 940,
        resetAt: '2026-12-24T00:00:00.000Z',
      });
    }
  });

  it('validates all auth runtime message types', () => {
    for (const type of [
      'PING',
      'AUTH_GET_STATUS',
      'AUTH_SIGN_IN_PKCE',
      'AUTH_DEVICE_START',
      'AUTH_DEVICE_STATUS',
      'AUTH_DEVICE_CANCEL',
      'AUTH_SIGN_OUT',
      'AUTH_REFRESH_ACCOUNT',
    ]) {
      expect(isExtensionMessage({ type })).toBe(true);
    }
    expect(isExtensionMessage({ type: 'AUTH_INVALID' })).toBe(false);
  });

  it('builds user-scoped MDBList watchlist URLs', () => {
    expect(getMdblistWatchlistUrl('udaygirhepunje41')).toBe(
      'https://mdblist.com/@udaygirhepunje41/watchlist',
    );
    expect(getMdblistWatchlistUrl('@alex')).toBe(
      'https://mdblist.com/@alex/watchlist',
    );
    expect(getMdblistWatchlistUrl('  ')).toBe('https://mdblist.com/');
    expect(getMdblistWatchlistUrl(undefined)).toBe('https://mdblist.com/');
  });
});

describe('platform PKCE capability detection', () => {
  it('reports pkceSupported=false when identity is missing or incomplete', async () => {
    const nullIdentityService = createAuthService({
      storage: createMemoryStorage(),
      identity: null,
      fetchFn: vi.fn(),
      clientId: 'pkce-client',
      deviceClientId: 'device-client',
    });

    expect(await nullIdentityService.getStatus()).toEqual({
      state: 'signed_out',
      clientConfigured: true,
      deviceClientConfigured: true,
      pkceSupported: false,
    });
    await expect(nullIdentityService.signInWithPkce()).rejects.toMatchObject({
      code: 'oauth_error',
      message:
        'Browser redirect sign-in is not supported on this platform. Use device code sign-in instead.',
    });

    const partialIdentityService = createAuthService({
      storage: createMemoryStorage(),
      identity: { getRedirectURL: () => 'https://example.invalid/callback' },
      fetchFn: vi.fn(),
      clientId: null,
      deviceClientId: 'device-client',
    });

    expect(await partialIdentityService.getStatus()).toEqual({
      state: 'signed_out',
      clientConfigured: false,
      deviceClientConfigured: true,
      pkceSupported: false,
    });
    await expect(partialIdentityService.signInWithPkce()).rejects.toMatchObject({
      code: 'oauth_error',
      message:
        'Browser redirect sign-in is not supported on this platform. Use device code sign-in instead.',
    });
  });

  it('reports pkceSupported=false on Android, memoizes platform info, and guards signInWithPkce', async () => {
    const getPlatformInfo = vi.fn(async () => ({ os: 'android' }));
    const launchWebAuthFlow = vi.fn(async () => undefined);
    const runtime: RuntimeLike = { getPlatformInfo };

    const service = createAuthService({
      storage: createMemoryStorage(),
      identity: {
        getRedirectURL: () => 'https://ext-id.chromiumapp.org/callback',
        launchWebAuthFlow,
      },
      runtime,
      fetchFn: vi.fn(),
      clientId: null,
      deviceClientId: 'device-client',
    });

    expect(await service.getStatus()).toEqual({
      state: 'signed_out',
      clientConfigured: false,
      deviceClientConfigured: true,
      pkceSupported: false,
    });
    await expect(service.signInWithPkce()).rejects.toMatchObject({
      code: 'oauth_error',
      message:
        'Browser redirect sign-in is not supported on this platform. Use device code sign-in instead.',
    });
    expect(launchWebAuthFlow).not.toHaveBeenCalled();
    expect(getPlatformInfo).toHaveBeenCalledTimes(1);
  });

  it('falls back to identity feature check when runtime.getPlatformInfo throws or is absent', async () => {
    const throwingRuntime: RuntimeLike = {
      getPlatformInfo: vi.fn(async () => {
        throw new Error('unsupported');
      }),
    };

    const service = createAuthService({
      storage: createMemoryStorage(),
      identity: createFakeIdentity(() => undefined),
      runtime: throwingRuntime,
      fetchFn: vi.fn(),
      clientId: 'pkce-client',
      deviceClientId: null,
    });

    expect(await service.getStatus()).toEqual({
      state: 'signed_out',
      clientConfigured: true,
      deviceClientConfigured: false,
      pkceSupported: true,
    });
  });
});

describe('suspend-safe device code session persistence', () => {
  it('persists session on start, restores across fresh service instances with single-flight polling, and clears on approval', async () => {
    const storage = createMemoryStorage();
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);

    let releaseFirstPoll: (() => void) | null = null;
    const firstService = createAuthService({
      storage,
      identity: null,
      fetchFn: vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url === MDBLIST_DEVICE_AUTH_URL) {
          return jsonResponse({
            device_code: 'dev-persist-1',
            user_code: 'SUSP-1234',
            verification_uri: 'https://mdblist.com/oauth/device/',
            verification_uri_complete:
              'https://mdblist.com/oauth/device/?code=SUSP-1234',
            expires_in: 600,
            interval: 5,
          });
        }
        throw new Error(`Unexpected URL on first service: ${url}`);
      }),
      now: () => nowMs,
      sleep: () =>
        new Promise<void>((resolve) => {
          releaseFirstPoll = resolve;
        }),
      clientId: null,
      deviceClientId: 'device-client-android',
    });

    const initialState = await firstService.startDeviceCodeFlow();
    expect(initialState).toMatchObject({
      status: 'authorizing',
      userCode: 'SUSP-1234',
      intervalSeconds: 5,
    });

    const persisted = await getStoredDeviceSession(storage);
    expect(persisted).toEqual({
      clientId: 'device-client-android',
      deviceCode: 'dev-persist-1',
      userCode: 'SUSP-1234',
      verificationUri: 'https://mdblist.com/oauth/device/',
      verificationUriComplete: 'https://mdblist.com/oauth/device/?code=SUSP-1234',
      expiresAt: nowMs + 600 * 1000,
      intervalSeconds: 5,
    });

    // Simulate background page eviction: create a fresh service against the same storage.
    let tokenPollCount = 0;
    const resumedService = createAuthService({
      storage,
      identity: null,
      fetchFn: vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url === MDBLIST_TOKEN_URL) {
          tokenPollCount += 1;
          const params = new URLSearchParams(String(init?.body ?? ''));
          expect(params.get('client_id')).toBe('device-client-android');
          expect(params.get('device_code')).toBe('dev-persist-1');
          if (tokenPollCount === 1) {
            return jsonResponse({ error: 'slow_down' }, 400);
          }
          return jsonResponse({
            access_token: 'resumed-access-token',
            refresh_token: 'resumed-refresh-token',
            expires_in: 3600,
          });
        }
        if (url === MDBLIST_USER_URL) {
          return jsonResponse({ username: 'mobile_user', is_supporter: true });
        }
        throw new Error(`Unexpected URL on resumed service: ${url}`);
      }),
      now: () => nowMs + 10_000,
      sleep: async () => {},
      clientId: null,
      deviceClientId: 'device-client-android',
    });

    // Concurrent calls must only start one polling loop.
    const [restoredA, restoredB] = await Promise.all([
      resumedService.restoreDeviceFlowState(),
      resumedService.restoreDeviceFlowState(),
    ]);

    expect(restoredA).toMatchObject({ status: 'authorizing', userCode: 'SUSP-1234' });
    expect(restoredB).toMatchObject({ status: 'authorizing', userCode: 'SUSP-1234' });

    await vi.waitFor(async () => {
      expect((await getStoredTokens(storage))?.accessToken).toBe(
        'resumed-access-token',
      );
    });

    expect(tokenPollCount).toBe(2);
    expect((await getStoredTokens(storage))?.clientId).toBe('device-client-android');
    expect(await getStoredDeviceSession(storage)).toBeNull();
    expect(resumedService.getDeviceFlowState()).toEqual({ status: 'idle' });
    expect(releaseFirstPoll).not.toBeNull();
    firstService.cancelDeviceCodeFlow();
  });

  it('persists updated intervalSeconds on slow_down', async () => {
    const storage = createMemoryStorage();
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);
    let pollCount = 0;
    let releaseSecondSleep: (() => void) | null = null;

    const service = createAuthService({
      storage,
      identity: null,
      fetchFn: vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url === MDBLIST_DEVICE_AUTH_URL) {
          return jsonResponse({
            device_code: 'dev-slow',
            user_code: 'SLOW-5678',
            verification_uri: 'https://mdblist.com/oauth/device/',
            expires_in: 600,
            interval: 5,
          });
        }
        if (url === MDBLIST_TOKEN_URL) {
          pollCount += 1;
          return jsonResponse({ error: 'slow_down' }, 400);
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
      now: () => nowMs,
      sleep: async () => {
        if (pollCount >= 1) {
          await new Promise<void>((resolve) => {
            releaseSecondSleep = resolve;
          });
        }
      },
      clientId: null,
      deviceClientId: 'device-client',
    });

    await service.startDeviceCodeFlow();
    await vi.waitFor(async () => {
      expect((await getStoredDeviceSession(storage))?.intervalSeconds).toBe(10);
    });
    expect(releaseSecondSleep).not.toBeNull();
    service.cancelDeviceCodeFlow();
  });

  it('clears a stale device session and returns idle when valid tokens already exist', async () => {
    const storage = createMemoryStorage();
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);
    await setStoredTokens(storage, {
      accessToken: 'existing-access',
      refreshToken: 'existing-refresh',
      expiresAt: nowMs + 3600 * 1000,
      clientId: 'device-client',
    });
    await setStoredDeviceSession(storage, {
      clientId: 'device-client',
      deviceCode: 'stale-code',
      userCode: 'STAL-0001',
      verificationUri: 'https://mdblist.com/oauth/device/',
      expiresAt: nowMs + 600 * 1000,
      intervalSeconds: 5,
    });

    const fetchFn = vi.fn();
    const service = createAuthService({
      storage,
      identity: null,
      fetchFn,
      now: () => nowMs,
      clientId: null,
      deviceClientId: 'device-client',
    });

    const state = await service.restoreDeviceFlowState();
    expect(state).toEqual({ status: 'idle' });
    expect(await getStoredDeviceSession(storage)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('clears storage and returns expired_token when restoring an expired session', async () => {
    const storage = createMemoryStorage();
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);
    await setStoredDeviceSession(storage, {
      clientId: 'device-client',
      deviceCode: 'expired-code',
      userCode: 'EXPR-0001',
      verificationUri: 'https://mdblist.com/oauth/device/',
      expiresAt: nowMs - 1_000,
      intervalSeconds: 5,
    });

    const fetchFn = vi.fn();
    const service = createAuthService({
      storage,
      identity: null,
      fetchFn,
      now: () => nowMs,
      clientId: null,
      deviceClientId: 'device-client',
    });

    const state = await service.restoreDeviceFlowState();
    expect(state).toEqual({
      status: 'error',
      code: 'expired_token',
      message: 'Device code expired. Start a new code to sign in.',
    });
    expect(await getStoredDeviceSession(storage)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('clears persisted device session on cancel, denial/error, and sign-out', async () => {
    const storage = createMemoryStorage();
    const nowMs = Date.UTC(2026, 11, 23, 12, 0, 0);

    // 1. Cancellation clears persisted session.
    const cancelService = createAuthService({
      storage,
      identity: null,
      fetchFn: vi.fn(async () =>
        jsonResponse({
          device_code: 'cancel-code',
          user_code: 'CNCL-1111',
          verification_uri: 'https://mdblist.com/oauth/device/',
          expires_in: 600,
          interval: 5,
        }),
      ),
      now: () => nowMs,
      sleep: (_ms, signal) =>
        new Promise<void>((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          });
        }),
      clientId: null,
      deviceClientId: 'device-client',
    });

    await cancelService.startDeviceCodeFlow();
    expect(await getStoredDeviceSession(storage)).not.toBeNull();
    cancelService.cancelDeviceCodeFlow();
    await vi.waitFor(async () => {
      expect(await getStoredDeviceSession(storage)).toBeNull();
    });

    // 2. Denial clears persisted session.
    const denyService = createAuthService({
      storage,
      identity: null,
      fetchFn: vi.fn(async (input: string | URL | Request) => {
        if (String(input) === MDBLIST_DEVICE_AUTH_URL) {
          return jsonResponse({
            device_code: 'deny-code',
            user_code: 'DENY-2222',
            verification_uri: 'https://mdblist.com/oauth/device/',
            expires_in: 600,
            interval: 5,
          });
        }
        return jsonResponse({ error: 'access_denied' }, 400);
      }),
      now: () => nowMs,
      sleep: async () => {},
      clientId: null,
      deviceClientId: 'device-client',
    });

    await denyService.startDeviceCodeFlow();
    await vi.waitFor(() => {
      expect(denyService.getDeviceFlowState()).toMatchObject({
        status: 'error',
        code: 'access_denied',
      });
    });
    expect(await getStoredDeviceSession(storage)).toBeNull();

    // 3. Sign-out clears persisted session.
    await setStoredDeviceSession(storage, {
      clientId: 'device-client',
      deviceCode: 'signout-code',
      userCode: 'OUTT-3333',
      verificationUri: 'https://mdblist.com/oauth/device/',
      expiresAt: nowMs + 600_000,
      intervalSeconds: 5,
    });
    await denyService.signOut();
    expect(await getStoredDeviceSession(storage)).toBeNull();
  });

  it('rejects malformed or non-HTTPS stored device sessions', async () => {
    const storage = createMemoryStorage({
      [STORAGE_KEYS.deviceSession]: {
        clientId: 'device-client',
        deviceCode: 'bad-code',
        userCode: 'BADU-0000',
        verificationUri: 'http://insecure.example/oauth/device/',
        expiresAt: Date.now() + 60_000,
        intervalSeconds: 5,
      },
    });
    expect(await getStoredDeviceSession(storage)).toBeNull();
  });
});
