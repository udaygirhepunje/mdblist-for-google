import { describe, expect, it, vi } from 'vitest';

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: {
      sendMessage: vi.fn(),
    },
  },
}));

import {
  SHADOW_HOST_ATTRIBUTE,
  ensureShadowSmokeHost,
} from '../../entrypoints/content';
import {
  EXTENSION_HOST_PERMISSIONS,
  FIREFOX_GECKO_ID,
  GOOGLE_SEARCH_MATCH_PATTERNS,
  MDBLIST_HOST_PERMISSIONS,
} from '../googleDomains';
import { isExtensionMessage } from '../messages';

describe('extension scaffold contracts', () => {
  it('uses explicit Google Search and MDBList host permissions without <all_urls>', () => {
    expect(FIREFOX_GECKO_ID).toBe('google-to-mdblist@uday_699.addons');

    expect(EXTENSION_HOST_PERMISSIONS).not.toContain('<all_urls>');
    expect(EXTENSION_HOST_PERMISSIONS).not.toContain('*://*/*');

    for (const pattern of EXTENSION_HOST_PERMISSIONS) {
      expect(pattern).not.toContain('google.*');
    }

    expect(GOOGLE_SEARCH_MATCH_PATTERNS).toContain('https://www.google.com/search*');
    expect(GOOGLE_SEARCH_MATCH_PATTERNS).toContain('https://www.google.co.in/search*');
    expect(GOOGLE_SEARCH_MATCH_PATTERNS).toContain('https://www.google.co.uk/search*');
    expect(GOOGLE_SEARCH_MATCH_PATTERNS).toContain('https://www.google.de/search*');

    expect(MDBLIST_HOST_PERMISSIONS).toEqual([
      'https://api.mdblist.com/*',
      'https://mdblist.com/*',
    ]);

    expect(new Set(EXTENSION_HOST_PERMISSIONS).size).toBe(
      EXTENSION_HOST_PERMISSIONS.length,
    );
  });

  it('validates typed extension messages', () => {
    expect(isExtensionMessage({ type: 'PING' })).toBe(true);
    expect(isExtensionMessage({ type: 'AUTH_GET_STATUS' })).toBe(true);
    expect(isExtensionMessage({ type: 'UNKNOWN' })).toBe(false);
    expect(isExtensionMessage(null)).toBe(false);
    expect(isExtensionMessage('PING')).toBe(false);
  });

  it('mounts an isolated Shadow DOM host idempotently', () => {
    document.body.innerHTML = '';

    const first = ensureShadowSmokeHost(document);
    const second = ensureShadowSmokeHost(document);

    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(document.querySelectorAll(`[${SHADOW_HOST_ATTRIBUTE}]`)).toHaveLength(1);
    expect(first?.hasAttribute('hidden')).toBe(true);
    expect(first?.shadowRoot?.textContent).toBe('Google to MDBList ready');
    expect(document.body.textContent).toBe('');
  });
});
