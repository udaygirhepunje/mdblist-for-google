import {
  MdblistApiError,
  type MdblistErrorPayload,
  type RateLimitScope,
} from './types';

const AUTH_EXPIRED_CODES = new Set([
  'signed_out',
  'invalid_grant',
  'expired_token',
]);

export function parseRetryAfterSeconds(
  headerValue: string | null,
  nowMs: number = Date.now(),
): number | undefined {
  if (!headerValue) {
    return undefined;
  }

  const trimmed = headerValue.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const parsed = Number.parseFloat(trimmed);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.ceil(parsed);
    }
    return undefined;
  }

  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - nowMs) / 1000));
  }

  return undefined;
}

export function classifyRateLimitScope(
  errorText: string,
): RateLimitScope | undefined {
  const normalized = errorText.toLowerCase();
  if (normalized.includes('daily')) {
    return 'daily';
  }
  if (
    normalized.includes('rate limit') ||
    normalized.includes('minute') ||
    normalized.includes('5 min') ||
    normalized.includes('short')
  ) {
    return 'short_window';
  }
  return undefined;
}

export function formatRetryWait(seconds: number): string {
  if (seconds <= 0) {
    return 'shortly';
  }
  if (seconds < 60) {
    return `in ${seconds} sec`;
  }
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) {
    return `in ${minutes} min`;
  }
  const hours = Math.ceil(minutes / 60);
  return `in ${hours} hr`;
}

export function formatRateLimitMessage(
  scope: RateLimitScope | undefined,
  retryAfterSeconds?: number,
): string {
  const wait =
    retryAfterSeconds !== undefined
      ? `Try again ${formatRetryWait(retryAfterSeconds)}.`
      : null;

  if (scope === 'daily') {
    return wait
      ? `Daily MDBList API limit reached. ${wait}`
      : 'Daily MDBList API limit reached. Try again after the daily reset.';
  }

  if (scope === 'short_window') {
    return wait
      ? `MDBList 5-minute rate limit reached. ${wait}`
      : 'MDBList 5-minute rate limit reached. Try again in a few minutes.';
  }

  return wait
    ? `MDBList rate limit reached. ${wait}`
    : 'MDBList rate limit reached. Try again later.';
}

async function readErrorBodyText(response: Response): Promise<string> {
  try {
    const rawText = await response.text();
    if (!rawText) {
      return '';
    }
    try {
      const parsed: unknown = JSON.parse(rawText);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>;
        for (const key of ['error', 'message', 'detail']) {
          const val = record[key];
          if (typeof val === 'string' && val.trim().length > 0) {
            return val.trim();
          }
        }
      }
    } catch {
      // Fall through to plain text.
    }
    return rawText.trim();
  } catch {
    return '';
  }
}

export async function parseMdblistHttpError(
  response: Response,
  fallbackMessage?: string,
  nowMs: number = Date.now(),
): Promise<MdblistApiError> {
  const bodyMessage = await readErrorBodyText(response);

  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(
      response.headers.get('Retry-After'),
      nowMs,
    );
    const rateLimitScope = classifyRateLimitScope(bodyMessage);
    return new MdblistApiError(
      'rate_limit',
      formatRateLimitMessage(rateLimitScope, retryAfterSeconds),
      {
        status: 429,
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        ...(rateLimitScope ? { rateLimitScope } : {}),
      },
    );
  }

  if (response.status === 401) {
    return new MdblistApiError(
      'unauthorized',
      'Your MDBList session expired. Sign in again.',
      { status: 401 },
    );
  }

  if (response.status === 404) {
    return new MdblistApiError(
      'not_found',
      bodyMessage || 'Title not found on MDBList.',
      { status: 404 },
    );
  }

  return new MdblistApiError(
    'http',
    bodyMessage || fallbackMessage || `MDBList request failed (HTTP ${response.status}).`,
    { status: response.status },
  );
}

export function isMdblistApiError(value: unknown): value is MdblistApiError {
  return value instanceof MdblistApiError;
}

export function toMdblistErrorPayload(error: unknown): MdblistErrorPayload {
  if (isMdblistApiError(error)) {
    return {
      kind: error.kind,
      message: error.message,
      ...(error.status !== undefined ? { status: error.status } : {}),
      ...(error.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: error.retryAfterSeconds }
        : {}),
      ...(error.rateLimitScope ? { rateLimitScope: error.rateLimitScope } : {}),
    };
  }

  // Handle AuthError shape without importing src/auth/index.ts (avoids webextension-polyfill in unit tests).
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string' &&
    AUTH_EXPIRED_CODES.has((error as { code: string }).code)
  ) {
    return {
      kind: 'unauthorized',
      message: 'Your MDBList session expired. Sign in again.',
    };
  }

  if (error instanceof TypeError) {
    return {
      kind: 'network',
      message: 'Could not reach MDBList. Check your connection and try again.',
    };
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return {
      kind: 'http',
      message: error.message.trim(),
    };
  }

  return {
    kind: 'network',
    message: 'Could not reach MDBList. Check your connection and try again.',
  };
}
