import type { MdblistClient } from './client';
import { toMdblistErrorPayload } from './errors';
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

function buildImdbCacheKey(input: MediaLookupInput): string {
  return `imdb:${input.mediaTypeHint}:${(input.imdbId ?? '').trim().toLowerCase()}`;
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
      return {
        status: 'unsupported_episode',
        reason: outcome.reason,
      };
    }

    if (outcome.status === 'not_found') {
      if (fallbackSearch) {
        return fallbackSearch(input);
      }
      return {
        status: 'not_found',
        query: input.title,
        ...(input.year !== undefined ? { year: input.year } : {}),
      };
    }

    const inWatchlist = watchlistStore
      ? await watchlistStore.hasItem(outcome.candidate)
      : false;

    const result: MediaLookupResult = {
      status: 'resolved',
      candidate: {
        ...outcome.candidate,
        inWatchlist,
      },
      inWatchlist,
      source: outcome.source,
    };

    if (cache) {
      await cache.set(cacheKey, result);
    }

    return result;
  }

  async function lookupMedia(input: MediaLookupInput): Promise<MediaLookupResult> {
    const signedIn = await isSignedIn();
    if (!signedIn) {
      return { status: 'unauthenticated' };
    }

    const imdbId = input.imdbId?.trim().toLowerCase();
    if (!imdbId) {
      if (fallbackSearch) {
        try {
          return await fallbackSearch(input);
        } catch (error) {
          return {
            status: 'error',
            error: toMdblistErrorPayload(error),
          };
        }
      }
      return {
        status: 'needs_search',
        query: input.title,
        ...(input.year !== undefined ? { year: input.year } : {}),
      };
    }

    const cacheKey = buildImdbCacheKey({ ...input, imdbId });
    const existing = inFlightLookups.get(cacheKey);
    if (existing) {
      return existing;
    }

    const promise = performImdbLookup(input, imdbId, cacheKey)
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
