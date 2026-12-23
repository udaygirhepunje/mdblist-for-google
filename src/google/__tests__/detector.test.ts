import { beforeEach, describe, expect, it } from 'vitest';
import { detectGoogleMedia, extractYearFromText, parseImdbTitleIdFromHref } from '..';
import {
  AMBIGUOUS_MEDIA_ANY,
  ANIME_SERIES_LAYOUT,
  BOOK_NOVEL_PANEL,
  COLLAPSED_HIDDEN_RHS,
  GENERAL_WEB_SEARCH,
  LOCALIZED_GERMAN_SHOW,
  LOCALIZED_SPANISH_MOVIE,
  MOBILE_MOVIE_WITHOUT_IMDB,
  MOBILE_MOVIE_WITH_IMDB_AND_RATINGS,
  MOBILE_NARROW_FLEX_HEADER_NO_RATINGS,
  MOBILE_NON_MEDIA_PERSON,
  MOBILE_NON_MEDIA_SONG,
  MOBILE_REAL_EPISODE_INSIDE_RSO,
  MOBILE_REAL_MOVIE_INSIDE_RSO,
  MOBILE_TV_EPISODE,
  MOBILE_TV_SERIES,
  MOVIE_WITHOUT_IMDB_LINK,
  MOVIE_WITHOUT_RATINGS_CARD,
  MOVIE_WITH_AWARDS_NO_ATTRID,
  MOVIE_WITH_IMDB_SPLIT_LAYOUT,
  MOVIE_WITH_REDIRECT_IMDB_IN_CLASSIC_RHS,
  MOVIE_WITH_RELATED_IMDB_POLLUTION,
  MUSIC_ALBUM_PANEL,
  NARROW_VIEWPORT_NO_RHS,
  PERSON_ACTOR_PANEL,
  TV_EPISODE_SEASON_EPISODE,
  TV_EPISODE_SHORTHAND,
  TV_MINISERIES_LAYOUT,
  TV_SERIES_SPLIT_LAYOUT,
  VIDEO_GAME_PANEL,
} from './fixtures';

describe('detectGoogleMedia', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('detects a movie in Google modern split layout with IMDb ID and anchors before Ratings in #rhs', () => {
    document.body.innerHTML = MOVIE_WITH_IMDB_SPLIT_LAYOUT;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind !== 'media') return;

    expect(result.mediaType).toBe('movie');
    expect(result.title).toBe('Inception');
    expect(result.year).toBe(2010);
    expect(result.imdbId).toBe('tt1375666');
    expect(result.mountAnchor.placement).toBe('before');
    expect(result.mountAnchor.target.classList.contains('ratings-card')).toBe(true);
  });

  it('detects a movie without a direct IMDb link and ignores organic result IMDb links', () => {
    document.body.innerHTML = MOVIE_WITHOUT_IMDB_LINK;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind !== 'media') return;

    expect(result.mediaType).toBe('movie');
    expect(result.title).toBe('Arrival');
    expect(result.year).toBe(2016);
    expect(result.imdbId).toBeUndefined();
    expect(result.mountAnchor.placement).toBe('before');
  });

  it('falls back to prepending to #rhs when no Ratings card is present', () => {
    document.body.innerHTML = MOVIE_WITHOUT_RATINGS_CARD;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind !== 'media') return;

    expect(result.mediaType).toBe('movie');
    expect(result.title).toBe('Dune: Part Two');
    expect(result.year).toBe(2024);
    expect(result.mountAnchor.placement).toBe('prepend');
    expect(result.mountAnchor.target.id).toBe('rhs');
  });

  it('does not treat a movie with an Awards row and no kc:/film attrid as a person', () => {
    document.body.innerHTML = MOVIE_WITH_AWARDS_NO_ATTRID;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind !== 'media') return;

    expect(result.mediaType).toBe('movie');
    expect(result.title).toBe('Everything Everywhere All at Once');
    expect(result.year).toBe(2022);
  });

  it('never extracts IMDb IDs from "People also search for", organic results, or imdb.com/name/ links', () => {
    document.body.innerHTML = MOVIE_WITH_RELATED_IMDB_POLLUTION;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind !== 'media') return;

    expect(result.mediaType).toBe('movie');
    expect(result.title).toBe('Interstellar');
    expect(result.year).toBe(2014);
    expect(result.imdbId).toBeUndefined();
  });

  it('detects a classic single-panel #rhs movie and unwraps Google /url?q= IMDb redirects', () => {
    document.body.innerHTML = MOVIE_WITH_REDIRECT_IMDB_IN_CLASSIC_RHS;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind !== 'media') return;

    expect(result.mediaType).toBe('movie');
    expect(result.title).toBe('The Matrix');
    expect(result.year).toBe(1999);
    expect(result.imdbId).toBe('tt0133093');
    expect(result.mountAnchor.placement).toBe('before');
  });

  it('detects TV series, miniseries, and anime series as show without tripping the episode guard', () => {
    for (const [html, expectedTitle, expectedYear, expectedImdb] of [
      [TV_SERIES_SPLIT_LAYOUT, 'Breaking Bad', 2008, 'tt0903747'],
      [TV_MINISERIES_LAYOUT, 'Chernobyl', 2019, 'tt7366338'],
      [ANIME_SERIES_LAYOUT, 'Attack on Titan', 2013, 'tt2560140'],
    ] as const) {
      document.body.innerHTML = html;
      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('media');
      if (result.kind !== 'media') continue;

      expect(result.mediaType).toBe('show');
      expect(result.title).toBe(expectedTitle);
      expect(result.year).toBe(expectedYear);
      expect(result.imdbId).toBe(expectedImdb);
      expect(result.mountAnchor.placement).toBe('before');
    }
  });

  it('falls back to mediaType "any" when a single title has a Ratings card and year/genre only', () => {
    document.body.innerHTML = AMBIGUOUS_MEDIA_ANY;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind !== 'media') return;

    expect(result.mediaType).toBe('any');
    expect(result.title).toBe('Fargo');
    expect(result.year).toBe(1996);
    expect(result.imdbId).toBe('tt0116282');
  });

  it('rejects individual TV episodes', () => {
    document.body.innerHTML = TV_EPISODE_SEASON_EPISODE;
    expect(detectGoogleMedia(document)).toEqual({
      kind: 'not_supported',
      reason: 'tv_episode',
    });

    document.body.innerHTML = TV_EPISODE_SHORTHAND;
    expect(detectGoogleMedia(document)).toEqual({
      kind: 'not_supported',
      reason: 'tv_episode',
    });
  });

  it('rejects non-media entity panels and general web searches', () => {
    const cases = [
      PERSON_ACTOR_PANEL,
      MUSIC_ALBUM_PANEL,
      VIDEO_GAME_PANEL,
      BOOK_NOVEL_PANEL,
      GENERAL_WEB_SEARCH,
    ];

    for (const html of cases) {
      document.body.innerHTML = html;
      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('not_supported');
    }
  });

  it('falls back inline after the entity subtitle when #rhs is absent or collapsed', () => {
    document.body.innerHTML = NARROW_VIEWPORT_NO_RHS;
    const narrow = detectGoogleMedia(document);
    expect(narrow.kind).toBe('media');
    if (narrow.kind === 'media') {
      expect(narrow.title).toBe('Parasite');
      expect(narrow.imdbId).toBe('tt6751668');
      expect(narrow.mountAnchor.placement).toBe('after');
      expect(narrow.mountAnchor.target.id).toBe('entity-subtitle');
    }

    document.body.innerHTML = COLLAPSED_HIDDEN_RHS;
    const hidden = detectGoogleMedia(document);
    expect(hidden.kind).toBe('media');
    if (hidden.kind === 'media') {
      expect(hidden.title).toBe('Spirited Away');
      expect(hidden.mountAnchor.placement).toBe('after');
      expect(hidden.mountAnchor.target.id).toBe('entity-subtitle');
    }
  });

  it('mounts above a visible Ratings card in the main column on narrow viewports', () => {
    document.body.innerHTML = `
      <div id="rcnt">
        <div id="center_col">
          <div class="entity-header-bar">
            <div data-attrid="title" role="heading" aria-level="2">Harry Potter and the Chamber of Secrets</div>
            <div id="subtitle-row" style="display: flex; flex-direction: row;">
              <div data-attrid="subtitle">2002 · Family/Fantasy · 2h 41m</div>
            </div>
          </div>
          <div id="where-to-watch">Where to watch</div>
          <div id="inline-ratings" data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews">
            <div>Ratings</div>
            <a href="https://www.imdb.com/title/tt0295297/">7.5/10 IMDb</a>
          </div>
        </div>
        <div id="rhs" style="display: none;"></div>
      </div>
    `;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind === 'media') {
      expect(result.title).toBe('Harry Potter and the Chamber of Secrets');
      expect(result.imdbId).toBe('tt0295297');
      expect(result.mountAnchor.placement).toBe('before');
      expect(result.mountAnchor.target.id).toBe('inline-ratings');
    }
  });

  it('walks out of horizontal flex subtitle rows for inline fallback without Ratings card', () => {
    document.body.innerHTML = `
      <div id="rcnt">
        <div id="center_col">
          <div class="entity-header-bar">
            <div data-attrid="title" role="heading" aria-level="2">Harry Potter and the Chamber of Secrets</div>
            <div id="subtitle-flex-row" style="display: flex; align-items: center;">
              <div id="entity-subtitle" data-attrid="subtitle">2002 · Family/Fantasy · 2h 41m</div>
              <button type="button">More</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const result = detectGoogleMedia(document);
    expect(result.kind).toBe('media');
    if (result.kind === 'media') {
      expect(result.mountAnchor.placement).toBe('after');
      expect(result.mountAnchor.target.id).toBe('subtitle-flex-row');
    }
  });

  it('detects localized non-English movie and show subtitles', () => {
    document.body.innerHTML = LOCALIZED_SPANISH_MOVIE;
    const es = detectGoogleMedia(document);
    expect(es.kind).toBe('media');
    if (es.kind === 'media') {
      expect(es.mediaType).toBe('movie');
      expect(es.title).toBe('Origen');
      expect(es.year).toBe(2010);
      expect(es.imdbId).toBe('tt1375666');
    }

    document.body.innerHTML = LOCALIZED_GERMAN_SHOW;
    const de = detectGoogleMedia(document);
    expect(de.kind).toBe('media');
    if (de.kind === 'media') {
      expect(de.mediaType).toBe('show');
      expect(de.title).toBe('Dark');
      expect(de.year).toBe(2017);
      expect(de.imdbId).toBe('tt5753856');
    }
  });

  it('rejects list/collection titles even if structured like a header', () => {
    document.body.innerHTML = `
      <div id="rcnt">
        <div id="center_col">
          <div data-attrid="title">Top 10 sci-fi movies</div>
          <div data-attrid="subtitle">Film list · 2024</div>
        </div>
        <div id="rhs">
          <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews">
            <a href="https://www.imdb.com/title/tt1375666/">8.8/10 IMDb</a>
          </div>
        </div>
      </div>
    `;
    expect(detectGoogleMedia(document)).toEqual({
      kind: 'not_supported',
      reason: 'list_query',
    });
  });

  describe('mobile Google Search layouts', () => {
    it('detects compact mobile movie panel, mounts above standalone Ratings card, and ignores carousel/organic IMDb links', () => {
      document.body.innerHTML = MOBILE_MOVIE_WITH_IMDB_AND_RATINGS;
      expect(document.body.textContent?.trim().length).toBeLessThan(1000);

      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('media');
      if (result.kind !== 'media') return;

      expect(result.mediaType).toBe('movie');
      expect(result.title).toBe('Inception');
      expect(result.year).toBe(2010);
      expect(result.imdbId).toBe('tt1375666');
      expect(result.mountAnchor.placement).toBe('before');
      expect(result.mountAnchor.target.id).toBe('mobile-ratings-card');
    });

    it('detects mobile movie without IMDb link and ignores carousel and organic IMDb pollution', () => {
      document.body.innerHTML = MOBILE_MOVIE_WITHOUT_IMDB;

      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('media');
      if (result.kind !== 'media') return;

      expect(result.mediaType).toBe('movie');
      expect(result.title).toBe('Arrival');
      expect(result.year).toBe(2016);
      expect(result.imdbId).toBeUndefined();
      expect(result.mountAnchor.placement).toBe('before');
      expect(result.mountAnchor.target.id).toBe('mobile-ratings-card');
    });

    it('detects mobile TV series/miniseries and mounts above standalone Ratings card', () => {
      document.body.innerHTML = MOBILE_TV_SERIES;

      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('media');
      if (result.kind !== 'media') return;

      expect(result.mediaType).toBe('show');
      expect(result.title).toBe('Chernobyl');
      expect(result.year).toBe(2019);
      expect(result.imdbId).toBe('tt7366338');
      expect(result.mountAnchor.placement).toBe('before');
      expect(result.mountAnchor.target.id).toBe('mobile-ratings-card');
    });

    it('rejects mobile individual TV episodes with tv_episode', () => {
      document.body.innerHTML = MOBILE_TV_EPISODE;
      expect(detectGoogleMedia(document)).toEqual({
        kind: 'not_supported',
        reason: 'tv_episode',
      });
    });

    it('collects sibling fact cards below ratingsCard on mobile panels without #rhs', () => {
      document.body.innerHTML = `
        <div id="cnt">
          <div id="main" role="main">
            <div class="mobile-kp">
              <div class="mobile-header">
                <div data-attrid="title" role="heading" aria-level="2">Ozymandias</div>
                <div data-attrid="subtitle">2013 · Drama</div>
              </div>
              <div id="mobile-ratings-card" data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews">
                <div role="heading" aria-level="3">Ratings</div>
                <a href="https://www.imdb.com/title/tt2301451/">10/10 IMDb</a>
              </div>
              <div data-attrid="custom-air-date">
                <span class="w8qArf">Air date: </span><span>15 September 2013</span>
              </div>
              <div data-attrid="custom-season">
                <span class="w8qArf">Season: </span><span>5</span>
              </div>
              <div data-attrid="custom-episode">
                <span class="w8qArf">Episode: </span><span>14</span>
              </div>
            </div>
            <div id="search">
              <div id="rso"><div class="g"><a href="https://example.com">Web result</a></div></div>
            </div>
          </div>
        </div>
      `;

      expect(detectGoogleMedia(document)).toEqual({
        kind: 'not_supported',
        reason: 'tv_episode',
      });

      document.body.innerHTML = `
        <div id="cnt">
          <div id="main" role="main">
            <div class="mobile-kp">
              <div class="mobile-header">
                <div data-attrid="title" role="heading" aria-level="2">Inception</div>
                <div data-attrid="subtitle">Sci-fi/Action</div>
              </div>
              <div id="mobile-ratings-card" data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews">
                <div role="heading" aria-level="3">Ratings</div>
                <a href="https://www.imdb.com/title/tt1375666/">8.8/10 IMDb</a>
              </div>
              <div data-attrid="custom-release-date">
                <span class="w8qArf">Release date: </span><span>16 July 2010</span>
              </div>
              <div data-attrid="custom-runtime">
                <span class="w8qArf">Running time: </span><span>2h 28m</span>
              </div>
            </div>
            <div id="search">
              <div id="rso"><div class="g"><a href="https://example.com">Web result</a></div></div>
            </div>
          </div>
        </div>
      `;

      const movie = detectGoogleMedia(document);
      expect(movie.kind).toBe('media');
      if (movie.kind !== 'media') return;

      expect(movie.mediaType).toBe('movie');
      expect(movie.title).toBe('Inception');
      expect(movie.year).toBe(2010);
      expect(movie.imdbId).toBe('tt1375666');
      expect(movie.mountAnchor.placement).toBe('before');
      expect(movie.mountAnchor.target.id).toBe('mobile-ratings-card');
    });

    it('rejects mobile non-media person and song panels', () => {
      document.body.innerHTML = MOBILE_NON_MEDIA_PERSON;
      expect(detectGoogleMedia(document).kind).toBe('not_supported');

      document.body.innerHTML = MOBILE_NON_MEDIA_SONG;
      expect(detectGoogleMedia(document).kind).toBe('not_supported');
    });

    it('mounts after outer horizontal flex row on narrow mobile headers without Ratings card', () => {
      document.body.innerHTML = MOBILE_NARROW_FLEX_HEADER_NO_RATINGS;

      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('media');
      if (result.kind !== 'media') return;

      expect(result.mediaType).toBe('movie');
      expect(result.title).toBe('Dune: Part Two');
      expect(result.year).toBe(2024);
      expect(result.imdbId).toBeUndefined();
      expect(result.mountAnchor.placement).toBe('after');
      expect(result.mountAnchor.target.id).toBe('mobile-header-outer-flex');
    });

    it('detects real mobile Google Search movie inside #rso with U+2027 subtitle and data-md="17" Ratings card', () => {
      document.body.innerHTML = MOBILE_REAL_MOVIE_INSIDE_RSO;

      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('media');
      if (result.kind !== 'media') return;

      expect(result.mediaType).toBe('movie');
      expect(result.title).toBe('Avengers: Doomsday');
      expect(result.year).toBe(2026);
      expect(result.imdbId).toBe('tt21357150');
      expect(result.mountAnchor.placement).toBe('before');
      // Must mount ABOVE the entire side-by-side Cast + Ratings row (`.ycw3p`), never inside it.
      expect(result.mountAnchor.target.closest('.ycw3p')).toBeNull();
      expect(
        result.mountAnchor.target.classList.contains('ycw3p') ||
          result.mountAnchor.target.querySelector('.ycw3p') !== null,
      ).toBe(true);
      expect(
        result.mountAnchor.target.querySelector('[data-lsid="cast_card"]'),
      ).not.toBeNull();
      expect(
        result.mountAnchor.target.querySelector('#real-mobile-ratings-wrapper'),
      ).not.toBeNull();
    });

    it('escapes a multi-column grid or horizontal flex row wrapping Ratings and Cast', () => {
      document.body.innerHTML = `
        <div id="cnt">
          <div id="main" role="main">
            <div id="search">
              <div id="rso">
                <div class="MjjYud">
                  <div data-attrid="title">Inception</div>
                  <div data-attrid="subtitle">2010 ‧ Sci-fi/Action ‧ 2h 28m</div>
                </div>
                <div id="ratings-cast-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                  <div data-lsid="cast_card">Cast</div>
                  <div data-lsid="ratings_card">
                    <div data-md="17">
                      <span jsname="BQbCV">Ratings</span>
                      <a href="https://m.imdb.com/title/tt1375666/">8.8/10 IMDb</a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      const result = detectGoogleMedia(document);
      expect(result.kind).toBe('media');
      if (result.kind !== 'media') return;

      expect(result.imdbId).toBe('tt1375666');
      expect(result.mountAnchor.placement).toBe('before');
      expect(result.mountAnchor.target.id).toBe('ratings-cast-grid');
    });

    it('rejects real mobile TV episode inside #rso with U+2027 separator', () => {
      document.body.innerHTML = MOBILE_REAL_EPISODE_INSIDE_RSO;

      expect(detectGoogleMedia(document)).toEqual({
        kind: 'not_supported',
        reason: 'tv_episode',
      });
    });

    it('still ignores organic .MjjYud web results containing IMDb links inside #rso', () => {
      document.body.innerHTML = `
        <div id="cnt">
          <div id="main" role="main">
            <div id="search">
              <div id="rso">
                <div class="MjjYud">
                  <div class="title">Organic Search Result</div>
                  <a href="https://m.imdb.com/title/tt9999999/">8.8/10 IMDb</a>
                  <a href="https://www.rottentomatoes.com/m/example">90% Rotten Tomatoes</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      expect(detectGoogleMedia(document).kind).toBe('not_supported');
    });
  });
});

describe('IMDb URL and year parsing helpers', () => {
  it('parses canonical IMDb title IDs and rejects non-title URLs', () => {
    expect(parseImdbTitleIdFromHref('https://www.imdb.com/title/tt1375666/')).toBe('tt1375666');
    expect(parseImdbTitleIdFromHref('https://m.imdb.com/title/TT0903747?ref_=fn_al_tt_1')).toBe('tt0903747');
    expect(parseImdbTitleIdFromHref('/url?q=https%3A%2F%2Fwww.imdb.com%2Ftitle%2Ftt0133093%2F&sa=U')).toBe('tt0133093');
    expect(parseImdbTitleIdFromHref('https://www.imdb.com/name/nm0634240/')).toBeUndefined();
    expect(parseImdbTitleIdFromHref('https://www.imdb.com/list/ls0123456/')).toBeUndefined();
    expect(parseImdbTitleIdFromHref('')).toBeUndefined();
  });

  it('extracts valid release years and range start years', () => {
    expect(extractYearFromText('2010 · Sci-fi/Action · 2h 28m')).toBe(2010);
    expect(extractYearFromText('TV series · 2008–2013 · 5 seasons')).toBe(2008);
    expect(extractYearFromText('2022– · Drama')).toBe(2022);
    expect(extractYearFromText('16 July 2010')).toBe(2010);
    expect(extractYearFromText('148 minutes')).toBeUndefined();
    expect(extractYearFromText('1400')).toBeUndefined();
  });
});
