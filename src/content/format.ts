import type { MediaCandidate } from '../shared/types';

export interface FormatCandidateMetaOptions {
  includeYear?: boolean;
}

export function formatTypeBadge(
  candidate: Pick<MediaCandidate, 'mediaType'>,
): string {
  return candidate.mediaType === 'movie' ? 'Movie' : 'TV show';
}

export function formatCandidateMeta(
  candidate: MediaCandidate,
  options: FormatCandidateMetaOptions = {},
): string | null {
  const { includeYear = false } = options;
  const parts: string[] = [];
  if (includeYear && candidate.year !== undefined) {
    parts.push(String(candidate.year));
  }
  if (candidate.score !== undefined) {
    parts.push(`Score ${Math.round(candidate.score)}`);
  }
  if (candidate.imdbId) {
    parts.push(`IMDb ${candidate.imdbId}`);
  }
  return parts.length > 0 ? parts.join(' / ') : null;
}
