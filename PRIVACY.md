# Privacy policy

Effective date: December 23, 2026

MDBList for Google is an unofficial browser extension for Chrome, Firefox, and Firefox for Android that lets you add movies and TV shows from Google Search to your own MDBList watchlist and watched history. It is not affiliated with, endorsed by, or sponsored by MDBList or Google.

## What stays on your device

All Google Search page detection runs locally in your browser. The extension reads the active entity header and right sidebar on Google Search result pages only to detect whether the page shows a movie or TV series and extract its title, release year, and IMDb ID if present.

Search queries, page HTML, and browsing history are never sent to any developer server.

## Direct requests to MDBList

This extension has no backend server, no proxy, no embedded developer API key, no analytics, and no tracking.

Requests to `mdblist.com` and `api.mdblist.com` go directly from the extension's background script to MDBList using your own OAuth session:

- When you sign in, the extension runs OAuth Public PKCE (or Device Code sign-in as a fallback) directly with MDBList. It never uses or ships a `client_secret`.
- When you are signed out, the extension makes zero requests to MDBList.
- When you are signed in and visit a detected movie or TV show page (or click to check when lazy lookup is enabled), the extension sends only the extracted IMDb ID or title/year directly to `api.mdblist.com`.
- Non-media pages and individual TV episode pages trigger zero MDBList requests.
- Profile and quota details are fetched from `GET /user` only when you sign in, open the extension popup, or click Refresh quota.

## Local storage

The extension stores data only in `browser.storage.local` on your device:

- OAuth access token, refresh token, and expiry timestamp (`mdblist_auth_tokens`).
- Temporary pending Device Code sign-in session (`mdblist_device_code_session`), stored only while a Device Code authorization is in progress so polling can resume if the background script suspends, and deleted immediately when sign-in completes, expires, is denied, or is canceled.
- Basic MDBList profile summary (`mdblist_user_summary`) and latest API quota snapshot (`mdblist_rate_limit`).
- Lightweight watchlist ID snapshot (`mdblist_watchlist_snapshot_v1`) containing media-type/TMDb ID pairs and the last server `watchlisted_at` timestamp, so watchlist status checks do not require extra per-page API calls.
- Lightweight watched ID snapshot (`mdblist_watched_snapshot_v1`) containing media-type/TMDb ID pairs and the last server `watched_at` timestamp, so watched status checks do not require extra per-page API calls.
- 24-hour lookup metadata cache (`mdblist_cache_lookup_v1`, up to 200 entries) to avoid repeat lookups on page reloads and navigation.
- Extension preferences (`mdblist_settings_v1`), currently the "Check MDBList only when clicked" toggle.

## Sign-out and data removal

When you click Sign out in the extension popup:

- The extension sends a best-effort revocation request to `https://api.mdblist.com/oauth/revoke_token/`.
- It deletes your stored OAuth tokens, any pending Device Code session, profile summary, quota snapshot, watchlist ID snapshot, watched ID snapshot, and 24-hour lookup cache from `browser.storage.local`.
- Your local preferences (`mdblist_settings_v1`) remain saved.

Uninstalling the extension removes all remaining data from `browser.storage.local`.

## Permissions

The extension requests only the permissions required to work:

- `identity`: Launches the browser OAuth sign-in flow (`launchWebAuthFlow`) for Public PKCE authentication on supported desktop browsers. On Firefox for Android, the extension uses Device Code sign-in instead.
- `storage`: Stores your OAuth tokens, profile/quota summary, watchlist ID snapshot, watched ID snapshot, 24-hour lookup cache, and preferences locally.
- Explicit regional Google Search match patterns (`https://www.google.<tld>/search*`): Injects the watchlist card on Google Search movie and TV series pages. The extension does not request `<all_urls>`.
- `https://api.mdblist.com/*` and `https://mdblist.com/*`: Performs OAuth sign-in, token refresh, token revocation, lookup, and watchlist requests directly against MDBList from the background script.

## Third-party services

When you connect your account, your requests to MDBList are governed by MDBList's own terms and privacy policy.

## Contact

For privacy questions or bug reports, open an issue in the [project repository](https://github.com/udaygirhepunje/mdblist-for-google/issues).
