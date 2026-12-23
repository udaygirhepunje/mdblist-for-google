export const GOOGLE_SELECTORS = {
  rhs: ['#rhs', '[data-rhs]', '[role="complementary"]'],
  mainColumn: ['#center_col', '#rcnt', '#main', '#cnt', '[role="main"]', 'main'],
  title: [
    '[data-attrid="title"]',
    'h2[data-attrid="title"]',
    '[data-attrid="kc:/film/film:title"]',
    '[data-attrid="kc:/tv/tv_program:title"]',
    '.qrShPb',
  ],
  subtitle: [
    '[data-attrid="subtitle"]',
    '.wwUB2c',
  ],
  ratingsCard: [
    '[data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews"]',
    '[data-attrid*="has_reviewable_topic:reviews"]',
    '[data-attrid="kc:/film/film:reviews"]',
    '[data-attrid="kc:/tv/tv_program:reviews"]',
    '[data-attrid$=":reviews"]',
    '[data-attrid$=":ratings"]',
  ],
  factCard: [
    '[data-attrid]',
  ],
  organicResults: [
    '#rso',
    '#search .g',
    '[data-sokoban-container]',
    '.MjjYud',
  ],
} as const;

export const EXCLUDED_SECTION_ATTRID_PATTERNS = [
  /also_search/i,
  /related_topics/i,
  /related_entities/i,
  /people_also_search/i,
  /movies_carousel/i,
  /carousel/i,
  /similar/i,
  /more_like_this/i,
  /top_stories/i,
  /questions/i,
  /people_also_ask/i,
  /sideways/i,
  /list_module/i,
] as const;

export const EXCLUDED_HEADING_PATTERN =
  /\b(people also search for|also searched for|related searches|related movies|related shows|more like this|similar movies|similar shows|similar titles|users also liked|you might also like|people also ask|others want to know|top stories|web results)\b/i;

export const MEDIA_RATING_SOURCE_PATTERN =
  /\b(imdb|rotten tomatoes|metacritic|tmdb|letterboxd)\b/i;

const RATING_SCORE_PATTERN =
  /\b(?:\d+(?:\.\d+)?\s*\/\s*(?:10|5|100)|\d{1,3}%|ratings?|reviews?|audience score|tomatometer)\b/i;

export function isElement(node: Node | null | undefined): node is Element {
  return Boolean(node && node.nodeType === 1);
}

export function isDocument(node: Node | null | undefined): node is Document {
  return Boolean(node && node.nodeType === 9);
}

export function getOwnerDocument(root: Document | Element): Document | null {
  if (isDocument(root)) {
    return root;
  }
  return root.ownerDocument ?? null;
}

export function normalizeText(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  return value.replace(/\s+/g, ' ').trim();
}

export function isElementVisible(el: Element): boolean {
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') {
    return false;
  }

  const inlineStyle = (el.getAttribute('style') ?? '').toLowerCase();
  if (/display\s*:\s*none/.test(inlineStyle) || /visibility\s*:\s*hidden/.test(inlineStyle)) {
    return false;
  }

  const win = el.ownerDocument?.defaultView;
  if (win && typeof win.getComputedStyle === 'function') {
    const style = win.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
  }

  return true;
}

export function queryFirst(root: ParentNode, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    const match = root.querySelector(selector);
    if (match) {
      return match;
    }
  }
  return null;
}

export function queryAllUnique(root: ParentNode, selectors: readonly string[]): Element[] {
  const seen = new Set<Element>();
  const results: Element[] = [];
  for (const selector of selectors) {
    const nodes = root.querySelectorAll(selector);
    for (const node of nodes) {
      if (!seen.has(node)) {
        seen.add(node);
        results.push(node);
      }
    }
  }
  return results;
}

/**
 * Returns true if `el` sits inside a "People also search for", "Related",
 * carousel, or similar non-entity recommendation container.
 */
export function isInsideRelatedSection(el: Element, stopAt?: Element | Document): boolean {
  let current: Element | null = el;
  while (current && current !== stopAt) {
    const attrid = current.getAttribute('data-attrid') ?? '';
    if (attrid && EXCLUDED_SECTION_ATTRID_PATTERNS.some((re) => re.test(attrid))) {
      return true;
    }

    const ariaLabel = current.getAttribute('aria-label') ?? '';
    if (ariaLabel && EXCLUDED_HEADING_PATTERN.test(ariaLabel)) {
      return true;
    }

    const role = current.getAttribute('role') ?? '';
    if (role === 'list' || role === 'region' || role === 'group') {
      const labelledBy = current.getAttribute('aria-labelledby');
      if (labelledBy && current.ownerDocument) {
        const labelEl = current.ownerDocument.getElementById(labelledBy);
        if (labelEl && EXCLUDED_HEADING_PATTERN.test(normalizeText(labelEl.textContent))) {
          return true;
        }
      }
    }

    if (current.hasAttribute('data-carousel') || current.hasAttribute('data-init-carousel')) {
      return true;
    }

    // Check direct heading child inside small section containers (not huge page wrappers like #rhs or #rcnt).
    if (
      current.id !== 'rhs' &&
      current.id !== 'rcnt' &&
      current.id !== 'center_col' &&
      current.id !== 'main' &&
      current.id !== 'cnt' &&
      current.getAttribute('role') !== 'main' &&
      current.tagName !== 'BODY' &&
      current.tagName !== 'HTML'
    ) {
      const directHeading = current.querySelector(
        ':scope > [role="heading"], :scope > h2, :scope > h3, :scope > div > [role="heading"], :scope > div > h3',
      );
      if (directHeading) {
        const headingText = normalizeText(directHeading.textContent);
        if (headingText && headingText.length <= 80 && EXCLUDED_HEADING_PATTERN.test(headingText)) {
          return true;
        }
      }
    }

    current = current.parentElement;
  }

  return false;
}

/**
 * Returns true if `el` sits inside organic web search results (`#rso` or individual result items).
 * Note: Modern Google Search sometimes places the top entity header bar outside `#rso` (inside `#rcnt` or `#center_col` before `#rso`).
 * If Google places an entity card *with* `data-attrid="title"` inside `#search` before `#rso`, `#rso` will not contain it.
 */
export function isInsideOrganicResults(el: Element): boolean {
  let current: Element | null = el;
  while (current) {
    if (current.id === 'rso') {
      return true;
    }
    if (current.classList.contains('g') && !current.closest('[data-attrid="title"]')) {
      // Organic result block
      if (current.closest('#search') || current.closest('#rso')) {
        return true;
      }
    }
    if (current.hasAttribute('data-sokoban-container')) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

export function isInsideExcludedSection(el: Element, stopAt?: Element | Document): boolean {
  return isInsideOrganicResults(el) || isInsideRelatedSection(el, stopAt);
}

/**
 * Finds the sidebar `#rhs` element if present and visible.
 */
export function findSidebar(root: Document | Element): Element | null {
  const candidates = queryAllUnique(root, GOOGLE_SELECTORS.rhs);
  for (const candidate of candidates) {
    if (isElementVisible(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Finds the Ratings card element strictly inside the active entity scope
 * (preferring `#rhs`, avoiding related carousels and organic results).
 */
export function findRatingsCard(root: Document | Element, rhs: Element | null): Element | null {
  const scopes: (Element | Document)[] = rhs ? [rhs, root] : [root];

  for (const scope of scopes) {
    // 1. Semantic data-attrid match
    const attrMatches = queryAllUnique(scope, GOOGLE_SELECTORS.ratingsCard);
    for (const match of attrMatches) {
      if (
        !isElementVisible(match) ||
        isInsideExcludedSection(match, scope) ||
        !MEDIA_RATING_SOURCE_PATTERN.test(normalizeText(match.textContent))
      ) {
        continue;
      }
      return match;
    }

    // 2. Fallback: card block with a "Ratings" heading containing IMDb / Rotten Tomatoes / Metacritic
    const headings = scope.querySelectorAll('[role="heading"], h2, h3, h4, .kp-header');
    for (const heading of headings) {
      if (isInsideExcludedSection(heading, scope)) {
        continue;
      }
      const text = normalizeText(heading.textContent);
      if (/^(ratings?|reviews?|audience reviews?|critic reviews?)$/i.test(text)) {
        const container = findEnclosingCard(heading, scope);
        if (
          container &&
          isElementVisible(container) &&
          !isInsideExcludedSection(container, scope) &&
          MEDIA_RATING_SOURCE_PATTERN.test(normalizeText(container.textContent))
        ) {
          return container;
        }
      }
    }

    // 3. Fallback: small block containing rating links to imdb.com / rottentomatoes.com / metacritic.com
    const links = scope.querySelectorAll('a[href]');
    for (const link of links) {
      if (isInsideExcludedSection(link, scope)) {
        continue;
      }
      const href = (link.getAttribute('href') ?? '').toLowerCase();
      if (
        /imdb\.com\/title\/tt\d+/.test(href) ||
        /rottentomatoes\.com\/(m|tv)\//.test(href) ||
        /metacritic\.com\/(movie|tv)\//.test(href)
      ) {
        // Ignore if this link is inside the entity title header itself
        if (link.closest('[data-attrid="title"]')) {
          continue;
        }
        const candidate = findRatingsWrapperForLink(link, scope);
        if (
          candidate &&
          isElementVisible(candidate) &&
          !isInsideExcludedSection(candidate, scope) &&
          RATING_SCORE_PATTERN.test(normalizeText(candidate.textContent))
        ) {
          return candidate;
        }
      }
    }
  }

  return null;
}

function findEnclosingCard(heading: Element, stopAt: Element | Document): Element | null {
  let current: Element | null = heading.parentElement;
  while (current && current !== stopAt) {
    if (
      current.hasAttribute('data-attrid') ||
      current.tagName === 'SECTION' ||
      current.parentElement === stopAt
    ) {
      if (normalizeText(current.textContent).length <= 1200) {
        return current;
      }
      break;
    }
    current = current.parentElement;
  }
  return heading.parentElement && heading.parentElement !== stopAt ? heading.parentElement : null;
}

function findRatingsWrapperForLink(link: Element, stopAt: Element | Document): Element | null {
  let current: Element | null = link.parentElement;
  let best: Element | null = null;
  while (
    current &&
    current !== stopAt &&
    current.tagName !== 'HTML' &&
    current.tagName !== 'BODY'
  ) {
    const text = normalizeText(current.textContent);
    if (text.length > 800) {
      break;
    }
    if (MEDIA_RATING_SOURCE_PATTERN.test(text)) {
      best = current;
      if (current.hasAttribute('data-attrid') || current.parentElement === stopAt) {
        return current;
      }
    }
    current = current.parentElement;
  }
  return best;
}

/**
 * Returns true if `el` and all of its ancestors are visible (not hidden by
 * `hidden`, `aria-hidden="true"`, or `display: none` / `visibility: hidden`).
 */
export function isElementDisplayedInTree(el: Element): boolean {
  let current: Element | null = el;
  while (current) {
    if (!isElementVisible(current)) {
      return false;
    }
    current = current.parentElement;
  }
  return true;
}

function isHorizontalFlexContainer(el: Element): boolean {
  const inlineStyle = (el.getAttribute('style') ?? '').toLowerCase();
  if (/display\s*:\s*(inline-)?flex/.test(inlineStyle)) {
    const dirMatch = inlineStyle.match(/flex-direction\s*:\s*([a-z-]+)/);
    return !dirMatch || !dirMatch[1]?.startsWith('column');
  }

  const win = el.ownerDocument?.defaultView;
  if (win && typeof win.getComputedStyle === 'function') {
    const style = win.getComputedStyle(el);
    if (style.display === 'flex' || style.display === 'inline-flex') {
      const dir = (style.flexDirection ?? '').toLowerCase();
      return !dir.startsWith('column');
    }
  }
  return false;
}

/**
 * When falling back inline (no visible Ratings card), walk out of horizontal
 * flex wrappers around the subtitle/title so the card lands on its own full row
 * beneath the entity header instead of squeezing beside the subtitle text.
 */
export function findInlineAnchorTarget(el: Element, stopAt?: Element): Element {
  let current: Element = el;
  while (current.parentElement) {
    const parent = current.parentElement;
    if (
      parent.id === 'center_col' ||
      parent.id === 'rcnt' ||
      parent.id === 'main' ||
      parent.id === 'cnt' ||
      parent.getAttribute('role') === 'main' ||
      parent.tagName === 'MAIN' ||
      parent.tagName === 'BODY' ||
      parent.tagName === 'HTML'
    ) {
      break;
    }
    if (isHorizontalFlexContainer(parent)) {
      current = parent;
      if (stopAt && current === stopAt) {
        break;
      }
      continue;
    }
    break;
  }
  return current;
}

/**
 * Given a ratings card element inside a layout container (`#rhs` or main column),
 * return the card wrapper element that sits cleanly as a sibling card so our
 * injected card lands directly above Ratings without breaking an inner flex/grid row.
 */
export function findRatingsAnchorTarget(ratingsCard: Element, container: Element): Element {
  let current: Element = ratingsCard;
  while (current.parentElement && current.parentElement !== container) {
    const parent = current.parentElement;
    // Stop walking up if parent contains multiple distinct fact cards (e.g. a whole knowledge panel container).
    const siblingCards = Array.from(parent.children).filter(
      (child) => isElement(child) && child !== current && isElementVisible(child),
    );
    if (siblingCards.length > 0) {
      return current;
    }
    current = parent;
  }
  return current;
}
