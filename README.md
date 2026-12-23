# MDBList for Google

Unofficial cross-browser Manifest V3 extension for Chrome and Firefox that adds a watchlist and watched-history card above Google Search's Ratings card for movies and TV shows.

This is an unofficial extension and is not affiliated with, endorsed by, or sponsored by MDBList or Google.

## Features

- Detects single-entity movies, TV series, miniseries, and anime series on Google Search regional domains, while excluding individual TV episodes and non-media pages.
- Connects to your own MDBList account using OAuth Public PKCE (`S256`, no `client_secret`) with Device Code sign-in as a fallback.
- Uses a hybrid lookup strategy: exact IMDb ID (`tt...`) lookup first, falling back to title and release year search when no IMDb ID is present or when lookup returns not found.
- Provides an inline disambiguation picker with media type badges (`Movie` / `TV show`), release year, score, IMDb ID, watchlist badge, keyboard navigation, and manual search refinement.
- Tracks watchlist status with a lightweight local ID snapshot and a 24-hour metadata cache to keep API usage minimal.
- Keeps all OAuth, token storage, token refresh, and MDBList API requests inside the background worker/script, never in the content script.
- Adapts to light and dark Google themes and narrow viewports inside an isolated Shadow DOM card.
- Includes an optional "Check MDBList only when clicked" toggle in the popup for zero automatic requests while browsing Google.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Register a Public PKCE application at [mdblist.com/developer](https://mdblist.com/developer). No `client_secret` is used by this extension.

3. Configure `VITE_MDBLIST_CLIENT_ID` before building or running dev mode. Create a `.env` file in the repository root (already gitignored):

   ```bash
   VITE_MDBLIST_CLIENT_ID=your_client_id_here
   ```

   **Redirect URI note:** Public PKCE uses `browser.identity.getRedirectURL("callback")`, which resolves to `https://<extension-id>.chromiumapp.org/callback` in Chrome and `https://<id>.extensions.allizom.org/callback` in Firefox. MDBList accepts both redirect URIs on a single Public PKCE app.

   **Optional Device Code fallback:** MDBList requires a separate **Device Code App** for Device Code sign-in. To show the **Use device code** button in the popup, also set:

   ```bash
   VITE_MDBLIST_DEVICE_CLIENT_ID=your_device_client_id_here
   ```

   When `VITE_MDBLIST_DEVICE_CLIENT_ID` is not set, the **Use device code** button is hidden.

## Development and testing

```bash
npm run dev           # Start Chrome dev build with WXT
npm run dev:firefox   # Start Firefox MV3 dev build with WXT
npm test              # Run Vitest unit and contract tests
npm run typecheck     # Run TypeScript type checking
npm run build         # Build Chrome MV3 output (.output/chrome-mv3)
npm run build:firefox # Build Firefox MV3 output (.output/firefox-mv3)
npm run zip           # Package Chrome zip archive into .output/
npm run zip:firefox   # Package Firefox MV3 zip archive into .output/
npm run package       # Build both Chrome and Firefox zip archives
```

## Load locally

### Chrome

1. Run `npm run build`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `.output/chrome-mv3`.

### Firefox

1. Run `npm run build:firefox`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...** and select `.output/firefox-mv3/manifest.json`.

### Firefox for Android

Firefox for Android requires version `142.0` or later. Because `identity.launchWebAuthFlow()` is unavailable on Android, set `VITE_MDBLIST_DEVICE_CLIENT_ID` before building so the popup uses Device Code sign-in.

1. Run `npm run zip:firefox` to generate `.output/mdblist-for-google-*-firefox.zip`.
2. In Firefox Nightly for Android, open Settings, enable the Debug Menu, choose **Install add-on from file**, and select the zip package. Or run `web-ext run --target=firefox-android` against `.output/firefox-mv3`.

## Documentation

- [Privacy policy](PRIVACY.md)
- [Manual verification checklist](docs/manual-verification.md)

## License

Licensed under the [Apache License 2.0 with the Commons Clause License Condition v1.0](LICENSE). You may use, modify, and share this extension, but you may not sell the software or use it primarily to provide a commercial product or service whose value derives from the software.
