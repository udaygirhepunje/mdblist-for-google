import { defineContentScript } from 'wxt/utils/define-content-script';
import {
  SHADOW_HOST_ATTRIBUTE,
  startGoogleMediaObserver,
} from '../google';
import { GOOGLE_SEARCH_MATCH_PATTERNS } from '../shared/googleDomains';

export { SHADOW_HOST_ATTRIBUTE };

/**
 * Retained for scaffold contract tests (`src/shared/__tests__/scaffold.test.ts`).
 * Production `main()` uses `startGoogleMediaObserver` from `src/google`.
 */
export function ensureShadowSmokeHost(root: ParentNode = document): HTMLElement | null {
  const existing = root.querySelector<HTMLElement>(`[${SHADOW_HOST_ATTRIBUTE}]`);
  if (existing) {
    return existing;
  }

  const host = document.createElement('div');
  host.setAttribute(SHADOW_HOST_ATTRIBUTE, 'true');
  host.setAttribute('hidden', '');

  const shadow = host.attachShadow({ mode: 'open' });
  const marker = document.createElement('span');
  marker.textContent = 'Google to MDBList ready';
  shadow.appendChild(marker);

  const parent: Element | null =
    root.nodeType === 9
      ? (root as Document).body
      : root.nodeType === 1
        ? (root as Element)
        : null;
  if (!parent) {
    return null;
  }

  parent.appendChild(host);
  return host;
}

export default defineContentScript({
  matches: [...GOOGLE_SEARCH_MATCH_PATTERNS],
  runAt: 'document_idle',
  main(ctx) {
    const controller = startGoogleMediaObserver({
      doc: document,
      win: window,
    });
    ctx.onInvalidated(() => {
      controller.stop();
    });
  },
});
