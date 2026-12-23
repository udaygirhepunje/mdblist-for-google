import { useEffect, useId, useState } from 'preact/hooks';
import { getMdblistWatchlistUrl } from '../../auth/config';
import { browser } from '../../shared/browser';
import type {
  AuthDeviceCancelResult,
  AuthDeviceStartResult,
  AuthSignOutResult,
  AuthStatusResult,
} from '../../shared/messages';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type ExtensionSettings,
} from '../../shared/settings';
import type { AuthStatus, DeviceCodeState } from '../../shared/types';

function formatResetTime(resetAt: string): string {
  const timestamp = Date.parse(resetAt);
  if (Number.isNaN(timestamp)) {
    return resetAt;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(timestamp));
}

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [deviceFlow, setDeviceFlow] = useState<DeviceCodeState>({ status: 'idle' });
  const [settings, setSettings] = useState<ExtensionSettings>({ ...DEFAULT_SETTINGS });
  const [savingSettings, setSavingSettings] = useState(false);
  const [busyAction, setBusyAction] = useState<
    'pkce' | 'device' | 'refresh' | 'signout' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const lazyToggleId = useId();
  const lazyDescId = useId();
  const settingsHeadingId = useId();

  useEffect(() => {
    let active = true;

    async function loadInitialState() {
      try {
        const [status, currentDeviceFlow, currentSettings] = await Promise.all([
          browser.runtime.sendMessage({
            type: 'AUTH_GET_STATUS',
          }) as Promise<AuthStatus>,
          browser.runtime.sendMessage({
            type: 'AUTH_DEVICE_STATUS',
          }) as Promise<DeviceCodeState>,
          browser.runtime.sendMessage({
            type: 'SETTINGS_GET',
          }) as Promise<ExtensionSettings | undefined>,
        ]);

        if (!active) {
          return;
        }

        setAuthStatus(status);
        setDeviceFlow(currentDeviceFlow);
        setSettings(normalizeSettings(currentSettings));

        if (currentDeviceFlow.status === 'error') {
          setError(currentDeviceFlow.message);
        }

        // Refresh account and daily quota only when the popup opens while signed in.
        if (status.state === 'signed_in') {
          const refreshed = (await browser.runtime.sendMessage({
            type: 'AUTH_REFRESH_ACCOUNT',
          })) as AuthStatusResult;

          if (!active) {
            return;
          }

          if (refreshed.status) {
            setAuthStatus(refreshed.status);
          }
          if (!refreshed.ok) {
            setError(refreshed.error.message);
          }
        }
      } catch {
        if (!active) {
          return;
        }
        setError('Could not read account status.');
      }
    }

    void loadInitialState();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (deviceFlow.status !== 'authorizing') {
      return undefined;
    }

    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const nextFlow = (await browser.runtime.sendMessage({
          type: 'AUTH_DEVICE_STATUS',
        })) as DeviceCodeState;

        if (!active) {
          return;
        }

        setDeviceFlow(nextFlow);

        if (nextFlow.status === 'authorizing') {
          setStatusMessage(
            nextFlow.message ?? 'Waiting for approval in your browser.',
          );
          return;
        }

        if (nextFlow.status === 'error') {
          setError(nextFlow.message);
          setStatusMessage('');
          return;
        }

        if (nextFlow.status === 'idle') {
          const status = (await browser.runtime.sendMessage({
            type: 'AUTH_GET_STATUS',
          })) as AuthStatus;
          if (active) {
            setAuthStatus(status);
            if (status.state === 'signed_in') {
              setError(null);
              setStatusMessage('Signed in to MDBList.');
            }
          }
        }
      } catch {
        // Leave current device code visible if a single status check fails.
      }
    }, 1500);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [deviceFlow.status]);

  async function handlePkceSignIn() {
    setError(null);
    setBusyAction('pkce');
    try {
      const result = (await browser.runtime.sendMessage({
        type: 'AUTH_SIGN_IN_PKCE',
      })) as AuthStatusResult;

      if (result.ok) {
        setAuthStatus(result.status);
        setDeviceFlow({ status: 'idle' });
      } else {
        setError(result.error.message);
      }
    } catch {
      setError('Could not start sign-in. Try again.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStartDeviceCode() {
    setError(null);
    setCopiedCode(false);
    setBusyAction('device');
    try {
      const result = (await browser.runtime.sendMessage({
        type: 'AUTH_DEVICE_START',
      })) as AuthDeviceStartResult;

      if (result.ok) {
        setDeviceFlow(result.deviceFlow);
      } else {
        setError(result.error.message);
      }
    } catch {
      setError('Could not start device code sign-in.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCancelDeviceCode() {
    setBusyAction('device');
    try {
      const result = (await browser.runtime.sendMessage({
        type: 'AUTH_DEVICE_CANCEL',
      })) as AuthDeviceCancelResult;
      setDeviceFlow(result.deviceFlow);
      setError(null);
    } catch {
      setError('Could not cancel device code sign-in.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyCode(userCode: string) {
    try {
      await navigator.clipboard.writeText(userCode);
      setCopiedCode(true);
    } catch {
      setCopiedCode(false);
    }
  }

  async function handleRefreshAccount() {
    setError(null);
    setBusyAction('refresh');
    try {
      const result = (await browser.runtime.sendMessage({
        type: 'AUTH_REFRESH_ACCOUNT',
      })) as AuthStatusResult;

      if (result.status) {
        setAuthStatus(result.status);
      }
      if (!result.ok) {
        setError(result.error.message);
      }
    } catch {
      setError('Could not refresh account details.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSignOut() {
    setError(null);
    setBusyAction('signout');
    try {
      const result = (await browser.runtime.sendMessage({
        type: 'AUTH_SIGN_OUT',
      })) as AuthSignOutResult;
      setAuthStatus(result.status);
      setDeviceFlow({ status: 'idle' });
      setStatusMessage('Signed out of MDBList.');
    } catch {
      setError('Could not sign out. Try again.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleLazyLookup(nextValue: boolean) {
    const previous = settings;
    setError(null);
    setSettings({ ...settings, lazyLookup: nextValue });
    setSavingSettings(true);
    try {
      const updated = (await browser.runtime.sendMessage({
        type: 'SETTINGS_UPDATE',
        payload: { lazyLookup: nextValue },
      })) as ExtensionSettings;
      setSettings(normalizeSettings(updated));
      setStatusMessage(
        nextValue
          ? 'Automatic lookups turned off.'
          : 'Automatic lookups turned on.',
      );
    } catch {
      setSettings(previous);
      setError('Could not save settings. Try again.');
    } finally {
      setSavingSettings(false);
    }
  }

  const isPkceConfigured = authStatus?.clientConfigured !== false;
  const isDeviceConfigured = authStatus?.deviceClientConfigured === true;
  const isAnyClientUnconfigured =
    authStatus !== null && !isPkceConfigured && !isDeviceConfigured;
  const user = authStatus?.state === 'signed_in' ? authStatus.user : undefined;
  const rateLimit = user?.rateLimit;

  return (
    <main class="popup">
      <header class="popup-header">
        <h1 class="popup-title">Google to MDBList</h1>
        {authStatus?.state === 'signed_in' ? (
          <span class="popup-badge">Connected to MDBList</span>
        ) : null}
      </header>

      <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {authStatus === null ? 'Checking account status.' : statusMessage}
      </div>

      <section
        class="popup-body"
        aria-busy={busyAction !== null || authStatus === null ? 'true' : undefined}
      >
        {error ? (
          <p class="popup-alert popup-alert-error" role="alert">
            {error}
          </p>
        ) : null}

        {authStatus === null ? (
          <p class="popup-copy">Checking account status...</p>
        ) : authStatus.state === 'signed_in' ? (
          <div class="popup-stack">
            <dl class="account-grid">
              <div class="account-row">
                <dt>Account</dt>
                <dd>{user?.username ?? 'MDBList user'}</dd>
              </div>
              {user?.plan ? (
                <div class="account-row">
                  <dt>Plan</dt>
                  <dd>{user.plan}</dd>
                </div>
              ) : null}
              <div class="account-row">
                <dt>Daily quota</dt>
                <dd>
                  {rateLimit
                    ? `${rateLimit.remaining.toLocaleString()} / ${rateLimit.limit.toLocaleString()} remaining`
                    : 'Not loaded yet'}
                </dd>
              </div>
              {rateLimit?.resetAt ? (
                <div class="account-row">
                  <dt>Resets</dt>
                  <dd>{formatResetTime(rateLimit.resetAt)}</dd>
                </div>
              ) : null}
            </dl>

            <div class="popup-actions">
              <a
                class="btn btn-primary"
                href={getMdblistWatchlistUrl(user?.username)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open watchlist
              </a>
              <div class="popup-action-row">
                <button
                  type="button"
                  class="btn btn-secondary"
                  disabled={busyAction !== null}
                  onClick={() => void handleRefreshAccount()}
                >
                  {busyAction === 'refresh' ? 'Refreshing...' : 'Refresh quota'}
                </button>
                <button
                  type="button"
                  class="btn btn-secondary"
                  disabled={busyAction !== null}
                  onClick={() => void handleSignOut()}
                >
                  {busyAction === 'signout' ? 'Signing out...' : 'Sign out'}
                </button>
              </div>
            </div>
          </div>
        ) : deviceFlow.status === 'authorizing' ? (
          <div class="popup-stack">
            <p class="popup-copy">
              Open MDBList and enter this code to connect your account.
            </p>
            <div class="device-code-box">
              <code class="device-code-value">{deviceFlow.userCode}</code>
              <button
                type="button"
                class="btn btn-inline"
                onClick={() => void handleCopyCode(deviceFlow.userCode)}
              >
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p class="popup-meta" role="status" aria-live="polite">
              {deviceFlow.message ?? 'Waiting for approval in your browser.'}
            </p>
            <div class="popup-actions">
              <a
                class="btn btn-primary"
                href={
                  deviceFlow.verificationUriComplete ?? deviceFlow.verificationUri
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                Open MDBList verification page
              </a>
              <button
                type="button"
                class="btn btn-secondary"
                disabled={busyAction !== null}
                onClick={() => void handleCancelDeviceCode()}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div class="popup-stack">
            <p class="popup-copy">
              Connect your MDBList account to add movies and TV shows directly
              from Google Search.
            </p>
            <p class="popup-meta">
              This extension talks directly to MDBList with your own account. It
              requests watchlist and profile access.
            </p>

            {isAnyClientUnconfigured ? (
              <p class="popup-alert">
                OAuth client ID is not configured in this build. Set{' '}
                <code>VITE_MDBLIST_CLIENT_ID</code> (or{' '}
                <code>VITE_MDBLIST_DEVICE_CLIENT_ID</code>) and rebuild.
              </p>
            ) : null}

            <div class="popup-actions">
              {isPkceConfigured || !isDeviceConfigured ? (
                <button
                  type="button"
                  class="btn btn-primary"
                  disabled={busyAction !== null || !isPkceConfigured}
                  onClick={() => void handlePkceSignIn()}
                >
                  {busyAction === 'pkce'
                    ? 'Signing in...'
                    : 'Sign in with MDBList'}
                </button>
              ) : null}
              {isDeviceConfigured ? (
                <button
                  type="button"
                  class={isPkceConfigured ? 'btn btn-secondary' : 'btn btn-primary'}
                  disabled={busyAction !== null}
                  onClick={() => void handleStartDeviceCode()}
                >
                  {busyAction === 'device'
                    ? 'Starting device code...'
                    : 'Use device code'}
                </button>
              ) : null}
            </div>
          </div>
        )}
      </section>

      <section class="popup-settings" aria-labelledby={settingsHeadingId}>
        <h2 id={settingsHeadingId} class="popup-section-title">
          Settings
        </h2>
        <div class="popup-setting-row">
          <input
            id={lazyToggleId}
            type="checkbox"
            class="popup-checkbox"
            checked={settings.lazyLookup}
            disabled={savingSettings}
            aria-describedby={lazyDescId}
            onChange={(event) => {
              void handleToggleLazyLookup(
                (event.currentTarget as HTMLInputElement).checked,
              );
            }}
          />
          <div class="popup-setting-text">
            <label htmlFor={lazyToggleId} class="popup-setting-label">
              Check MDBList only when clicked
            </label>
            <p id={lazyDescId} class="popup-setting-desc">
              Stops automatic lookups while browsing Google.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
