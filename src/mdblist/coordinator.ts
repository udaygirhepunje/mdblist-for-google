import { buildCacheKey, toCacheableLookupResult } from './cache';
import type { MdblistClient } from './client';
import { toMdblistErrorPayload } from './errors';
import { normalizeTitleForMatch } from './search';
import type {
  FallbackSearchHandler,
  MediaLookupCache,
  MediaLookupInput,
  MediaLookupResult,
  WatchlistMembershipStore,
  WatchlistToggleInput,
  WatchlistToggleResult,
} from './types';

export interface MediaCoordinatorOptions {
  isSignedIn: () => Promise<boolean>;
  client: MdblistClient;
  watchlistStore?: WatchlistMembershipStore;
  cache?: MediaLookupCache;
  fallbackSearch?: FallbackSearchHandler;
}

export interface MediaCoordinator {
  lookupMedia(input: MediaLookupInput): Promise<MediaLookupResult>;
  toggleWatchlist(input: WatchlistToggleInput): Promise<WatchlistToggleResult>;
}

function buildImdbCacheKey(input: MediaLookupInput, imdbId: string): string {
  return buildCacheKey(['imdb', input.mediaTypeHint, imdbId]);
}

function buildSearchCacheKey(input: MediaLookupInput): string {
  const normalizedTitle = normalizeTitleForMatch(input.title);
  const yearPart =
    input.year !== undefined && Number.isFinite(input.year)
      ? String(Math.trunc(input.year))
      : 'any';
  return buildCacheKey(['search', normalizedTitle, yearPart]);
}

export function createMediaCoordinator(
  options: MediaCoordinatorOptions,
): MediaCoordinator {
  const { isSignedIn, client, watchlistStore, cache, fallbackSearch } = options;
  const inFlightLookups = new Map<string, Promise<MediaLookupResult>>();

  async function applyWatchlistMembership(
    result: MediaLookupResult,
  ): Promise<MediaLookupResult> {
    if (!watchlistStore) {
      return result;
    }
    if (result.status === 'resolved') {
      const inWatchlist = await watchlistStore.hasItem(result.candidate);
      return {
        ...result,
        inWatchlist,
        candidate: {
          ...result.candidate,
          inWatchlist,
        },
      };
    }
    if (result.status === 'ambiguous') {
      const candidates = await Promise.all(
        result.candidates.map(async (candidate) => ({
          ...candidate,
          inWatchlist: await watchlistStore.hasItem(candidate),
        })),
      );
      return {
        ...result,
        candidates,
      };
    }
    return result;
  }

  async function writeCacheIfCacheable(
    cacheKey: string,
    result: MediaLookupResult,
  ): Promise<void> {
    if (!cache) {
      return;
    }
    const cacheable = toCacheableLookupResult(result);
    if (!cacheable) {
      return;
    }
    await cache.set(cacheKey, cacheable);
  }

  async function runDeduplicatedLookup(
    cacheKey: string,
    runner: () => Promise<MediaLookupResult>,
  ): Promise<MediaLookupResult> {
    const existing = inFlightLookups.get(cacheKey);
    if (existing) {
      return existing;
    }

    const promise = runner()
      .catch((error): MediaLookupResult => ({
        status: 'error',
        error: toMdblistErrorPayload(error),
      }))
      .finally(() => {
        inFlightLookups.delete(cacheKey);
      });

    inFlightLookups.set(cacheKey, promise);
    return promise;
  }

  async function performImdbLookup(
    input: MediaLookupInput,
    imdbId: string,
    cacheKey: string,
  ): Promise<MediaLookupResult> {
    if (cache) {
      const cached = await cache.get(cacheKey);
      if (cached) {
        return applyWatchlistMembership(cached);
      }
    }

    const outcome = await client.lookupByImdbId(imdbId, input.mediaTypeHint);

    if (outcome.status === 'unsupported_episode') {
      const unsupported: MediaLookupResult = {
        status: 'unsupported_episode',
        reason: outcome.reason,
      };
      await writeCacheIfCacheable(cacheKey, unsupported);
      return unsupported;
    }

    if (outcome.status === 'not_found') {
      const fallbackResult: MediaLookupResult = fallbackSearch
        ? await fallbackSearch(input)
        : {
            status: 'not_found',
            query: input.title,
            ...(input.year !== undefined ? { year: input.year } : {}),
          };
      const hydrated = await applyWatchlistMembership(fallbackResult);
      await writeCacheIfCacheable(cacheKey, hydrated);
      return hydrated;
    }

    const result = await applyWatchlistMembership({
      status: 'resolved',
      candidate: outcome.candidate,
      inWatchlist: false,
      source: outcome.source,
    });

    await writeCacheIfCacheable(cacheKey, result);
    return result;
  }

  async function performFallbackLookup(
    input: MediaLookupInput,
    cacheKey: string,
  ): Promise<MediaLookupResult> {
    if (cache) {
      const cached = await cache.get(cacheKey);
      if (cached) {
        return applyWatchlistMembership(cached);
      }
    }

    const fallbackResult = await fallbackSearch!(input);
    const hydrated = await applyWatchlistMembership(fallbackResult);
    await writeCacheIfCacheable(cacheKey, hydrated);
    return hydrated;
  }

  async function lookupMedia(input: MediaLookupInput): Promise<MediaLookupResult> {
    const signedIn = await isSignedIn();
    if (!signedIn) {
      return { status: 'unauthenticated' };
    }

    const imdbId = input.imdbId?.trim().toLowerCase();
    if (!imdbId) {
      if (fallbackSearch) {
        const searchCacheKey = buildSearchCacheKey(input);
        return runDeduplicatedLookup(searchCacheKey, () =>
          performFallbackLookup(input, searchCacheKey),
        );
      }
      return {
        status: 'needs_search',
        query: input.title,
        ...(input.year !== undefined ? { year: input.year } : {}),
      };
    }

    const cacheKey = buildImdbCacheKey(input, imdbId);
    return runDeduplicatedLookup(cacheKey, () =>
      performImdbLookup(input, imdbId, cacheKey),
    );
  }

  async function toggleWatchlist(
    input: WatchlistToggleInput,
  ): Promise<WatchlistToggleResult> {
    const signedIn = await isSignedIn();
    if (!signedIn) {
      return {
        ok: false,
        error: {
          kind: 'unauthorized',
          message: 'Sign in to MDBList to update your watchlist.',
        },
      };
    }

    try {
      await client.updateWatchlist(input.action, input.candidate);
      const inWatchlist = input.action === 'add';
      if (watchlistStore?.setItem) {
        await watchlistStore.setItem(input.candidate, inWatchlist);
      }
      return {
        ok: true,
        action: input.action,
        inWatchlist,
        candidate: {
          ...input.candidate,
          inWatchlist,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: toMdblistErrorPayload(error),
      };
    }
  }

  return {
    lookupMedia,
    toggleWatchlist,
  };
}
