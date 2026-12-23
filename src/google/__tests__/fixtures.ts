export const MOVIE_WITH_IMDB_SPLIT_LAYOUT = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div class="entity-title-row">
        <div data-attrid="title" role="heading" aria-level="2">Inception</div>
        <div data-attrid="subtitle">2010 · Sci-fi/Action · 2h 28m</div>
      </div>
    </div>
    <div id="search">
      <div id="rso">
        <div class="g">
          <a href="https://www.imdb.com/title/tt9999999/">Wrong organic result</a>
          <p>Some unrelated organic web snippet.</p>
        </div>
      </div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <div class="ratings-row">
        <a href="https://www.imdb.com/title/tt1375666/">8.8/10 IMDb</a>
        <a href="https://www.rottentomatoes.com/m/inception">87% Rotten Tomatoes</a>
      </div>
    </div>
    <div data-attrid="kc:/film/film:theatrical release date">
      <span class="w8qArf">Release date: </span><span>16 July 2010</span>
    </div>
    <div data-attrid="kc:/film/film:director">
      <span class="w8qArf">Director: </span><span>Christopher Nolan</span>
    </div>
    <div data-attrid="kc:/film/film:running time">
      <span class="w8qArf">Running time: </span><span>2h 28m</span>
    </div>
    <div data-attrid="kc:/film/film:box office">
      <span class="w8qArf">Box office: </span><span>836.8 million USD</span>
    </div>
    <div data-attrid="kc:/film/film:distributed by">
      <span class="w8qArf">Distributed by: </span><span>Warner Bros. Pictures</span>
    </div>
  </div>
</div>
`;

export const MOVIE_WITHOUT_IMDB_LINK = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Arrival</div>
      <div data-attrid="subtitle">Film · 2016 · Sci-fi/Thriller · 1h 56m</div>
    </div>
    <div id="search">
      <div id="rso">
        <div class="g">
          <a href="https://www.imdb.com/title/tt0000123/">Organic result link should be ignored</a>
        </div>
      </div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <div><span>7.9/10</span> <span>IMDb</span></div>
      <div><span>94%</span> <span>Rotten Tomatoes</span></div>
    </div>
    <div data-attrid="kc:/film/film:theatrical release date">
      <span class="w8qArf">Release date: </span><span>11 November 2016</span>
    </div>
    <div data-attrid="kc:/film/film:running time">
      <span class="w8qArf">Running time: </span><span>1h 56m</span>
    </div>
  </div>
</div>
`;

export const MOVIE_WITHOUT_RATINGS_CARD = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Dune: Part Two</div>
      <div data-attrid="subtitle">2024 · Sci-fi/Adventure · 2h 46m</div>
    </div>
  </div>
  <div id="rhs">
    <div id="fact-release" data-attrid="kc:/film/film:theatrical release date">
      <span class="w8qArf">Release date: </span><span>1 March 2024</span>
    </div>
    <div data-attrid="kc:/film/film:director">
      <span class="w8qArf">Director: </span><span>Denis Villeneuve</span>
    </div>
    <div data-attrid="kc:/film/film:awards">
      <span class="w8qArf">Awards: </span><span>Academy Award nominee</span>
    </div>
  </div>
</div>
`;

export const MOVIE_WITH_RELATED_IMDB_POLLUTION = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Interstellar</div>
      <div data-attrid="subtitle">2014 · Sci-fi/Drama · 2h 49m</div>
      <a href="https://www.imdb.com/name/nm0634240/">Christopher Nolan on IMDb</a>
    </div>
    <div id="search">
      <div id="rso">
        <div class="g">
          <a href="https://www.imdb.com/title/tt0816692/">Organic IMDb result for Interstellar</a>
        </div>
      </div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <div><span>8.7/10 IMDb</span></div>
    </div>
    <div data-attrid="kc:/film/film:running time">
      <span class="w8qArf">Running time: </span><span>2h 49m</span>
    </div>
    <section data-attrid="kc:/common/topic:people_also_search_for">
      <div role="heading" aria-level="3">People also search for</div>
      <a href="https://www.imdb.com/title/tt0482571/">The Prestige</a>
      <a href="https://www.imdb.com/title/tt1375666/">Inception</a>
    </section>
  </div>
</div>
`;

export const MOVIE_WITH_REDIRECT_IMDB_IN_CLASSIC_RHS = `
<div id="rcnt">
  <div id="center_col">
    <div id="search"><div id="rso"><div class="g"><a href="https://example.com">Result</a></div></div></div>
  </div>
  <div id="rhs">
    <div class="kp-header">
      <div data-attrid="title" role="heading" aria-level="2">The Matrix</div>
      <div data-attrid="subtitle">1999 · Sci-fi/Action · 2h 16m</div>
    </div>
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="/url?q=https%3A%2F%2Fwww.imdb.com%2Ftitle%2Ftt0133093%2F&sa=U">8.7/10 IMDb</a>
    </div>
    <div data-attrid="kc:/film/film:box office">
      <span class="w8qArf">Box office: </span><span>467.2 million USD</span>
    </div>
  </div>
</div>
`;

export const TV_SERIES_SPLIT_LAYOUT = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Breaking Bad</div>
      <div data-attrid="subtitle">TV series · 2008–2013 · Drama · 5 seasons</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt0903747/">9.5/10 IMDb</a>
      <a href="https://www.rottentomatoes.com/tv/breaking_bad">96% Rotten Tomatoes</a>
    </div>
    <div data-attrid="kc:/tv/tv_program:first_episode_date">
      <span class="w8qArf">First episode date: </span><span>20 January 2008</span>
    </div>
    <div data-attrid="kc:/tv/tv_program:last_episode_date">
      <span class="w8qArf">Last episode date: </span><span>29 September 2013</span>
    </div>
    <div data-attrid="kc:/tv/tv_program:number_of_episodes">
      <span class="w8qArf">No. of episodes: </span><span>62</span>
    </div>
    <div data-attrid="kc:/tv/tv_program:number_of_seasons">
      <span class="w8qArf">No. of seasons: </span><span>5</span>
    </div>
    <div data-attrid="kc:/tv/tv_program:original_network">
      <span class="w8qArf">Network: </span><span>AMC</span>
    </div>
    <div data-attrid="kc:/tv/tv_program:episode_guide">
      <span class="w8qArf">Episode guide: </span><span>62 episodes</span>
    </div>
  </div>
</div>
`;

export const TV_MINISERIES_LAYOUT = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Chernobyl</div>
      <div data-attrid="subtitle">TV mini series · 2019 · Drama/History · 1 season</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt7366338/">9.3/10 IMDb</a>
    </div>
    <div data-attrid="kc:/tv/tv_program:original_network">
      <span class="w8qArf">Network: </span><span>HBO</span>
    </div>
  </div>
</div>
`;

export const ANIME_SERIES_LAYOUT = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Attack on Titan</div>
      <div data-attrid="subtitle">Anime series · 2013–2023 · Action/Dark fantasy</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt2560140/">9.1/10 IMDb</a>
    </div>
    <div data-attrid="kc:/tv/tv_program:number_of_seasons">
      <span class="w8qArf">No. of seasons: </span><span>4</span>
    </div>
  </div>
</div>
`;

export const AMBIGUOUS_MEDIA_ANY = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Fargo</div>
      <div data-attrid="subtitle">1996 · Crime/Thriller</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt0116282/">8.1/10 IMDb</a>
    </div>
  </div>
</div>
`;

export const TV_EPISODE_SEASON_EPISODE = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Ozymandias</div>
      <div data-attrid="subtitle">Breaking Bad · Season 5, Episode 14</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt2301451/">10/10 IMDb</a>
    </div>
    <div data-attrid="kc:/tv/tv_episode:air_date">
      <span class="w8qArf">Air date: </span><span>15 September 2013</span>
    </div>
    <div data-attrid="kc:/tv/tv_episode:show">
      <span class="w8qArf">Show: </span><span>Breaking Bad</span>
    </div>
  </div>
</div>
`;

export const TV_EPISODE_SHORTHAND = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Long, Long Time</div>
      <div data-attrid="subtitle">Television episode · S01E03 · 2023</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt14500888/">8.0/10 IMDb</a>
    </div>
  </div>
</div>
`;

export const PERSON_ACTOR_PANEL = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Cillian Murphy</div>
      <div data-attrid="subtitle">Irish actor</div>
      <a href="https://www.imdb.com/name/nm0614165/">IMDb</a>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/people/person:born">
      <span class="w8qArf">Born: </span><span>25 May 1976</span>
    </div>
    <div data-attrid="kc:/people/person:spouse">
      <span class="w8qArf">Spouse: </span><span>Yvonne McGuinness</span>
    </div>
    <div data-attrid="kc:/people/person:height">
      <span class="w8qArf">Height: </span><span>1.72 m</span>
    </div>
    <div data-attrid="kc:/people/person:children">
      <span class="w8qArf">Children: </span><span>2</span>
    </div>
    <section>
      <div role="heading" aria-level="3">Movies</div>
      <a href="https://www.imdb.com/title/tt15398776/">Oppenheimer</a>
    </section>
  </div>
</div>
`;

export const MUSIC_ALBUM_PANEL = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Random Access Memories</div>
      <div data-attrid="subtitle">Studio album by Daft Punk</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/music/album:artist">
      <span class="w8qArf">Artist: </span><span>Daft Punk</span>
    </div>
    <div data-attrid="kc:/music/album:release_date">
      <span class="w8qArf">Released: </span><span>17 May 2013</span>
    </div>
    <div data-attrid="kc:/music/album:label">
      <span class="w8qArf">Label: </span><span>Columbia</span>
    </div>
  </div>
</div>
`;

export const VIDEO_GAME_PANEL = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Elden Ring</div>
      <div data-attrid="subtitle">2022 · Video game</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.metacritic.com/game/elden-ring">96% Metacritic</a>
    </div>
    <div data-attrid="kc:/cvg/computer_videogame:platforms">
      <span class="w8qArf">Platforms: </span><span>PlayStation 5, PC, Xbox Series X</span>
    </div>
    <div data-attrid="kc:/cvg/computer_videogame:developer">
      <span class="w8qArf">Developer: </span><span>FromSoftware</span>
    </div>
  </div>
</div>
`;

export const BOOK_NOVEL_PANEL = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Dune</div>
      <div data-attrid="subtitle">1965 · Novel by Frank Herbert</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/book/written_work:author">
      <span class="w8qArf">Author: </span><span>Frank Herbert</span>
    </div>
    <div data-attrid="kc:/book/written_work:isbn">
      <span class="w8qArf">ISBN: </span><span>978-0441172719</span>
    </div>
    <div data-attrid="kc:/book/written_work:page_count">
      <span class="w8qArf">Page count: </span><span>688</span>
    </div>
  </div>
</div>
`;

export const GENERAL_WEB_SEARCH = `
<div id="rcnt">
  <div id="center_col">
    <div id="search">
      <div id="rso">
        <div class="g">
          <h3><a href="https://www.imdb.com/title/tt0111161/">The Shawshank Redemption (1994) - IMDb</a></h3>
          <p>Two imprisoned men bond over a number of years.</p>
        </div>
        <div class="g">
          <h3><a href="https://www.rottentomatoes.com/m/shawshank_redemption">The Shawshank Redemption - Rotten Tomatoes</a></h3>
        </div>
      </div>
    </div>
  </div>
</div>
`;

export const NARROW_VIEWPORT_NO_RHS = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Parasite</div>
      <div id="entity-subtitle" data-attrid="subtitle">2019 · Thriller/Comedy · 2h 12m</div>
      <a href="https://www.imdb.com/title/tt6751668/">8.5/10 IMDb</a>
    </div>
    <div id="search">
      <div id="rso"><div class="g"><a href="https://example.com">Web result</a></div></div>
    </div>
  </div>
</div>
`;

export const COLLAPSED_HIDDEN_RHS = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Spirited Away</div>
      <div id="entity-subtitle" data-attrid="subtitle">2001 · Animated film · 2h 5m</div>
    </div>
  </div>
  <div id="rhs" style="display: none;">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews">
      <a href="https://www.imdb.com/title/tt0245429/">8.6/10 IMDb</a>
    </div>
  </div>
</div>
`;

export const LOCALIZED_SPANISH_MOVIE = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Origen</div>
      <div data-attrid="subtitle">Película · 2010 · 2h 28m</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt1375666/">8.8/10 IMDb</a>
    </div>
  </div>
</div>
`;

export const LOCALIZED_GERMAN_SHOW = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Dark</div>
      <div data-attrid="subtitle">Fernsehserie · 2017–2020 · 3 seasons</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
      <div role="heading" aria-level="3">Ratings</div>
      <a href="https://www.imdb.com/title/tt5753856/">8.7/10 IMDb</a>
    </div>
  </div>
</div>
`;

export const MOVIE_WITH_AWARDS_NO_ATTRID = `
<div id="rcnt">
  <div id="center_col">
    <div class="entity-header-bar">
      <div data-attrid="title" role="heading" aria-level="2">Everything Everywhere All at Once</div>
      <div data-attrid="subtitle">2022 · Sci-fi/Comedy · 2h 19m</div>
    </div>
  </div>
  <div id="rhs">
    <div data-attrid="custom-awards">
      <span class="w8qArf">Awards: </span><span>Academy Award for Best Picture</span>
    </div>
    <div data-attrid="custom-director">
      <span class="w8qArf">Director: </span><span>Daniel Kwan</span>
    </div>
  </div>
</div>
`;

// --- Mobile Google Search fixtures (compact #cnt/#main layouts, no #rhs) ---

export const MOBILE_MOVIE_WITH_IMDB_AND_RATINGS = `
<div id="cnt">
  <div id="main" role="main">
    <div class="mobile-kp" style="max-width: 390px;">
      <div id="mobile-entity-header" class="mobile-header">
        <div data-attrid="title" role="heading" aria-level="2">Inception</div>
        <div data-attrid="subtitle">2010 · Sci-fi/Action · 2h 28m</div>
        <div class="mobile-action-carousel" data-carousel="true" style="display: flex; overflow-x: auto; gap: 8px;">
          <a href="https://www.imdb.com/title/tt8888888/">Related chip</a>
          <button type="button">Overview</button>
          <button type="button">Cast</button>
        </div>
      </div>
      <div id="mobile-ratings-card" data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
        <div role="heading" aria-level="3">Ratings</div>
        <a href="https://www.imdb.com/title/tt1375666/">8.8/10 IMDb</a>
        <a href="https://www.rottentomatoes.com/m/inception">87% Rotten Tomatoes</a>
      </div>
      <section data-attrid="kc:/common/topic:people_also_search_for">
        <div role="heading" aria-level="3">People also search for</div>
        <a href="https://www.imdb.com/title/tt0816692/">Interstellar</a>
      </section>
      <div id="search">
        <div id="rso">
          <div class="g">
            <a href="https://www.imdb.com/title/tt9999999/">Unrelated organic result</a>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
`;

export const MOBILE_MOVIE_WITHOUT_IMDB = `
<div id="cnt">
  <div id="main" role="main">
    <div class="mobile-kp" style="max-width: 390px;">
      <div id="mobile-entity-header" class="mobile-header">
        <div data-attrid="title" role="heading" aria-level="2">Arrival</div>
        <div data-attrid="subtitle">Film · 2016 · Sci-fi/Thriller · 1h 56m</div>
        <div class="mobile-action-carousel" data-carousel="true" style="display: flex; overflow-x: auto; gap: 8px;">
          <a href="https://www.imdb.com/title/tt7777777/">Carousel chip should be ignored</a>
        </div>
      </div>
      <div id="mobile-ratings-card" data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
        <div role="heading" aria-level="3">Ratings</div>
        <div><span>7.9/10</span> <span>IMDb</span></div>
        <div><span>94%</span> <span>Rotten Tomatoes</span></div>
      </div>
      <div id="search">
        <div id="rso">
          <div class="g">
            <a href="https://www.imdb.com/title/tt0000123/">Organic result link should be ignored</a>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
`;

export const MOBILE_TV_SERIES = `
<div id="cnt">
  <div id="main" role="main">
    <div class="mobile-kp" style="max-width: 390px;">
      <div id="mobile-entity-header" class="mobile-header">
        <div data-attrid="title" role="heading" aria-level="2">Chernobyl</div>
        <div data-attrid="subtitle">TV mini series · 2019 · Drama/History · 1 season</div>
      </div>
      <div id="mobile-ratings-card" data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
        <div role="heading" aria-level="3">Ratings</div>
        <a href="https://www.imdb.com/title/tt7366338/">9.3/10 IMDb</a>
      </div>
      <div data-attrid="kc:/tv/tv_program:number_of_seasons">
        <span class="w8qArf">No. of seasons: </span><span>1</span>
      </div>
      <div data-attrid="kc:/tv/tv_program:original_network">
        <span class="w8qArf">Network: </span><span>HBO</span>
      </div>
    </div>
  </div>
</div>
`;

export const MOBILE_TV_EPISODE = `
<div id="cnt">
  <div id="main" role="main">
    <div class="mobile-kp" style="max-width: 390px;">
      <div id="mobile-entity-header" class="mobile-header">
        <div data-attrid="title" role="heading" aria-level="2">Ozymandias</div>
        <div data-attrid="subtitle">Breaking Bad · Season 5, Episode 14</div>
      </div>
      <div id="mobile-ratings-card" data-attrid="kc:/collection/knowledge_panels/has_reviewable_topic:reviews" class="ratings-card">
        <div role="heading" aria-level="3">Ratings</div>
        <a href="https://www.imdb.com/title/tt2301451/">10/10 IMDb</a>
      </div>
      <div data-attrid="kc:/tv/tv_episode:air_date">
        <span class="w8qArf">Air date: </span><span>15 September 2013</span>
      </div>
      <div data-attrid="kc:/tv/tv_episode:show">
        <span class="w8qArf">Show: </span><span>Breaking Bad</span>
      </div>
    </div>
  </div>
</div>
`;

export const MOBILE_NON_MEDIA_PERSON = `
<div id="cnt">
  <div id="main" role="main">
    <div class="mobile-kp" style="max-width: 390px;">
      <div class="mobile-header">
        <div data-attrid="title" role="heading" aria-level="2">Cillian Murphy</div>
        <div data-attrid="subtitle">Irish actor</div>
        <a href="https://www.imdb.com/name/nm0614165/">IMDb</a>
      </div>
      <div data-attrid="kc:/people/person:born">
        <span class="w8qArf">Born: </span><span>25 May 1976</span>
      </div>
      <div data-attrid="kc:/people/person:spouse">
        <span class="w8qArf">Spouse: </span><span>Yvonne McGuinness</span>
      </div>
      <section data-carousel="true">
        <div role="heading" aria-level="3">Movies</div>
        <a href="https://www.imdb.com/title/tt15398776/">Oppenheimer</a>
      </section>
    </div>
  </div>
</div>
`;

export const MOBILE_NON_MEDIA_SONG = `
<div id="cnt">
  <div id="main" role="main">
    <div class="mobile-kp" style="max-width: 390px;">
      <div class="mobile-header">
        <div data-attrid="title" role="heading" aria-level="2">Get Lucky</div>
        <div data-attrid="subtitle">Song by Daft Punk</div>
      </div>
      <div data-attrid="kc:/music/recording_cluster:artist">
        <span class="w8qArf">Artist: </span><span>Daft Punk</span>
      </div>
      <div data-attrid="kc:/music/recording_cluster:album">
        <span class="w8qArf">Album: </span><span>Random Access Memories</span>
      </div>
      <div data-attrid="kc:/music/album:label">
        <span class="w8qArf">Label: </span><span>Columbia</span>
      </div>
    </div>
  </div>
</div>
`;

export const MOBILE_NARROW_FLEX_HEADER_NO_RATINGS = `
<div id="cnt">
  <div id="main" role="main">
    <div class="mobile-kp" style="max-width: 360px;">
      <div class="mobile-entity-header">
        <div data-attrid="title" role="heading" aria-level="2">Dune: Part Two</div>
        <div id="mobile-header-outer-flex" style="display: flex; align-items: center; gap: 8px;">
          <div id="mobile-subtitle-inner-flex" style="display: flex; align-items: center; gap: 4px;">
            <div id="mobile-entity-subtitle" data-attrid="subtitle">2024 · Sci-fi/Adventure · 2h 46m</div>
          </div>
          <div class="mobile-action-carousel" data-carousel="true" style="display: flex; overflow-x: auto; gap: 6px;">
            <button type="button">Overview</button>
            <button type="button">Cast</button>
            <button type="button">Watch</button>
          </div>
        </div>
      </div>
      <div id="search">
        <div id="rso">
          <div class="g">
            <a href="https://www.imdb.com/title/tt9999999/">Unrelated web result</a>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
`;

// Sanitized real mobile Google Search DOM (Firefox Android / Responsive Design Mode, 366x883):
// Google places the entire Knowledge Panel inside `#rso`, uses U+2027 `‧` in subtitles,
// renders the Ratings card without `data-attrid` or `role="heading"` (`<span jsname="BQbCV"> Ratings </span>`),
// and links to `m.imdb.com/title/tt...`.
export const MOBILE_REAL_MOVIE_INSIDE_RSO = `
<div id="cnt">
  <div id="main" role="main">
    <div id="search">
      <div id="rso">
        <div class="MjjYud">
          <div class="PZPZlf ssJ7i B5dxMb" data-attrid="title">Avengers: Doomsday</div>
          <div data-attrid="subtitle">2026 ‧ Sci-fi/Action ‧ 2h 30m</div>
        </div>
        <div class="MjjYud">
          <div class="ycw3p">
            <div data-lsid="cast_card" class="w5mTAe">
              <div class="otSzTe">
                <div role="presentation" class="XbtRGb" data-md="13">
                  <div data-attrid="VisualDigestVisualRefinementsThumbnailRow/CastOfVisualNarrativeWork">
                    <div role="button" tabindex="0"><span jsname="BQbCV">Cast</span></div>
                  </div>
                </div>
              </div>
            </div>
            <div id="real-mobile-ratings-wrapper" data-lsid="ratings_card" class="w5mTAe">
              <div class="otSzTe">
                <div role="presentation" class="XbtRGb" data-md="17">
                  <div>
                    <div class="KNggpc"><span jsname="BQbCV"> Ratings </span></div>
                    <div class="n9D8ie">
                      <div class="qEYtbe">
                        <div class="Rxi0tf">
                          <a class="twtlJ coTbne" href="https://www.rottentomatoes.com/m/avengers_doomsday">
                            <div class="np8Dce" aria-label="Avengers: Doomsday scored 39 percent on Rotten Tomatoes." role="listitem">
                              <span>Rotten Tomatoes</span> <span>39%</span>
                            </div>
                          </a>
                          <a class="twtlJ coTbne" href="https://m.imdb.com/title/tt21357150/">
                            <div class="np8Dce" aria-label="Avengers: Doomsday scored 6.7 out of 10 on IMDb." role="listitem">
                              <span>IMDb</span> <span>6.7/10</span>
                            </div>
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="MjjYud">
          <h2 class="bNg8Rb">Web results</h2>
          <div class="g">
            <a href="https://www.imdb.com/title/tt9999999/">Unrelated organic IMDb result</a>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
`;

export const MOBILE_REAL_EPISODE_INSIDE_RSO = `
<div id="cnt">
  <div id="main" role="main">
    <div id="search">
      <div id="rso">
        <div class="MjjYud">
          <div class="PZPZlf ssJ7i B5dxMb" data-attrid="title">Ozymandias</div>
          <div data-attrid="subtitle">S5 ‧ E14 ‧ TV episode</div>
        </div>
        <div class="MjjYud">
          <div class="ycw3p">
            <div data-lsid="ratings_card" class="w5mTAe">
              <div role="presentation" class="XbtRGb" data-md="17">
                <div><span jsname="BQbCV"> Ratings </span></div>
                <a href="https://m.imdb.com/title/tt2301451/"><span>IMDb</span> <span>10/10</span></a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
`;
