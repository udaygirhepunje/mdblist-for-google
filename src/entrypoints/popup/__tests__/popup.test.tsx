import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sendMessageMock } = vi.hoisted(() => ({
  sendMessageMock: vi.fn(),
}));

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: {
      sendMessage: sendMessageMock,
    },
  },
}));

import { DEFAULT_SETTINGS } from '../../../shared/settings';
import type { AuthStatus, DeviceCodeState } from '../../../shared/types';
import { App } from '../App';

function flushAsync(): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, 0));
}

async function mountPopup() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  render(h(App, null), container);
  await flushAsync();
  await flushAsync();
  return container;
}

function mockInitialMessages(options: {
  authStatus: AuthStatus;
  deviceFlow?: DeviceCodeState;
  refreshResult?: { ok: true; status: AuthStatus };
}) {
  const deviceFlow = options.deviceFlow ?? { status: 'idle' as const };
  sendMessageMock.mockImplementation(async (message: { type: string }) => {
    switch (message.type) {
      case 'AUTH_GET_STATUS':
        return options.authStatus;
      case 'AUTH_DEVICE_STATUS':
        return deviceFlow;
      case 'SETTINGS_GET':
        return { ...DEFAULT_SETTINGS };
      case 'AUTH_REFRESH_ACCOUNT':
        return (
          options.refreshResult ?? {
            ok: true,
            status: options.authStatus,
          }
        );
      case 'AUTH_DEVICE_START':
        return {
          ok: true,
          deviceFlow: {
            status: 'authorizing',
            userCode: 'ABCD-1234',
            verificationUri: 'https://mdblist.com/device',
            expiresAt: Date.now() + 600_000,
            intervalSeconds: 5,
          },
        };
      default:
        return undefined;
    }
  });
}

describe('popup capability gating', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sendMessageMock.mockReset();
  });

  afterEach(() => {
    render(null, document.body);
    document.body.innerHTML = '';
  });

  it('hides PKCE sign-in and promotes device code when pkceSupported is false and device client is configured', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_out',
        clientConfigured: true,
        deviceClientConfigured: true,
        pkceSupported: false,
      },
    });

    const root = await mountPopup();
    const buttons = Array.from(root.querySelectorAll('button'));
    const pkceBtn = buttons.find((b) =>
      b.textContent?.includes('Sign in with MDBList'),
    );
    const deviceBtn = buttons.find((b) =>
      b.textContent?.includes('Use device code'),
    );

    expect(pkceBtn).toBeUndefined();
    expect(deviceBtn).toBeDefined();
    expect(deviceBtn!.className).toContain('btn-primary');
    expect(deviceBtn!.className).not.toContain('btn-secondary');

    deviceBtn!.click();
    await flushAsync();
    await flushAsync();

    expect(sendMessageMock).toHaveBeenCalledWith({ type: 'AUTH_DEVICE_START' });
  });

  it('shows a clear unconfigured message when pkceSupported is false and device client is not configured', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_out',
        clientConfigured: true,
        deviceClientConfigured: false,
        pkceSupported: false,
      },
    });

    const root = await mountPopup();
    const buttons = Array.from(root.querySelectorAll('button'));

    expect(
      buttons.find((b) => b.textContent?.includes('Sign in with MDBList')),
    ).toBeUndefined();
    expect(
      buttons.find((b) => b.textContent?.includes('Use device code')),
    ).toBeUndefined();
    expect(root.querySelector('.popup-actions')).toBeNull();

    const alertText = root.querySelector('.popup-alert')?.textContent ?? '';
    expect(alertText).toContain('Firefox for Android');
    expect(alertText).toContain('VITE_MDBLIST_DEVICE_CLIENT_ID');
  });

  it('hides PKCE sign-in and omits popup-actions when neither client ID is configured on desktop', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_out',
        clientConfigured: false,
        deviceClientConfigured: false,
        pkceSupported: true,
      },
    });

    const root = await mountPopup();
    const buttons = Array.from(root.querySelectorAll('button'));

    expect(
      buttons.find((b) => b.textContent?.includes('Sign in with MDBList')),
    ).toBeUndefined();
    expect(
      buttons.find((b) => b.textContent?.includes('Use device code')),
    ).toBeUndefined();
    expect(root.querySelector('.popup-actions')).toBeNull();

    const alertText = root.querySelector('.popup-alert')?.textContent ?? '';
    expect(alertText).toContain('VITE_MDBLIST_CLIENT_ID');
  });

  it('keeps desktop behavior when pkceSupported is true', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_out',
        clientConfigured: true,
        deviceClientConfigured: true,
        pkceSupported: true,
      },
    });

    const root = await mountPopup();
    const buttons = Array.from(root.querySelectorAll('button'));
    const pkceBtn = buttons.find((b) =>
      b.textContent?.includes('Sign in with MDBList'),
    );
    const deviceBtn = buttons.find((b) =>
      b.textContent?.includes('Use device code'),
    );

    expect(pkceBtn).toBeDefined();
    expect(pkceBtn!.className).toContain('btn-primary');
    expect(deviceBtn).toBeDefined();
    expect(deviceBtn!.className).toContain('btn-secondary');
  });

  it('keeps desktop behavior when pkceSupported is omitted', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_out',
        clientConfigured: true,
        deviceClientConfigured: true,
      },
    });

    const root = await mountPopup();
    const buttons = Array.from(root.querySelectorAll('button'));
    const pkceBtn = buttons.find((b) =>
      b.textContent?.includes('Sign in with MDBList'),
    );
    const deviceBtn = buttons.find((b) =>
      b.textContent?.includes('Use device code'),
    );

    expect(pkceBtn).toBeDefined();
    expect(pkceBtn!.className).toContain('btn-primary');
    expect(deviceBtn).toBeDefined();
    expect(deviceBtn!.className).toContain('btn-secondary');
  });
});

describe('popup device code and signed-in views', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    sendMessageMock.mockReset();
  });

  afterEach(() => {
    render(null, document.body);
    document.body.innerHTML = '';
  });

  it('renders verification code, copy button, verification link, and cancel button while authorizing', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_out',
        clientConfigured: false,
        deviceClientConfigured: true,
        pkceSupported: false,
      },
      deviceFlow: {
        status: 'authorizing',
        userCode: 'WXYZ-9876',
        verificationUri: 'https://mdblist.com/device',
        verificationUriComplete: 'https://mdblist.com/device?code=WXYZ-9876',
        expiresAt: Date.now() + 300_000,
        intervalSeconds: 5,
        message: 'Waiting for approval in your browser.',
      },
    });

    const root = await mountPopup();
    expect(root.querySelector('.device-code-value')?.textContent).toBe(
      'WXYZ-9876',
    );

    const buttons = Array.from(root.querySelectorAll('button'));
    expect(
      buttons.find((b) => b.textContent?.trim() === 'Copy'),
    ).toBeDefined();
    expect(
      buttons.find((b) => b.textContent?.trim() === 'Cancel'),
    ).toBeDefined();

    const verifyLink = root.querySelector<HTMLAnchorElement>(
      'a.btn.btn-primary',
    );
    expect(verifyLink).not.toBeNull();
    expect(verifyLink!.getAttribute('target')).toBe('_blank');
    expect(verifyLink!.getAttribute('href')).toBe(
      'https://mdblist.com/device?code=WXYZ-9876',
    );
  });

  it('renders avatar, display name, handle, plan badge, quota bar, and watchlist link when signed in', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_in',
        clientConfigured: true,
        deviceClientConfigured: true,
        pkceSupported: false,
        user: {
          username: 'alex_doe',
          displayName: 'Alex Doe',
          avatarUrl: 'https://cdn.example.com/alex.png',
          plan: 'supporter',
          rateLimit: {
            limit: 1000,
            remaining: 750,
            resetAt: '2026-12-24T00:00:00.000Z',
          },
        },
      },
    });

    const root = await mountPopup();
    const avatarImg = root.querySelector<HTMLImageElement>('.profile-avatar-img');
    expect(avatarImg).not.toBeNull();
    expect(avatarImg!.getAttribute('src')).toBe(
      'https://cdn.example.com/alex.png',
    );

    expect(root.querySelector('.profile-name')?.textContent).toBe('Alex Doe');
    expect(root.querySelector('.profile-handle')?.textContent).toBe('@alex_doe');
    expect(root.querySelector('.plan-badge')?.textContent).toBe('Supporter');

    const progress = root.querySelector('[role="progressbar"]');
    expect(progress).not.toBeNull();
    expect(progress!.getAttribute('aria-valuemin')).toBe('0');
    expect(progress!.getAttribute('aria-valuemax')).toBe('1000');
    expect(progress!.getAttribute('aria-valuenow')).toBe('750');
    expect(root.querySelector('.quota-value')?.textContent).toContain(
      '750 / 1,000 left',
    );

    const watchlistLink = root.querySelector<HTMLAnchorElement>('a.btn-tonal');
    expect(watchlistLink).not.toBeNull();
    expect(watchlistLink!.textContent).toContain('Open watchlist');
    expect(watchlistLink!.getAttribute('target')).toBe('_blank');
  });

  it('falls back to initials when avatarUrl is missing', async () => {
    mockInitialMessages({
      authStatus: {
        state: 'signed_in',
        user: {
          username: 'maya_lin',
          plan: 'free',
        },
      },
    });

    const root = await mountPopup();
    expect(root.querySelector('.profile-avatar-img')).toBeNull();
    expect(root.querySelector('.profile-avatar')?.textContent).toBe('ML');
    expect(root.querySelector('.profile-name')?.textContent).toBe('Maya Lin');
    expect(root.querySelector('.profile-handle')?.textContent).toBe('@maya_lin');
    expect(root.querySelector('.plan-badge')?.textContent).toBe('Free');
  });
});

describe('popup responsive styles and copy hygiene', () => {
  it('defines responsive mobile rules, desktop base width, and 44px touch targets in popup.css', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../popup.css'), 'utf8');

    expect(css).toContain('html {\n  background: var(--popup-bg);\n}');
    expect(css).toContain('width: 340px;');
    expect(css).toContain('max-width: 100%;');
    expect(css).toContain('@media (pointer: coarse), (max-width: 339px)');
    expect(css).toContain('max-width: 420px;');
    expect(css).toContain('@media (pointer: coarse)');
    expect(css).toContain('min-height: 44px;');
    expect(css).toContain('min-height: 40px;');
    expect(css).toContain('width: 44px;');
    expect(css).toContain('height: 24px;');
    expect(css).toContain('translateX(20px)');
    expect(css).toContain('@media (max-width: 339px)');
    expect(css).toContain('grid-template-columns: 1fr;');
    expect(css).toContain('flex-wrap: wrap;');
  });

  it('contains zero em dashes in App.tsx', () => {
    const source = readFileSync(resolve(import.meta.dirname, '../App.tsx'), 'utf8');
    expect(source).not.toContain('—');
  });
});
