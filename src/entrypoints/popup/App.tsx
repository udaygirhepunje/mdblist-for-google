import { useEffect, useState } from 'preact/hooks';
import { MDBLIST_WATCHLIST_URL } from '../../auth/config';
import { browser } from '../../shared/browser';
import type {
  AuthDeviceCancelResult,
  AuthDeviceStartResult,
  AuthSignOutResult,
  AuthStatusResult,
} from '../../shared/messages';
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
  const [busyAction, setBusyAction] = useState<
    'pkce' | 'device' | 'refresh' | 'signout' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadInitialState() {
      try {
        const [status, currentDeviceFlow] = await Promise.all([
          browser.runtime.sendMessage({
            type: 'AUTH_GET_STATUS',
          }) as Promise<AuthStatus>,
          browser.runtime.sendMessage({
            type: 'AUTH_DEVICE_STATUS',
          }) as Promise<DeviceCodeState>,
        ]);

        if (!active) {
          return;
        }

        setAuthStatus(status);
        setDeviceFlow(currentDeviceFlow);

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

        if (nextFlow.status === 'error') {
          setError(nextFlow.message);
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
      setError('Could not start sign in. Please try again.');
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
      setError('Could not start device code sign in.');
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
      setError('Could not cancel device code sign in.');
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
    } catch {
      setError('Could not sign out. Please try again.');
    } finally {
      setBusyAction(null);
    }
  }

  const isClientUnconfigured = authStatus?.clientConfigured === false;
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

      <section class="popup-body" aria-live="polite">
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
                href={MDBLIST_WATCHLIST_URL}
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
            <p class="popup-meta">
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
              This extension talks directly to MDBList with your own sign in. It
              requests watchlist and profile access.
            </p>

            {isClientUnconfigured ? (
              <p class="popup-alert">
                OAuth client ID is not configured in this build. Set{' '}
                <code>VITE_MDBLIST_CLIENT_ID</code> and rebuild.
              </p>
            ) : null}

            <div class="popup-actions">
              <button
                type="button"
                class="btn btn-primary"
                disabled={busyAction !== null || isClientUnconfigured}
                onClick={() => void handlePkceSignIn()}
              >
                {busyAction === 'pkce'
                  ? 'Signing in...'
                  : 'Sign in with MDBList'}
              </button>
              <button
                type="button"
                class="btn btn-secondary"
                disabled={busyAction !== null || isClientUnconfigured}
                onClick={() => void handleStartDeviceCode()}
              >
                {busyAction === 'device'
                  ? 'Starting device code...'
                  : 'Use device code'}
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
