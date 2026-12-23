import {
  type FactEntry,
  collectEntityFacts,
  extractCleanTitle,
  extractEntityYear,
} from './extractor';
import { extractScopedImdbId } from './imdb';
import {
  GOOGLE_SELECTORS,
  findInlineAnchorTarget,
  findRatingsAnchorTarget,
  findRatingsCard,
  findSidebar,
  isElementDisplayedInTree,
  isElementVisible,
  isInsideExcludedSection,
  isInsideOrganicResultBlock,
  isInsideOrganicResults,
  isInsideRelatedSection,
  isMainBoundary,
  normalizeText,
  queryAllUnique,
} from './selectors';
import type { DetectionResult, MountAnchor } from './types';

// --- Episode exclusion patterns ---
const EPISODE_TITLE_OR_SUBTITLE_PATTERNS = [
  /\b(?:television|tv)\s+episode\b/i,
  /\bseason\s+\d+\s*[,·‧•\-–—/]\s*episode\s+\d+\b/i,
  /\bs\d{1,2}\s*[·‧•\-–—]?\s*e\d{1,3}\b/i,
  /\bepisode\s+of\b/i,
  /(?:^|[·‧•|])\s*episode\s*(?:[·‧•|]|$)/i,
  /(?:^|[·‧•|])\s*ep\.?\s*\d+\s*(?:[·‧•|]|$)/i,
  /\bepisodio\s+de\s+tv\b/i,
  /\bépisode\s+de\s+série\b/i,
  /\bfernsehepisode\b/i,
] as const;

const EPISODE_ATTRID_PATTERN = /(tv_episode|\/episode:|episode_number|season_episode)/i;

// --- Non-media exclusion patterns ---
const NON_MEDIA_ATTRID_PATTERNS = [
  /kc:\/people\//i,
  /kc:\/music\//i,
  /kc:\/cvg\//i,
  /kc:\/book\//i,
  /kc:\/location\//i,
  /kc:\/organization\//i,
  /kc:\/sports\//i,
  /kc:\/biology\//i,
  /kc:\/business\//i,
  /kc:\/medicine\//i,
  /kc:\/government\//i,
] as const;

const PERSON_FACT_LABEL_PATTERN =
  /^(born|died|spouse|partner|children|parents|height|education|nationality|siblings|occupation|alma mater)$/i;

const MUSIC_SUBTITLE_PATTERN =
  /\b(album|studio album|live album|compilation album|soundtrack album|single|song|ep|singer|songwriter|rapper|musician|band|record producer|composer|musical artist|music group|dj)\b/i;

const MUSIC_FACT_LABEL_PATTERN =
  /^(artist|record label|label|tracks?|track listing|album|recorded|studio|length|certification)$/i;

const GAME_SUBTITLE_PATTERN =
  /\b(video game|mobile game|browser game|action game|role-playing game|rpg|mmorpg|first-person shooter|strategy game|simulation game|expansion pack|dlc)\b/i;

const GAME_FACT_LABEL_PATTERN =
  /^(platforms?|developer|developers|game engine|engine|esrb|pegi|modes?)$/i;

const BOOK_SUBTITLE_PATTERN =
  /\b(novel|book|novella|short story|memoir|autobiography|biography book|comic book|manga|light novel|poetry collection|essay collection|textbook|graphic novel|non-fiction book)\b/i;

const BOOK_FACT_LABEL_PATTERN =
  /^(author|authors|isbn|page count|pages|dewey decimal|lc class)$/i;

const PERSON_SUBTITLE_PATTERN =
  /\b(actor|actress|film director|director|filmmaker|producer|screenwriter|writer|author|novelist|poet|politician|president|prime minister|athlete|footballer|soccer player|basketball player|cricketer|tennis player|comedian|journalist|businessman|businesswoman|entrepreneur|scientist|youtuber|influencer|model|dancer|chef|artist|painter|sculptor)\b/i;

const PLACE_ORG_FACT_LABEL_PATTERN =
  /^(founded|headquarters|ceo|founder|founders|population|area|address|phone|hours|coordinates|mayor|governor|arena|stadium|league|manager|coach|owner|stock price|revenue|subsidiaries)$/i;

const LIST_TITLE_PATTERN =
  /^(best|top \d+|list of|movies like|shows like|films directed by|upcoming movies|popular movies|popular tv shows)\b/i;

// --- Positive movie signals ---
const MOVIE_SUBTITLE_PATTERN =
  /\b(film|movie|feature film|documentary film|animated film|short film|television film|tv movie|motion picture|película|pelicula|spielfilm|kinofilm|filme|电影|映画)\b/i;

const MOVIE_ATTRID_PATTERN = /kc:\/film\//i;

const MOVIE_RUNTIME_PATTERN =
  /\b(?:\d+\s*h(?:\s*\d+\s*m)?|\d+\s*hrs?(?:\s*\d+\s*mins?)?|\d+\s*min(?:ute)?s?)\b/i;

const MOVIE_FACT_LABEL_PATTERN =
  /^(running time|runtime|distributed by|distributor|box office|budget|screenplay|cinematography|edited by|film series)$/i;

// --- Positive show signals ---
const SHOW_SUBTITLE_PATTERN =
  /\b(tv series|tv show|tv mini[- ]?series|mini[- ]?series|television series|television show|television program|anime series|anime tv series|anime|docuseries|limited series|web series|animated series|sitcom|drama series|comedy series|reality television|soap opera|anthology series|telenovela|série télévisée|serie de tv|fernsehserie|テレビアニメ|ドラマ)\b/i;

const SHOW_ATTRID_PATTERN = /kc:\/tv\//i;

const SHOW_SEASONS_SUBTITLE_PATTERN = /\b\d+\s+seasons?\b/i;

const SHOW_FACT_LABEL_PATTERN =
  /^(no\.?\s*of\s*seasons|number\s*of\s*seasons|seasons|no\.?\s*of\s*episodes|number\s*of\s*episodes|network|original\s*network|first\s*episode\s*date|last\s*episode\s*date|first\s*aired|episode\s*guide|showrunner|program\s*creator|created\s*by|creators?)$/i;

const SHARED_MEDIA_FACT_LABEL_PATTERN =
  /^(release date|initial release|director|directed by|starring|cast|production compan(?:y|ies)|genre|genres|language|original language|country|country of origin|based on|music by|composer|written by)$/i;

const MEDIA_GENRE_PATTERN =
  /\b(action|adventure|animation|anime|biography|comedy|crime|documentary|drama|family|fantasy|film[- ]?noir|history|historical|horror|mystery|musical|romance|romantic|sci-?fi|science fiction|slasher|sport|sports|spy|superhero|suspense|thriller|war|western|slice of life|shonen|seinen|isekai|mecha|sitcom|procedural)\b/i;

const YEAR_RANGE_PATTERN = /\b(?:18|19|20)\d{2}\s*[–—-]\s*(?:(?:18|19|20)\d{2})?\b/;

interface LocatedHeader {
  titleEl: Element;
  headerContainer: Element;
  subtitleEl: Element | null;
  subtitleText: string;
  inSidebar: boolean;
}

/**
 * Detects whether a Google Search page represents a single movie or TV series/show,
 * extracting normalized metadata and a DOM mount anchor for the Shadow DOM card.
 *
 * Explicitly rejects individual TV episodes and non-media entities (people, music,
 * video games, books, places, organizations, general searches, and list queries).
 */
export function detectGoogleMedia(root: Document | Element = document): DetectionResult {
  const rhs = findSidebar(root);
  const ratingsCard = findRatingsCard(root, rhs);
  const header = locateEntityHeader(root, rhs, ratingsCard);

  if (!header) {
    return { kind: 'not_supported', reason: 'no_entity_header' };
  }

  const title = extractCleanTitle(header.titleEl);
  if (!title) {
    return { kind: 'not_supported', reason: 'empty_title' };
  }

  if (LIST_TITLE_PATTERN.test(title)) {
    return { kind: 'not_supported', reason: 'list_query' };
  }

  const factScopes: (Element | null)[] = [header.headerContainer];
  if (rhs && rhs !== header.headerContainer) {
    factScopes.push(rhs);
  } else if (!rhs && ratingsCard && !ratingsCard.contains(header.titleEl)) {
    if (ratingsCard !== header.headerContainer) {
      factScopes.push(ratingsCard);
    }
    const panelScope = findMobilePanelScope(header.headerContainer, ratingsCard);
    if (panelScope && panelScope !== header.headerContainer && panelScope !== ratingsCard) {
      factScopes.push(panelScope);
    }
  }
  const facts = collectEntityFacts(factScopes);
  const attrids = collectEntityAttrids(factScopes);

  // 1. Episode guard MUST run before positive show classification.
  if (isIndividualEpisode(title, header.subtitleText, facts, attrids)) {
    return { kind: 'not_supported', reason: 'tv_episode' };
  }

  // 2. Non-media entity guard (people, music, video games, books, places/orgs).
  const nonMediaReason = detectNonMediaEntity(header.subtitleText, facts, attrids);
  if (nonMediaReason) {
    return { kind: 'not_supported', reason: nonMediaReason };
  }

  // 3. Multi-signal movie / show / any classification.
  const mediaType = classifyMediaType(header.subtitleText, facts, attrids, Boolean(ratingsCard));
  if (!mediaType) {
    return { kind: 'not_supported', reason: 'insufficient_media_signals' };
  }

  // 4. Mount anchor: above Ratings card in #rhs -> top of #rhs -> inline after subtitle/header.
  const mountAnchor = resolveMountAnchor(rhs, ratingsCard, header);
  if (!mountAnchor) {
    return { kind: 'not_supported', reason: 'no_mount_anchor' };
  }

  // 5. Extract year from subtitle or Release date / First episode date fact cards.
  const year = extractEntityYear(header.subtitleText, facts);

  // 6. Extract IMDb ID strictly from the active entity header and Ratings card.
  const imdbId = extractScopedImdbId([header.headerContainer, ratingsCard]);

  const result: DetectionResult = {
    kind: 'media',
    mediaType,
    title,
    mountAnchor,
  };
  if (year !== undefined) {
    result.year = year;
  }
  if (imdbId !== undefined) {
    result.imdbId = imdbId;
  }

  return result;
}

function locateEntityHeader(
  root: Document | Element,
  rhs: Element | null,
  ratingsCard: Element | null,
): LocatedHeader | null {
  const candidates = queryAllUnique(root, GOOGLE_SELECTORS.title);
  for (const titleEl of candidates) {
    // Mobile Google Search places the entire Knowledge Panel inside `#rso`,
    // so only reject explicit title elements nested in organic result items or related sections.
    if (
      !isElementVisible(titleEl) ||
      isInsideOrganicResultBlock(titleEl, root) ||
      isInsideRelatedSection(titleEl, root)
    ) {
      continue;
    }

    const headerContainer = findHeaderContainer(titleEl, rhs, root, ratingsCard);
    const subtitleEl = findSubtitleElement(titleEl, headerContainer);
    const subtitleText = subtitleEl ? normalizeText(subtitleEl.textContent) : '';
    const inSidebar = Boolean(rhs && rhs.contains(titleEl));

    return {
      titleEl,
      headerContainer,
      subtitleEl,
      subtitleText,
      inSidebar,
    };
  }

  // Fallback for panels without data-attrid="title": check `#rhs [role="heading"]`
  if (rhs) {
    const rhsHeadings = rhs.querySelectorAll('[role="heading"][aria-level="2"], h2');
    for (const heading of rhsHeadings) {
      if (!isElementVisible(heading) || isInsideExcludedSection(heading, rhs)) {
        continue;
      }
      if (isInsideOrganicResults(heading)) {
        continue;
      }
      const text = extractCleanTitle(heading);
      if (!text || text.length > 140) {
        continue;
      }
      // Skip generic section headings such as "Ratings", "About", "Reviews", "Cast".
      if (/^(ratings?|reviews?|about|cast|episodes?|trailers?|watch|details?|overview)$/i.test(text)) {
        continue;
      }
      const headerContainer = findHeaderContainer(heading, rhs, root, ratingsCard);
      const subtitleEl = findSubtitleElement(heading, headerContainer);
      const subtitleText = subtitleEl ? normalizeText(subtitleEl.textContent) : '';
      return {
        titleEl: heading,
        headerContainer,
        subtitleEl,
        subtitleText,
        inSidebar: true,
      };
    }
  }

  return null;
}

function findHeaderContainer(
  titleEl: Element,
  rhs: Element | null,
  root: Document | Element,
  ratingsCard: Element | null,
): Element {
  let current: Element = titleEl;
  while (current.parentElement && current.parentElement !== root) {
    const parent = current.parentElement;
    if (isMainBoundary(parent) || parent.id === 'search' || parent.id === 'rso') {
      break;
    }
    if (rhs && parent === rhs) {
      return current;
    }
    // Never swallow a standalone Ratings card on compact mobile knowledge panels
    // whose total text falls under the length guard.
    if (ratingsCard && !ratingsCard.contains(titleEl) && parent.contains(ratingsCard)) {
      break;
    }
    // Keep walking if parent is the dedicated header wrapper (e.g. contains title + subtitle + action links)
    const parentText = normalizeText(parent.textContent);
    if (parentText.length > 1000 || parent.querySelector('#rso')) {
      break;
    }
    current = parent;
  }
  return current;
}

function findMobilePanelScope(
  headerContainer: Element,
  ratingsCard: Element,
): Element | null {
  let current: Element | null = headerContainer.parentElement;
  while (current && !isMainBoundary(current) && current.id !== 'rso') {
    if (current.contains(ratingsCard)) {
      return current.querySelector('#rso') ? null : current;
    }
    current = current.parentElement;
  }
  return null;
}

function findSubtitleElement(titleEl: Element, headerContainer: Element): Element | null {
  for (const selector of GOOGLE_SELECTORS.subtitle) {
    const found = headerContainer.querySelector(selector);
    if (found && found !== titleEl && isElementVisible(found) && !isInsideExcludedSection(found, headerContainer)) {
      return found;
    }
  }

  // Fallback: immediate non-empty sibling right after the title element or its wrapper.
  let probe: Element | null = titleEl;
  while (probe && probe !== headerContainer) {
    const next = probe.nextElementSibling;
    if (next && isElementVisible(next)) {
      const text = normalizeText(next.textContent);
      if (text && text.length <= 200 && !isInsideExcludedSection(next, headerContainer)) {
        return next;
      }
    }
    probe = probe.parentElement;
  }

  return null;
}

function collectEntityAttrids(scopes: readonly (Element | null)[]): string[] {
  const attrids: string[] = [];
  const seen = new Set<string>();

  for (const scope of scopes) {
    if (!scope) {
      continue;
    }
    const elements = scope.querySelectorAll('[data-attrid]');
    for (const el of elements) {
      if (isInsideExcludedSection(el, scope)) {
        continue;
      }
      const attrid = el.getAttribute('data-attrid');
      if (attrid && !seen.has(attrid)) {
        seen.add(attrid);
        attrids.push(attrid);
      }
    }
  }

  return attrids;
}

function isIndividualEpisode(
  title: string,
  subtitleText: string,
  facts: readonly FactEntry[],
  attrids: readonly string[],
): boolean {
  if (attrids.some((attrid) => EPISODE_ATTRID_PATTERN.test(attrid))) {
    return true;
  }

  if (EPISODE_TITLE_OR_SUBTITLE_PATTERNS.some((re) => re.test(title))) {
    return true;
  }

  if (EPISODE_TITLE_OR_SUBTITLE_PATTERNS.some((re) => re.test(subtitleText))) {
    return true;
  }

  // Check fact card patterns unique to single episodes:
  // e.g. "Air date" + ("Season" / "Episode" / "Show"), or explicit "Show" parent link.
  let hasAirDate = false;
  let hasEpisodeOrSeasonNumber = false;
  let hasParentShowFact = false;

  for (const fact of facts) {
    const label = fact.label;
    if (/^(air date|original air date)$/i.test(label)) {
      hasAirDate = true;
    }
    if (/^(episode|episode number|episode no\.?|season|season number)$/i.test(label)) {
      hasEpisodeOrSeasonNumber = true;
    }
    if (/^(show|tv show|series|part of)$/i.test(label)) {
      hasParentShowFact = true;
    }
  }

  if (hasAirDate && (hasEpisodeOrSeasonNumber || hasParentShowFact)) {
    return true;
  }
  if (hasParentShowFact && hasEpisodeOrSeasonNumber) {
    return true;
  }

  return false;
}

function detectNonMediaEntity(
  subtitleText: string,
  facts: readonly FactEntry[],
  attrids: readonly string[],
): string | null {
  const hasExplicitFilmOrTvAttrid = attrids.some(
    (attrid) => MOVIE_ATTRID_PATTERN.test(attrid) || SHOW_ATTRID_PATTERN.test(attrid),
  );
  const hasExplicitFilmOrTvSubtitle =
    MOVIE_SUBTITLE_PATTERN.test(subtitleText) || SHOW_SUBTITLE_PATTERN.test(subtitleText);

  // Explicit semantic knowledge-panel attrids take priority (unless clearly film/tv).
  if (!hasExplicitFilmOrTvAttrid) {
    for (const attrid of attrids) {
      if (NON_MEDIA_ATTRID_PATTERNS.some((re) => re.test(attrid))) {
        return `excluded_attrid:${attrid}`;
      }
    }
  }

  let personScore = 0;
  let musicScore = 0;
  let gameScore = 0;
  let bookScore = 0;
  let placeOrgScore = 0;

  if (PERSON_SUBTITLE_PATTERN.test(subtitleText) && !hasExplicitFilmOrTvSubtitle) {
    personScore += 2;
  }
  if (MUSIC_SUBTITLE_PATTERN.test(subtitleText) && !hasExplicitFilmOrTvSubtitle) {
    musicScore += 2;
  }
  if (GAME_SUBTITLE_PATTERN.test(subtitleText)) {
    gameScore += 3;
  }
  if (BOOK_SUBTITLE_PATTERN.test(subtitleText) && !hasExplicitFilmOrTvSubtitle) {
    bookScore += 2;
  }

  for (const fact of facts) {
    const label = fact.label;
    if (PERSON_FACT_LABEL_PATTERN.test(label)) {
      personScore += 2;
    }
    if (MUSIC_FACT_LABEL_PATTERN.test(label)) {
      musicScore += 2;
    }
    if (GAME_FACT_LABEL_PATTERN.test(label)) {
      gameScore += 2;
    }
    if (BOOK_FACT_LABEL_PATTERN.test(label)) {
      bookScore += 2;
    }
    if (PLACE_ORG_FACT_LABEL_PATTERN.test(label)) {
      placeOrgScore += 2;
    }
  }

  if (personScore >= 2 && !hasExplicitFilmOrTvAttrid) {
    return 'person';
  }
  if (gameScore >= 2) {
    return 'video_game';
  }
  if (musicScore >= 2 && !hasExplicitFilmOrTvSubtitle && !hasExplicitFilmOrTvAttrid) {
    return 'music';
  }
  if (bookScore >= 2 && !hasExplicitFilmOrTvSubtitle && !hasExplicitFilmOrTvAttrid) {
    return 'book';
  }
  if (placeOrgScore >= 2 && !hasExplicitFilmOrTvSubtitle && !hasExplicitFilmOrTvAttrid) {
    return 'place_or_organization';
  }

  return null;
}

function classifyMediaType(
  subtitleText: string,
  facts: readonly FactEntry[],
  attrids: readonly string[],
  hasRatingsCard: boolean,
): 'movie' | 'show' | 'any' | null {
  let movieScore = 0;
  let showScore = 0;
  let sharedMediaScore = 0;

  if (attrids.some((attrid) => MOVIE_ATTRID_PATTERN.test(attrid))) {
    movieScore += 4;
  }
  if (attrids.some((attrid) => SHOW_ATTRID_PATTERN.test(attrid))) {
    showScore += 4;
  }

  if (MOVIE_SUBTITLE_PATTERN.test(subtitleText)) {
    movieScore += 3;
  }
  if (MOVIE_RUNTIME_PATTERN.test(subtitleText)) {
    movieScore += 2;
  }

  if (SHOW_SUBTITLE_PATTERN.test(subtitleText)) {
    showScore += 3;
  }
  if (SHOW_SEASONS_SUBTITLE_PATTERN.test(subtitleText)) {
    showScore += 3;
  }
  if (YEAR_RANGE_PATTERN.test(subtitleText)) {
    showScore += 1;
  }

  const hasGenre = MEDIA_GENRE_PATTERN.test(subtitleText);
  const hasYear = /\b(?:18|19|20)\d{2}\b/.test(subtitleText);
  if (hasGenre) {
    sharedMediaScore += 1;
  }
  if (hasYear) {
    sharedMediaScore += 1;
  }

  for (const fact of facts) {
    const label = fact.label;
    if (MOVIE_FACT_LABEL_PATTERN.test(label)) {
      movieScore += 2;
    } else if (SHOW_FACT_LABEL_PATTERN.test(label)) {
      showScore += 2;
    } else if (SHARED_MEDIA_FACT_LABEL_PATTERN.test(label)) {
      sharedMediaScore += 1;
    }
  }

  if (hasRatingsCard) {
    sharedMediaScore += 2;
  }

  // Strong directional classification
  if (movieScore >= 2 && movieScore > showScore) {
    return 'movie';
  }
  if (showScore >= 2 && showScore > movieScore) {
    return 'show';
  }

  // Ambiguous single-title media fallback (`any`):
  // e.g. Ratings card (IMDb/Rotten Tomatoes) with year/genre/shared facts, or tied movie/show signals.
  if (hasRatingsCard && sharedMediaScore >= 3) {
    return 'any';
  }
  if (movieScore >= 2 && showScore >= 2) {
    return 'any';
  }
  if (hasRatingsCard && (hasYear || hasGenre)) {
    return 'any';
  }

  return null;
}

function resolveMountAnchor(
  rhs: Element | null,
  ratingsCard: Element | null,
  header: LocatedHeader,
): MountAnchor | null {
  if (rhs) {
    if (ratingsCard && rhs.contains(ratingsCard) && isElementDisplayedInTree(ratingsCard)) {
      const target = findRatingsAnchorTarget(ratingsCard, rhs);
      return { target, placement: 'before' };
    }
    return { target: rhs, placement: 'prepend' };
  }

  // Narrow viewport / collapsed `#rhs`: if Google moved a separate Ratings card
  // into the main column and it is visible, anchor directly above it just like desktop.
  // Never anchor before the entity header itself, <html>, or <body>.
  if (
    ratingsCard &&
    isElementDisplayedInTree(ratingsCard) &&
    ratingsCard.tagName !== 'HTML' &&
    ratingsCard.tagName !== 'BODY' &&
    !ratingsCard.contains(header.titleEl) &&
    !header.headerContainer.contains(ratingsCard)
  ) {
    const scope =
      ratingsCard.closest(GOOGLE_SELECTORS.mainColumn.join(', ')) ??
      ratingsCard.ownerDocument?.body ??
      ratingsCard.parentElement;
    if (scope) {
      const target = findRatingsAnchorTarget(ratingsCard, scope);
      if (
        target.tagName !== 'HTML' &&
        target.tagName !== 'BODY' &&
        !target.contains(header.titleEl)
      ) {
        return { target, placement: 'before' };
      }
    }
  }

  // Fallback when no visible Ratings card exists: place after the outer block
  // header row so we never squeeze inside a horizontal flex subtitle row.
  const rawAnchor = header.subtitleEl ?? header.titleEl;
  return {
    target: findInlineAnchorTarget(rawAnchor, header.headerContainer),
    placement: 'after',
  };
}
