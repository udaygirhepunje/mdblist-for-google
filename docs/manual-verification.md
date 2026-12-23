# Manual verification checklist

Automated tests verify DOM fixture detection, OAuth/token flows, API normalization, caching, snapshot syncing, UI accessibility, and packaging invariants. Use this checklist to verify the built extension in live browsers.

Checks marked **(Live)** require a real browser, live Google Search, and a built extension configured with a registered MDBList Public PKCE app (`VITE_MDBLIST_CLIENT_ID`).

## Build and install

- [x] Run `npx wxt prepare && npm test && npm run typecheck && npm run build && npm run build:firefox && npm run package`.
- [x] Chrome unpacked load: open `chrome://extensions`, enable Developer mode, load `.output/chrome-mv3`, and confirm the icon and popup load with zero manifest errors.
- [X] Firefox temporary load: open `about:debugging#/runtime/this-firefox`, load `.output/firefox-mv3/manifest.json`, and confirm the icon and popup load with zero manifest warnings or errors.
- [X] Package inspection: confirm `.output/` contains Chrome and Firefox zip archives with icons and manifests intact and no `.env`, `node_modules/`, or `.scratch/` files inside.

## Authentication and account popup (Live)

- [X] Signed-out popup explains that the extension connects directly to MDBList and requests watchlist and profile access.
- [x] Click **Sign in with MDBList** (Public PKCE) and confirm sign-in completes, or confirm why if MDBList rejects the extension redirect URI.
- [x] Optional (when built with `VITE_MDBLIST_DEVICE_CLIENT_ID`): click **Use device code**, open the verification URL, approve the displayed code, and confirm polling transitions to signed in. Confirm the button stays hidden when `VITE_MDBLIST_DEVICE_CLIENT_ID` is unset.
- [x] Signed-in popup shows account username, plan (if returned), daily quota (`remaining / limit`), and reset time.
- [ ] Click **Refresh quota** and confirm quota updates cleanly.
- [x] Click **Sign out** and confirm the popup returns to signed-out state, tokens and cached watchlist data are cleared, and Google Search cards show **Sign in to MDBList**.

## Google Search detection and exclusions (Live)

- [x] Movie with IMDb ID (for example, a well-known film): card appears above the Ratings card and resolves accurately with 1 lookup call.
- [ ] Movie without an IMDb link in the header or Ratings card: falls back to title/year search and resolves or opens disambiguation.
- [x] TV series or miniseries: card appears above the Ratings card with `TV show` badge when resolved.
- [x] Anime series: card appears and resolves to the series rather than an individual episode.
- [x] Individual TV episode (for example, a search for a specific episode title or `S1 E1`): **no** card is injected and zero MDBList calls are made.
- [x] Non-media searches (actor/person, album/song, video game, book, general web query with IMDb links in organic results): **no** card is injected and zero MDBList calls are made.
- [x] Dynamic navigation between queries (movie -> non-media -> TV show -> same movie): stale card is removed when leaving media pages and at most one card appears per page.
- [ ] Regional Google domains (for example, `www.google.com` and `www.google.co.uk` or `www.google.co.in`): detection and injection work consistently.

## Disambiguation and manual search (Live)

- [x] Ambiguous title (for example, a movie with a remake or same-named TV show): card shows **Choose match (N)**.
- [x] Picker rows display title, year, `Movie` or `TV show` badge, score/IMDb ID when available, and saved indicator for titles already on the watchlist.
- [x] Picker keyboard navigation works (`ArrowUp`, `ArrowDown`, `Enter`, and `Escape` closes and restores focus).
- [x] Clicking outside the picker closes it without modifying the watchlist.
- [x] Single match card shows **Wrong match?** and opens the picker to switch matches.
- [ ] Unmatched title shows **Not found on MDBList.** with **Search MDBList** opening the picker for manual query refinement.

## Watchlist actions and persistence (Live)

- [x] Click **Add to watchlist**: shows saving state, then switches to **In watchlist**.
- [x] Reload the Google Search page: card still shows **In watchlist** from the local snapshot and lookup cache (no duplicate add needed).
- [x] Open the MDBList watchlist link from the popup and confirm the title is present on MDBList.
- [x] Click **In watchlist** to remove the title: switches back to **Add to watchlist** and stays removed on reload.

## Appearance, layout, and quota protection (Live)

- [x] Light mode and dark mode Google Search themes maintain readable contrast and match surrounding card spacing.
- [ ] Narrow viewport (sidebar collapsed inline): card mounts cleanly beneath the entity header without overlapping Google controls.
- [x] Enable **Check MDBList only when clicked** in the popup: reload a movie page and verify zero automatic MDBList API calls occur in the background network log until the card button is clicked.
- [ ] Rate limit (`429`) handling: confirm the card surfaces a clear error message distinguishing daily limit from 5-minute limit without looping retries.

## Firefox for Android (Live)

- [ ] Install/sideload `.output/mdblist-for-google-*-firefox.zip` in Firefox Nightly for Android (Debug Menu > Install add-on from file) or launch with `web-ext run --target=firefox-android`, and confirm the extension loads with zero manifest errors on version `142.0` or later.
- [ ] Open the extension popup signed out and verify **Use device code** is the primary button (with no Public PKCE button). Complete Device Code sign-in by switching tabs to approve on MDBList, then return to confirm the session survives background suspension and finishes signing in.
- [ ] Search for a movie: confirm the card mounts cleanly with touch-friendly spacing and resolves accurately.
- [ ] Search for a TV series or miniseries: confirm the card mounts cleanly with the `TV show` badge.
- [ ] Search for an individual TV episode: confirm no card is injected and zero MDBList API calls are made.
- [ ] Tap **Add to watchlist** and **Mark watched** (and toggle both off): confirm active states update and persist after reloading the page without sticky hover label flips.
- [ ] Open the disambiguation picker on an ambiguous title or via **Wrong match?**: confirm it wraps and scrolls inside the viewport without horizontal overflow and closes cleanly on outside tap.
- [ ] Verify both dark and light Google themes keep readable contrast and match surrounding card colors.
- [ ] Enable **Check MDBList only when clicked** in the popup, reload a movie search page, and confirm zero automatic MDBList API calls run until you tap the card button.
- [ ] Tap **Sign out** in the popup and confirm tokens, pending device-code state, and cached watchlist data are cleared.
