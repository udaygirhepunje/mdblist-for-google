import type { RateLimitSnapshot, UserSummary } from '../shared/types';

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function normalizeResetTimestamp(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Distinguish Unix seconds from milliseconds.
    const ms = raw > 1e12 ? raw : raw * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return normalizeResetTimestamp(Number(trimmed));
    }
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? trimmed : new Date(parsed).toISOString();
  }

  return undefined;
}

export function parseRateLimitHeaders(
  headers: Headers,
): RateLimitSnapshot | null {
  const limit = toFiniteNumber(headers.get('X-RateLimit-Limit'));
  const remaining = toFiniteNumber(headers.get('X-RateLimit-Remaining'));

  if (limit === null || remaining === null) {
    return null;
  }

  const resetAt = normalizeResetTimestamp(headers.get('X-RateLimit-Reset'));

  return {
    limit,
    remaining,
    ...(resetAt ? { resetAt } : {}),
  };
}

export function parseUserRateLimit(payload: unknown): RateLimitSnapshot | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  const resetAt = normalizeResetTimestamp(record.rate_limit_reset);
  const directLimit = toFiniteNumber(record.rate_limit);
  const directRemaining = toFiniteNumber(record.rate_limit_remaining);

  if (directLimit !== null && directRemaining !== null) {
    return {
      limit: directLimit,
      remaining: directRemaining,
      ...(resetAt ? { resetAt } : {}),
    };
  }

  // MDBList /user can also report quota via api_requests (limit) and api_requests_count (used).
  const apiLimit = toFiniteNumber(record.api_requests);
  const apiUsed = toFiniteNumber(record.api_requests_count);

  if (apiLimit !== null && apiUsed !== null) {
    return {
      limit: apiLimit,
      remaining: Math.max(0, apiLimit - apiUsed),
      ...(resetAt ? { resetAt } : {}),
    };
  }

  return null;
}

function toSafeAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function parseUserResponse(
  payload: unknown,
  fallbackRateLimit?: RateLimitSnapshot | null,
): UserSummary {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Invalid user response from MDBList.');
  }

  const record = payload as Record<string, unknown>;
  const rawUsername =
    typeof record.username === 'string' && record.username.trim().length > 0
      ? record.username.trim()
      : undefined;
  const rawName =
    typeof record.name === 'string' && record.name.trim().length > 0
      ? record.name.trim()
      : undefined;
  const username = rawUsername ?? rawName ?? 'MDBList user';
  const displayName =
    rawName && rawName !== username ? rawName : undefined;
  const avatarUrl = toSafeAvatarUrl(record.avatar_url);

  let plan: string | undefined;
  if (typeof record.plan === 'string' && record.plan.trim().length > 0) {
    plan = record.plan.trim();
  } else if (record.is_supporter === true) {
    plan = 'Supporter';
  } else if (record.is_supporter === false) {
    plan = 'Free';
  }

  const bodyRateLimit = parseUserRateLimit(record);
  const rateLimit = bodyRateLimit
    ? {
        ...bodyRateLimit,
        ...(!bodyRateLimit.resetAt && fallbackRateLimit?.resetAt
          ? { resetAt: fallbackRateLimit.resetAt }
          : {}),
      }
    : (fallbackRateLimit ?? undefined);

  return {
    username,
    ...(displayName ? { displayName } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(plan ? { plan } : {}),
    ...(rateLimit ? { rateLimit } : {}),
  };
}
