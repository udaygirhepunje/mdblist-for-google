import type { MediaCandidate, MediaType } from '../shared/types';
import type { NormalizedItemResult } from './types';

const UNSUPPORTED_TYPES = new Set([
  'episode',
  'episodes',
  'season',
  'seasons',
]);

const SHOW_TYPES = new Set([
  'show',
  'shows',
  'series',
  'tv',
  'tvshow',
  'tv_series',
  'tv series',
  'miniseries',
  'mini-series',
  'anime',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

function toIdString(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return toNonEmptyString(value);
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function toValidYear(value: unknown): number | undefined {
  const num = toFiniteNumber(value);
  if (num === undefined) {
    return undefined;
  }
  const intYear = Math.trunc(num);
  return intYear >= 1888 && intYear <= 2200 ? intYear : undefined;
}

function toImdbId(value: unknown): string | undefined {
  const raw = toNonEmptyString(value);
  if (!raw) {
    return undefined;
  }
  const match = raw.match(/^(tt\d+)$/i);
  return match && match[1] ? match[1].toLowerCase() : undefined;
}

function toPosterUrl(value: unknown): string | undefined {
  const raw = toNonEmptyString(value);
  if (!raw) {
    return undefined;
  }
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw;
  }
  return undefined;
}

export function isUnsupportedMediaType(rawType: unknown): boolean {
  const normalized = toNonEmptyString(rawType)?.toLowerCase();
  return normalized ? UNSUPPORTED_TYPES.has(normalized) : false;
}

export function normalizeMediaType(rawType: unknown): MediaType | null {
  const normalized = toNonEmptyString(rawType)?.toLowerCase();
  if (!normalized || UNSUPPORTED_TYPES.has(normalized)) {
    return null;
  }
  if (normalized === 'movie' || normalized === 'movies' || normalized === 'film') {
    return 'movie';
  }
  if (SHOW_TYPES.has(normalized)) {
    return 'show';
  }
  return null;
}

function buildCandidateFromRecord(
  record: Record<string, unknown>,
  idsSource: 'imdb' | 'search',
): NormalizedItemResult {
  const rawType = record.type ?? record.mediatype ?? record.media_type;

  if (isUnsupportedMediaType(rawType)) {
    const label = toNonEmptyString(rawType)?.toLowerCase() ?? 'episode';
    return {
      kind: 'unsupported_episode',
      reason: `Skipped unsupported MDBList item type: ${label}.`,
    };
  }

  const mediaType = normalizeMediaType(rawType);
  const title = toNonEmptyString(record.title);

  if (!mediaType || !title) {
    return { kind: 'invalid' };
  }

  const idsRecord = isRecord(record.ids) ? record.ids : {};

  // /imdb/{movie|show}/{id}/ uses { imdb, tmdb, mdblist }
  // /search/any uses { imdbid, tmdbid, mdblist }
  const rawImdb =
    idsSource === 'search'
      ? (idsRecord.imdbid ?? idsRecord.imdb ?? record.imdbid ?? record.imdb_id)
      : (idsRecord.imdb ?? idsRecord.imdbid ?? record.imdb_id ?? record.imdbid);

  const rawTmdb =
    idsSource === 'search'
      ? (idsRecord.tmdbid ?? idsRecord.tmdb ?? record.tmdbid ?? record.tmdb_id)
      : (idsRecord.tmdb ?? idsRecord.tmdbid ?? record.tmdb_id ?? record.tmdbid);

  const rawMdblist = idsRecord.mdblist ?? record.mdblist_id ?? record.mdblist;

  const year = toValidYear(record.year);
  const imdbId = toImdbId(rawImdb);
  const tmdbNum = toFiniteNumber(rawTmdb);
  const tmdbId = tmdbNum !== undefined && tmdbNum > 0 ? Math.trunc(tmdbNum) : undefined;
  const mdblistId = toIdString(rawMdblist);
  const posterUrl = toPosterUrl(record.poster);
  const score = toFiniteNumber(record.score) ?? toFiniteNumber(record.score_average);

  const candidate: MediaCandidate = {
    mediaType,
    title,
    ...(year !== undefined ? { year } : {}),
    ...(imdbId ? { imdbId } : {}),
    ...(tmdbId !== undefined ? { tmdbId } : {}),
    ...(mdblistId ? { mdblistId } : {}),
    ...(posterUrl ? { posterUrl } : {}),
    ...(score !== undefined ? { score } : {}),
  };

  return { kind: 'candidate', candidate };
}

/**
 * Normalizes a verified `/imdb/{movie|show}/{id}/` payload into a `MediaCandidate`.
 */
export function normalizeImdbItem(payload: unknown): NormalizedItemResult {
  if (!isRecord(payload)) {
    return { kind: 'invalid' };
  }
  return buildCandidateFromRecord(payload, 'imdb');
}

/**
 * Normalizes a single item from `/search/any` (`ids: { imdbid, tmdbid, mdblist }`).
 * Shared so Ticket 06 can reuse this directly for title/year fallback search.
 */
export function normalizeSearchItem(payload: unknown): NormalizedItemResult {
  if (!isRecord(payload)) {
    return { kind: 'invalid' };
  }
  return buildCandidateFromRecord(payload, 'search');
}

/**
 * Normalizes a `/search/any` response envelope (`{ search: [...], total }`).
 */
export function normalizeSearchResponse(payload: unknown): NormalizedItemResult[] {
  if (!isRecord(payload) || !Array.isArray(payload.search)) {
    return [];
  }
  return payload.search.map((item) => normalizeSearchItem(item));
}
