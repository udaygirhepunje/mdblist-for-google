import { defineBackground } from 'wxt/utils/define-background';
import { getAuthService, toAuthErrorPayload } from '../auth';
import {
  getLastActivitiesCache,
  getMediaCoordinator,
  getWatchedSnapshotStore,
  getWatchlistSnapshotStore,
  searchMedia,
} from '../mdblist';
import { browser } from '../shared/browser';
import {
  isExtensionMessage,
  type AuthDeviceCancelResult,
  type AuthDeviceStartResult,
  type AuthOpenPopupResult,
  type AuthSignOutResult,
  type AuthStatusResult,
  type PingResponse,
} from '../shared/messages';
import type { AuthStatus, DeviceCodeState } from '../shared/types';
import { getSettings, setSettings } from '../shared/settings';

const OPEN_POPUP_FALLBACK_MESSAGE =
  'Click the MDBList for Google icon in your browser toolbar or extensions menu to sign in.';

async function tryOpenPopup(): Promise<AuthOpenPopupResult> {
  const actionApi = browser.action as { openPopup?: () => Promise<void> } | undefined;
  if (!actionApi || typeof actionApi.openPopup !== 'function') {
    return {
      ok: false,
      fallbackMessage: OPEN_POPUP_FALLBACK_MESSAGE,
    };
  }
  try {
    await actionApi.openPopup();
    return { ok: true };
  } catch {
    return {
      ok: false,
      fallbackMessage: OPEN_POPUP_FALLBACK_MESSAGE,
    };
  }
}

export default defineBackground(() => {
  const auth = getAuthService();
  auth.onSignOut(async () => {
    getLastActivitiesCache().clear();
    await Promise.all([
      getWatchlistSnapshotStore().clear(),
      getWatchedSnapshotStore().clear(),
    ]);
  });
  const coordinator = getMediaCoordinator();
  void auth.restoreDeviceFlowState().catch(() => {
    // Best-effort resume of an active device code session after wake-up.
  });

  browser.runtime.onMessage.addListener((message: unknown) => {
    if (!isExtensionMessage(message)) {
      return undefined;
    }

    switch (message.type) {
      case 'PING': {
        const response: PingResponse = { ok: true, source: 'background' };
        return Promise.resolve(response);
      }

      case 'AUTH_GET_STATUS': {
        return auth.getStatus() as Promise<AuthStatus>;
      }

      case 'AUTH_SIGN_IN_PKCE': {
        return auth
          .signInWithPkce()
          .then((status): AuthStatusResult => ({ ok: true, status }))
          .catch((error): AuthStatusResult => ({
            ok: false,
            error: toAuthErrorPayload(error),
          }));
      }

      case 'AUTH_DEVICE_START': {
        return auth
          .startDeviceCodeFlow()
          .then((deviceFlow): AuthDeviceStartResult => ({
            ok: true,
            deviceFlow,
          }))
          .catch((error): AuthDeviceStartResult => ({
            ok: false,
            error: toAuthErrorPayload(error),
          }));
      }

      case 'AUTH_DEVICE_STATUS': {
        return auth.restoreDeviceFlowState() as Promise<DeviceCodeState>;
      }

      case 'AUTH_DEVICE_CANCEL': {
        const response: AuthDeviceCancelResult = {
          ok: true,
          deviceFlow: auth.cancelDeviceCodeFlow(),
        };
        return Promise.resolve(response);
      }

      case 'AUTH_SIGN_OUT': {
        return auth.signOut().then((status): AuthSignOutResult => ({
          ok: true,
          status,
        }));
      }

      case 'AUTH_REFRESH_ACCOUNT': {
        return auth
          .refreshAccount()
          .then((status): AuthStatusResult => ({ ok: true, status }))
          .catch(async (error): Promise<AuthStatusResult> => ({
            ok: false,
            error: toAuthErrorPayload(error),
            status: await auth.getStatus(),
          }));
      }

      case 'AUTH_OPEN_POPUP': {
        return tryOpenPopup();
      }

      case 'SETTINGS_GET': {
        return getSettings(browser.storage.local);
      }

      case 'SETTINGS_UPDATE': {
        return setSettings(browser.storage.local, message.payload);
      }

      case 'MEDIA_LOOKUP': {
        return coordinator.lookupMedia(message.payload);
      }

      case 'MEDIA_SEARCH': {
        return searchMedia(message.payload);
      }

      case 'WATCHLIST_TOGGLE': {
        return coordinator.toggleWatchlist(message.payload);
      }

      case 'WATCHED_TOGGLE': {
        return coordinator.toggleWatched(message.payload);
      }
    }
  });
});
