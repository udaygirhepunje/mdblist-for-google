# MDBList for Google

[![Firefox Add-on (AMO)](https://img.shields.io/badge/Firefox-Add--on%20(AMO)-FF7139?logo=firefoxbrowser&logoColor=white)](https://addons.mozilla.org/firefox/addon/mdblist-for-google/)
[![Download for Chrome](https://img.shields.io/badge/Chrome-Download%20ZIP-4285F4?logo=googlechrome&logoColor=white)](https://github.com/udaygirhepunje/mdblist-for-google/releases/latest)
[![License](https://img.shields.io/badge/License-Apache%202.0%20%2B%20Commons%20Clause-blue)](LICENSE)

Unofficial cross-browser Manifest V3 extension for Chrome, Firefox, and Firefox for Android that adds a watchlist and watched-history card above Google Search's Ratings card for movies and TV shows.

This is an unofficial extension and is not affiliated with, endorsed by, or sponsored by MDBList or Google.

## Features

- Detects single-entity movies, TV series, miniseries, and anime series on Google Search regional domains, while excluding individual TV episodes and non-media pages.
- Connects to your own MDBList account using OAuth Public PKCE (`S256`, no `client_secret`) on desktop and Device Code sign-in as a fallback (used automatically on Firefox for Android).
- Uses a hybrid lookup strategy: exact IMDb ID (`tt...`) lookup first, falling back to title and release year search when no IMDb ID is present or when lookup returns not found.
- Provides an inline disambiguation picker with media type badges (`Movie` / `TV show`), release year, score, IMDb ID, watchlist badge, keyboard navigation, and manual search refinement.
- Tracks watchlist and watched status with lightweight local ID snapshots and a 24-hour metadata cache to keep API usage minimal.
- Keeps all OAuth, token storage, token refresh, and MDBList API requests inside the background script, never in the content script.
- Adapts to light and dark Google themes and narrow viewports inside an isolated Shadow DOM card.
- Includes an optional "Check only when clicked" toggle in the popup for zero automatic requests while browsing Google.

## Install

### Firefox (Desktop and Android)

Install from [Firefox Add-ons (AMO)](https://addons.mozilla.org/firefox/addon/mdblist-for-google/) (currently pending review for `v0.1.0`).

- Requires Firefox Desktop `140.0+` or Firefox for Android `142.0+`.

### Chrome (local install)

This extension is not published on the Chrome Web Store. To install it manually using the pre-built release package:

1. Download [mdblist-for-google-0.1.0-chrome.zip](https://github.com/udaygirhepunje/mdblist-for-google/releases/latest/download/mdblist-for-google-0.1.0-chrome.zip) (or pick the latest release from [GitHub Releases](https://github.com/udaygirhepunje/mdblist-for-google/releases/latest)).
2. Extract the downloaded `.zip` file to a permanent folder on your computer. (Chrome loads the extension from this folder, so do not delete it after installing.)
3. Open `chrome://extensions` in Chrome.
4. Turn on **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the extracted folder (the one containing `manifest.json`).
6. Pin **MDBList for Google** to your toolbar, open the popup, and click **Use device code** to sign in with your MDBList account. (Unpacked Chrome extensions get a folder-specific extension ID, so Device Code sign-in works out of the box without redirect URI issues.)

To update later, download and extract the newer release over the same folder, then click the reload icon on the extension card in `chrome://extensions`.

## Privacy

- No backend server, no proxy, no embedded developer API key, no analytics, and no tracking.
- Requests go directly from your browser to MDBList using your own account.
- See the full [Privacy policy](PRIVACY.md) for storage keys and permissions details.

## Development

For building from source, setting up MDBList OAuth client IDs, running tests, and loading dev builds, see [Local development and build setup](docs/development.md).

## Documentation

- [Local development and build setup](docs/development.md)
- [Privacy policy](PRIVACY.md)
- [Manual verification checklist](docs/manual-verification.md)

## License

Licensed under the [Apache License 2.0 with the Commons Clause License Condition v1.0](LICENSE). You may use, modify, and share this extension, but you may not sell the software or use it primarily to provide a commercial product or service whose value derives from the software.
