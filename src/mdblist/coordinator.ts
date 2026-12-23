import { buildCacheKey, toCacheableLookupResult } from './cache';
import type { MdblistClient } from './client';
import { toMdblistErrorPayload } from './errors';
import { normalizeTitleForMatch } from './search';
import type {
  FallbackSearchHandler,
  MediaCandidate,
  MediaLookupCache,
  MediaLookupInput,
  MediaLookupResult,
  WatchedMembershipStore,
  WatchedToggleInput,
  WatchedToggleResult,
  WatchlistMembershipStore,
  WatchlistToggleInput,
  WatchlistToggleResult,
} from './types';

export interface MediaCoordinatorOptions {
  isSignedIn: () => Promise<boolean>;
  client: MdblistClient;
  watchlistStore?: WatchlistMembershipStore;
  watchedStore?: WatchedMembershipStore;
  cache?: MediaLookupCache;
  fallbackSearch?: FallbackSearchHandler;
}

export interface MediaCoordinator {
  lookupMedia(input: MediaLookupInput): Promise<MediaLookupResult>;
  toggleWatchlist(input: WatchlistToggleInput): Promise<WatchlistToggleResult>;
  toggleWatched(input: WatchedToggleInput): Promise<WatchedToggleResult>;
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
  const { isSignedIn, client, watchlistStore, watchedStore, cache, fallbackSearch } = options;
  const inFlightLookups = new Map<string, Promise<MediaLookupResult>>();

  async function hydrateCandidate(
    candidate: MediaCandidate,
  ): Promise<MediaCandidate> {
    const [inWatchlist, watched] = await Promise.all([
      watchlistStore ? watchlistStore.hasItem(candidate) : Promise.resolve(undefined),
      watchedStore ? watchedStore.hasItem(candidate) : Promise.resolve(undefined),
    ]);
    return {
      ...candidate,
      ...(inWatchlist !== undefined ? { inWatchlist } : {}),
      ...(watched !== undefined ? { watched } : {}),
    };
  }

  async function applyMembership(
    result: MediaLookupResult,
  ): Promise<MediaLookupResult> {
    if (!watchlistStore && !watchedStore) {
      return result;
    }
    if (result.status === 'resolved') {
      const candidate = await hydrateCandidate(result.candidate);
      return {
        ...result,
        inWatchlist: watchlistStore ? Boolean(candidate.inWatchlist) : result.inWatchlist,
        candidate,
      };
    }
    if (result.status === 'ambiguous') {
      const candidates = await Promise.all(
        result.candidates.map((candidate) => hydrateCandidate(candidate)),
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
        return applyMembership(cached);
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
      const hydrated = await applyMembership(fallbackResult);
      await writeCacheIfCacheable(cacheKey, hydrated);
      return hydrated;
    }

    const result = await applyMembership({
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
        return applyMembership(cached);
      }
    }

    const fallbackResult = await fallbackSearch!(input);
    const hydrated = await applyMembership(fallbackResult);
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

  async function toggleWatched(
    input: WatchedToggleInput,
  ): Promise<WatchedToggleResult> {
    const signedIn = await isSignedIn();
    if (!signedIn) {
      return {
        ok: false,
        error: {
          kind: 'unauthorized',
          message: 'Sign in to MDBList to update your watched history.',
        },
      };
    }

    try {
      await client.updateWatched(input.action, input.candidate);
      const watched = input.action === 'mark';
      if (watchedStore?.setItem) {
        await watchedStore.setItem(input.candidate, watched);
      }
      return {
        ok: true,
        action: input.action,
        watched,
        candidate: {
          ...input.candidate,
          watched,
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
    toggleWatched,
  };
}
