import { isInsideExcludedSection } from './selectors';

const IMDB_TITLE_URL_REGEX = /(?:^|\.|\/)imdb\.com\/title\/(tt\d+)(?:[/?#]|$)/i;

/**
 * Extracts a canonical IMDb title ID (`tt...`) from a URL or Google `/url?q=` redirect URL.
 * Returns `undefined` for non-title IMDb URLs (e.g., `imdb.com/name/nm...`).
 */
export function parseImdbTitleIdFromHref(rawHref: string | null | undefined): string | undefined {
  if (!rawHref) {
    return undefined;
  }

  const trimmed = rawHref.trim();
  if (!trimmed) {
    return undefined;
  }

  const direct = matchImdbTitleUrl(trimmed);
  if (direct) {
    return direct;
  }

  // Handle Google redirect wrappers like `/url?q=https://www.imdb.com/title/tt1375666/&sa=U...`
  if (trimmed.startsWith('/url?') || /^https?:\/\/(?:www\.)?google\.[^/]+\/url\?/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed, 'https://www.google.com');
      const target = parsed.searchParams.get('q') ?? parsed.searchParams.get('url');
      if (target) {
        return matchImdbTitleUrl(target);
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}

function matchImdbTitleUrl(urlStr: string): string | undefined {
  const lower = urlStr.toLowerCase();
  if (!lower.includes('imdb.com/title/')) {
    return undefined;
  }
  const match = urlStr.match(IMDB_TITLE_URL_REGEX);
  return match?.[1] ? match[1].toLowerCase() : undefined;
}

/**
 * Extracts an IMDb title ID strictly from anchor tags inside the provided active
 * entity containers (e.g. entity header and Ratings card).
 *
 * Explicitly ignores:
 * - `"People also search for"` / `"Related"` / carousel sections
 * - Organic web search results (`#rso` / `#search .g`)
 * - Non-title IMDb URLs such as `imdb.com/name/`
 */
export function extractScopedImdbId(containers: readonly (Element | null | undefined)[]): string | undefined {
  const seen = new Set<Element>();

  for (const container of containers) {
    if (!container) {
      continue;
    }

    const anchors: Element[] = [];
    if (container.tagName === 'A' && container.hasAttribute('href')) {
      anchors.push(container);
    }
    const nested = container.querySelectorAll('a[href]');
    for (const anchor of nested) {
      anchors.push(anchor);
    }

    for (const anchor of anchors) {
      if (seen.has(anchor)) {
        continue;
      }
      seen.add(anchor);

      if (isInsideExcludedSection(anchor, container)) {
        continue;
      }

      const href = anchor.getAttribute('href');
      const imdbId = parseImdbTitleIdFromHref(href);
      if (imdbId) {
        return imdbId;
      }
    }
  }

  return undefined;
}
