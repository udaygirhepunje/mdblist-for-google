import { defineBackground } from 'wxt/utils/define-background';
import { browser } from '../shared/browser';
import {
  isExtensionMessage,
  type ExtensionResponse,
  type PingResponse,
} from '../shared/messages';
import type { AuthStatus } from '../shared/types';

export default defineBackground(() => {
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
        const status: ExtensionResponse<{ type: 'AUTH_GET_STATUS' }> = {
          state: 'signed_out',
        } satisfies AuthStatus;
        return Promise.resolve(status);
      }
    }
  });
});
