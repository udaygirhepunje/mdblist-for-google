import { defineBackground } from 'wxt/utils/define-background';
import { getAuthService, toAuthErrorPayload } from '../auth';
import { browser } from '../shared/browser';
import {
  isExtensionMessage,
  type AuthDeviceCancelResult,
  type AuthDeviceStartResult,
  type AuthSignOutResult,
  type AuthStatusResult,
  type PingResponse,
} from '../shared/messages';
import type { AuthStatus, DeviceCodeState } from '../shared/types';

export default defineBackground(() => {
  const auth = getAuthService();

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
        return Promise.resolve(auth.getDeviceFlowState() as DeviceCodeState);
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
    }
  });
});
