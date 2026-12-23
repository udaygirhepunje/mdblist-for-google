import { isInsideExcludedSection, normalizeText } from './selectors';

const MIN_MEDIA_YEAR = 1888;

export interface FactEntry {
  label: string;
  value: string;
  attrid: string;
  element: Element;
}

export function getMaxMediaYear(): number {
  return new Date().getUTCFullYear() + 5;
}

export function isValidMediaYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_MEDIA_YEAR && year <= getMaxMediaYear();
}

/**
 * Extracts a clean entity title from a Google heading element.
 * Removes hidden/assistive buttons or stray subtitle badges if nested inside.
 */
export function extractCleanTitle(titleEl: Element): string {
  const clone = titleEl.cloneNode(true) as Element;
  const noisy = clone.querySelectorAll('button, [role="button"], svg, script, style, .sr-only');
  for (const el of noisy) {
    el.remove();
  }
  return normalizeText(clone.textContent);
}

/**
 * Extracts a 4-digit release or first-air year from a subtitle or date string.
 * For year ranges such as `2008–2013` or `2019–`, returns the start year (`2008` / `2019`).
 */
export function extractYearFromText(text: string | null | undefined): number | undefined {
  if (!text) {
    return undefined;
  }

  const normalized = normalizeText(text);
  if (!normalized) {
    return undefined;
  }

  // Prefer explicit range start year first (e.g. "2008–2013", "2020-2024", "2019–")
  const rangeMatch = normalized.match(/\b((?:18|19|20)\d{2})\s*[–—-]\s*(?:(?:18|19|20)\d{2})?\b/);
  if (rangeMatch?.[1]) {
    const year = Number.parseInt(rangeMatch[1], 10);
    if (isValidMediaYear(year)) {
      return year;
    }
  }

  // General 4-digit year match (excluding numbers clearly attached to units/counts)
  const matches = normalized.matchAll(/\b((?:18|19|20)\d{2})\b/g);
  for (const match of matches) {
    if (!match[1]) {
      continue;
    }
    const year = Number.parseInt(match[1], 10);
    if (isValidMediaYear(year)) {
      return year;
    }
  }

  return undefined;
}

const RELEASE_YEAR_LABEL_PATTERN =
  /^(release date|initial release|first episode date|first aired|air date|released|release|year|premiere|theatrical release)$/i;

const RELEASE_YEAR_ATTRID_PATTERN =
  /(release_date|initial_release|first_episode_date|air_date|first_air_date|release_year)/i;

/**
 * Extracts the release/first-air year from the entity subtitle first, then
 * falls back to Release date / First episode date fact cards.
 */
export function extractEntityYear(subtitleText: string, facts: readonly FactEntry[]): number | undefined {
  const fromSubtitle = extractYearFromText(subtitleText);
  if (fromSubtitle !== undefined) {
    return fromSubtitle;
  }

  for (const fact of facts) {
    if (
      RELEASE_YEAR_LABEL_PATTERN.test(fact.label) ||
      RELEASE_YEAR_ATTRID_PATTERN.test(fact.attrid)
    ) {
      const fromFact = extractYearFromText(fact.value || fact.label);
      if (fromFact !== undefined) {
        return fromFact;
      }
    }
  }

  return undefined;
}

/**
 * Collects structured `label: value` fact cards from `#rhs` and the active entity area,
 * strictly skipping organic results and "People also search for" / related carousels.
 */
export function collectEntityFacts(scopes: readonly (Element | null | undefined)[]): FactEntry[] {
  const seen = new Set<Element>();
  const facts: FactEntry[] = [];

  for (const scope of scopes) {
    if (!scope) {
      continue;
    }

    const candidates = scope.querySelectorAll('[data-attrid]');
    for (const el of candidates) {
      if (seen.has(el)) {
        continue;
      }
      seen.add(el);

      if (isInsideExcludedSection(el, scope)) {
        continue;
      }

      const attrid = el.getAttribute('data-attrid') ?? '';
      if (
        attrid === 'title' ||
        attrid === 'subtitle' ||
        attrid === 'description' ||
        attrid.includes('review') ||
        attrid.includes('rating') ||
        attrid.includes('watch') ||
        attrid.includes('cast')
      ) {
        continue;
      }

      const parsed = parseFactElement(el);
      if (parsed) {
        facts.push({ ...parsed, attrid, element: el });
      }
    }

    // Fallback for unlabelled semantic rows using `<dt>/<dd>` or `label: value` spans inside #rhs
    if (scope.id === 'rhs' || scope.hasAttribute('data-rhs')) {
      const rows = scope.querySelectorAll('dl > dt');
      for (const dt of rows) {
        if (isInsideExcludedSection(dt, scope)) {
          continue;
        }
        const dd = dt.nextElementSibling;
        if (!dd || dd.tagName !== 'DD') {
          continue;
        }
        const label = normalizeText(dt.textContent).replace(/[:：]+$/, '');
        const value = normalizeText(dd.textContent);
        if (label && value) {
          facts.push({ label, value, attrid: '', element: dt.parentElement ?? dt });
        }
      }
    }
  }

  return facts;
}

function parseFactElement(el: Element): { label: string; value: string } | null {
  // Common Google Knowledge Panel structure: first span/label holds "Label: ", rest holds value.
  const firstLabel = el.querySelector('span.w8qArf, span[class*="label"], b, strong, dt, th');
  const fullText = normalizeText(el.textContent);
  if (!fullText || fullText.length > 400) {
    return null;
  }

  if (firstLabel) {
    const rawLabel = normalizeText(firstLabel.textContent).replace(/[:：]+$/, '');
    if (rawLabel && rawLabel.length <= 48 && fullText.startsWith(rawLabel)) {
      const remainder = fullText.slice(rawLabel.length).replace(/^[:：\s]+/, '').trim();
      if (remainder) {
        return { label: rawLabel, value: remainder };
      }
    }
  }

  const colonIdx = fullText.indexOf(':');
  if (colonIdx > 1 && colonIdx <= 40) {
    const label = fullText.slice(0, colonIdx).trim();
    const value = fullText.slice(colonIdx + 1).trim();
    if (label && value && !/\bhttps?$/i.test(label)) {
      return { label, value };
    }
  }

  return null;
}
