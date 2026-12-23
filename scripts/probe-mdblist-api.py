#!/usr/bin/env python3
"""Probe MDBList API endpoints to verify exact live JSON response shapes.

Uses Python standard library only (zero dependencies).
Reads MDBLIST_API_KEY or MDBLIST_ACCESS_TOKEN from the environment.

Usage:
  export MDBLIST_API_KEY="your_personal_api_key"
  python3 scripts/probe-mdblist-api.py
  # Full probe including /user, /sync/last_activities, /watchlist/items:
  python3 scripts/probe-mdblist-api.py --all
"""

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://api.mdblist.com"

api_key = os.environ.get("MDBLIST_API_KEY", "").strip()
bearer = os.environ.get("MDBLIST_ACCESS_TOKEN", "").strip()

if not api_key and not bearer:
    print("ERROR: Set MDBLIST_API_KEY or MDBLIST_ACCESS_TOKEN in your shell first.", file=sys.stderr)
    sys.exit(1)


def summarize(value, depth=0):
    if depth >= 4:
        return type(value).__name__
    if isinstance(value, dict):
        return {k: summarize(v, depth + 1) for k, v in list(value.items())[:30]}
    if isinstance(value, list):
        if not value:
            return []
        return [summarize(value[0], depth + 1), f"... ({len(value)} total)"]
    if isinstance(value, str) and len(value) > 120:
        return value[:117] + "..."
    return value


def fetch(label, path, params=None, raw_first_item=False):
    query = dict(params or {})
    headers = {"User-Agent": "mdblist-for-google-probe/0.2", "Accept": "application/json"}
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    else:
        query["apikey"] = api_key

    url = f"{BASE}{path}"
    if query:
        url += "?" + urllib.parse.urlencode(query)

    req = urllib.request.Request(url, headers=headers)
    print(f"\n=== {label}: GET {path} ===")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            rl = {
                h: resp.headers.get(h)
                for h in ("X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset", "X-Has-More")
                if resp.headers.get(h) is not None
            }
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
            print(f"HTTP {resp.status} | Headers: {rl}")
            if raw_first_item and isinstance(data, dict) and data.get("search"):
                print("First item verbatim:", json.dumps(data["search"][0], indent=2))
            else:
                print(json.dumps(summarize(data), indent=2))
            return data
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")[:500]
        print(f"HTTP {e.code} | Retry-After: {e.headers.get('Retry-After')} | Body: {body}")
        return None
    except Exception as e:
        print(f"ERROR: {e}")
        return None


def main():
    full = "--all" in sys.argv
    auth_mode = "OAuth Bearer" if bearer else "API Key"
    print(f"Probing MDBList API using {auth_mode}...")

    # 1. Exact movie lookup (note: /imdb/any/... returns 400; must be 'movie' or 'show')
    fetch("Movie IMDb lookup", "/imdb/movie/tt15239678/")

    # 2. Exact TV show lookup
    fetch("Show IMDb lookup", "/imdb/show/tt0903747/")

    # 3. Episode IMDb lookup as 'show' (verify whether rejected/404 or returned)
    fetch("Episode IMDb lookup as show", "/imdb/show/tt2301451/")

    # 4. /search/any first item verbatim (shows exact ids keys and whether poster exists)
    fetch("Search any (first item verbatim)", "/search/any", {"query": "the lion king", "limit": 3}, raw_first_item=True)

    if full:
        fetch("User & quota", "/user")
        fetch("Sync last activities", "/sync/last_activities")
        fetch("Watchlist IDs only", "/watchlist/items", {"extended": "ids_only", "limit": 10})

    print("\nDone! (No secrets printed.)")


if __name__ == "__main__":
    main()
