import { useEffect, useState } from 'preact/hooks';
import { browser } from '../../shared/browser';
import type { AuthStatus } from '../../shared/types';

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    browser.runtime
      .sendMessage({ type: 'AUTH_GET_STATUS' })
      .then((response) => {
        if (!active) {
          return;
        }
        setAuthStatus(response as AuthStatus);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setError('Could not read account status.');
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main class="popup">
      <header class="popup-header">
        <h1 class="popup-title">Google to MDBList</h1>
      </header>
      <section class="popup-body" aria-live="polite">
        <p class="popup-copy">
          Connect your MDBList account to add movies and TV shows directly from
          Google Search.
        </p>
        {error ? (
          <p class="popup-status popup-status-error">{error}</p>
        ) : authStatus?.state === 'signed_in' ? (
          <p class="popup-status">
            Connected to MDBList
            {authStatus.user?.username ? ` as ${authStatus.user.username}.` : '.'}
          </p>
        ) : (
          <p class="popup-status">Not signed in yet.</p>
        )}
      </section>
    </main>
  );
}
