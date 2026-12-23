import { useEffect, useId, useState } from 'preact/hooks';
import { getMdblistWatchlistUrl } from '../../auth/config';
import { browser } from '../../shared/browser';
import { MdblistLogo } from '../../shared/MdblistLogo';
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
import type { AuthStatus, DeviceCodeState, UserSummary } from '../../shared/types';

function formatResetTime(resetAt: string): string {
  const timestamp = Date.parse(resetAt);
  if (Number.isNaN(timestamp)) {
    return resetAt;
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

function formatHandle(username: string): string {
  const cleaned = username.trim().replace(/^@+/, '');
  return cleaned.length > 0 ? `@${cleaned}` : '@user';
}

function formatDisplayName(user: UserSummary | undefined): string {
  if (user?.displayName) {
    return user.displayName;
  }
  const raw = user?.username?.trim().replace(/^@+/, '');
  if (!raw || raw === 'MDBList user') {
    return 'MDBList user';
  }
  const words = raw
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) {
    return raw;
  }
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function getInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'M';
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 1).toUpperCase();
  }
  return `${parts[0]!.charAt(0)}${parts[parts.length - 1]!.charAt(0)}`.toUpperCase();
}

function formatPlanLabel(plan: string): string {
  const trimmed = plan.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function ExternalLinkIcon() {
  return (
    <svg
      class="popup-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M9.5 2.5h4v4" />
      <path d="M13.5 2.5L7.5 8.5" />
      <path d="M12.5 9.2v3.3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3.3" />
    </svg>
  );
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
  const [avatarFailed, setAvatarFailed] = useState(false);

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

  const user = authStatus?.state === 'signed_in' ? authStatus.user : undefined;
  const avatarUrl = user?.avatarUrl;

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl]);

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

  const isPkceSupported =
    (authStatus as (AuthStatus & { pkceSupported?: boolean }) | null)
      ?.pkceSupported !== false;
  const isPkceConfigured = authStatus?.clientConfigured !== false;
  const isDeviceConfigured = authStatus?.deviceClientConfigured === true;
  const isDesktopUnconfigured =
    authStatus !== null &&
    isPkceSupported &&
    !isPkceConfigured &&
    !isDeviceConfigured;
  const isMobileDeviceUnconfigured =
    authStatus !== null && !isPkceSupported && !isDeviceConfigured;
  const showPkceButton =
    isPkceSupported && (isPkceConfigured || !isDeviceConfigured);
  const showDeviceButton = isDeviceConfigured;
  const isDevicePrimary = !isPkceSupported || !isPkceConfigured;
  const rateLimit = user?.rateLimit;
  const quotaRatio =
    rateLimit && rateLimit.limit > 0
      ? Math.max(0, Math.min(1, rateLimit.remaining / rateLimit.limit))
      : 0;
  const quotaPercent = Math.round(quotaRatio * 100);
  const isQuotaLow = Boolean(rateLimit && rateLimit.limit > 0 && quotaRatio <= 0.1);
  const displayName = formatDisplayName(user);
  const handle = user?.username ? formatHandle(user.username) : null;
  const showHandle = Boolean(handle && handle !== `@${displayName}`);

  return (
    <main class="popup">
      <header class="popup-header">
        <div class="popup-brand">
          <MdblistLogo size={20} className="popup-brand-logo" />
          <h1 class="popup-title">MDBList</h1>
        </div>
        {authStatus?.state === 'signed_in' ? (
          <span class="popup-status-pill">Connected</span>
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
          <div class="popup-card">
            <p class="popup-copy">Checking account status...</p>
          </div>
        ) : authStatus.state === 'signed_in' ? (
          <div class="popup-stack">
            <div class="popup-card account-card">
              <div class="profile-row">
                <div class="profile-avatar" aria-hidden="true">
                  {avatarUrl && !avatarFailed ? (
                    <img
                      src={avatarUrl}
                      alt=""
                      class="profile-avatar-img"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    <span>{getInitials(displayName)}</span>
                  )}
                </div>
                <div class="profile-info">
                  <p class="profile-name">{displayName}</p>
                  {showHandle ? <p class="profile-handle">{handle}</p> : null}
                </div>
                {user?.plan ? (
                  <span class="plan-badge">{formatPlanLabel(user.plan)}</span>
                ) : null}
              </div>

              <div class="quota-block">
                <div class="quota-header">
                  <span class="quota-label">Daily requests</span>
                  <span class="quota-value">
                    {rateLimit
                      ? `${rateLimit.remaining.toLocaleString()} / ${rateLimit.limit.toLocaleString()} left`
                      : 'Not loaded'}
                  </span>
                </div>
                {rateLimit && rateLimit.limit > 0 ? (
                  <div
                    class="quota-track"
                    role="progressbar"
                    aria-label="Daily API requests remaining"
                    aria-valuemin={0}
                    aria-valuemax={rateLimit.limit}
                    aria-valuenow={rateLimit.remaining}
                  >
                    <div
                      class={isQuotaLow ? 'quota-fill quota-fill-low' : 'quota-fill'}
                      style={{ width: `${quotaPercent}%` }}
                    />
                  </div>
                ) : null}
                {rateLimit?.resetAt ? (
                  <p class="quota-reset">Resets {formatResetTime(rateLimit.resetAt)}</p>
                ) : null}
              </div>
            </div>

            <div class="popup-actions">
              <a
                class="btn btn-tonal"
                href={getMdblistWatchlistUrl(user?.username)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>Open watchlist</span>
                <ExternalLinkIcon />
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
          <div class="popup-card popup-stack">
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
                <span>Open verification page</span>
                <ExternalLinkIcon />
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
          <div class="popup-card popup-stack">
            <p class="popup-copy">
              Connect your MDBList account to save movies and TV shows directly
              from Google Search.
            </p>
            <p class="popup-meta">
              Connects directly to MDBList with your own account. Requests
              watchlist and profile access.
            </p>

            {isDesktopUnconfigured ? (
              <p class="popup-alert">
                OAuth client ID is not configured in this build. Set{' '}
                <code>VITE_MDBLIST_CLIENT_ID</code> (or{' '}
                <code>VITE_MDBLIST_DEVICE_CLIENT_ID</code>) and rebuild.
              </p>
            ) : isMobileDeviceUnconfigured ? (
              <p class="popup-alert">
                Device code sign-in is required on Firefox for Android and is
                not configured in this build. Set{' '}
                <code>VITE_MDBLIST_DEVICE_CLIENT_ID</code> and rebuild.
              </p>
            ) : null}

            {showPkceButton || showDeviceButton ? (
              <div class="popup-actions">
                {showPkceButton ? (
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
                {showDeviceButton ? (
                  <button
                    type="button"
                    class={
                      isDevicePrimary ? 'btn btn-primary' : 'btn btn-secondary'
                    }
                    disabled={busyAction !== null}
                    onClick={() => void handleStartDeviceCode()}
                  >
                    {busyAction === 'device'
                      ? 'Starting device code...'
                      : 'Use device code'}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </section>

      <section class="popup-card popup-settings" aria-labelledby={settingsHeadingId}>
        <h2 id={settingsHeadingId} class="sr-only">
          Settings
        </h2>
        <div class="popup-setting-row">
          <div class="popup-setting-text">
            <label htmlFor={lazyToggleId} class="popup-setting-label">
              Check only when clicked
            </label>
            <p id={lazyDescId} class="popup-setting-desc">
              Stops automatic lookups on Google.
            </p>
          </div>
          <label class="switch">
            <input
              id={lazyToggleId}
              type="checkbox"
              class="switch-input"
              checked={settings.lazyLookup}
              disabled={savingSettings}
              aria-describedby={lazyDescId}
              onChange={(event) => {
                void handleToggleLazyLookup(
                  (event.currentTarget as HTMLInputElement).checked,
                );
              }}
            />
            <span class="switch-track" aria-hidden="true" />
          </label>
        </div>
      </section>
    </main>
  );
}
