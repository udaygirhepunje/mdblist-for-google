export const WATCHLIST_CARD_STYLE_ATTR = 'data-gtm-watchlist-styles';

export const WATCHLIST_CARD_STYLES = `
.gtm-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gtm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.gtm-brand {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--gtm-muted);
}

.gtm-badge {
  flex-shrink: 0;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--gtm-border);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.25;
  color: var(--gtm-muted);
}

.gtm-media-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--gtm-text);
  overflow-wrap: anywhere;
}

.gtm-meta {
  margin: 0;
  font-size: 12px;
  line-height: 1.35;
  color: var(--gtm-muted);
}

.gtm-status-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--gtm-muted);
}

.gtm-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  min-height: 36px;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

.gtm-btn:focus-visible {
  outline: 2px solid var(--gtm-accent);
  outline-offset: 2px;
}

.gtm-btn:disabled {
  opacity: 0.68;
  cursor: not-allowed;
}

.gtm-btn-primary {
  background: var(--gtm-accent);
  color: var(--gtm-accent-text);
}

.gtm-btn-primary:hover:not(:disabled) {
  filter: brightness(0.94);
}

.gtm-btn-secondary {
  background: transparent;
  border-color: var(--gtm-border);
  color: var(--gtm-text);
}

.gtm-btn-secondary:hover:not(:disabled) {
  background: var(--gtm-surface-hover);
}

.gtm-btn-saved {
  background: transparent;
  border-color: var(--gtm-success);
  color: var(--gtm-success);
}

.gtm-btn-saved .gtm-saved-hover {
  display: none;
}

.gtm-btn-saved:hover:not(:disabled),
.gtm-btn-saved:focus-visible {
  border-color: var(--gtm-danger);
  color: var(--gtm-danger);
  background: var(--gtm-surface-hover);
}

.gtm-btn-saved:hover:not(:disabled) .gtm-saved-default,
.gtm-btn-saved:focus-visible .gtm-saved-default {
  display: none;
}

.gtm-btn-saved:hover:not(:disabled) .gtm-saved-hover,
.gtm-btn-saved:focus-visible .gtm-saved-hover {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.gtm-saved-default {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.gtm-alert {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--gtm-danger);
  font-size: 12px;
  line-height: 1.4;
  color: var(--gtm-danger);
  background: transparent;
}

.gtm-note {
  margin: 0;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--gtm-border);
  font-size: 12px;
  line-height: 1.4;
  color: var(--gtm-muted);
  background: var(--gtm-surface-hover);
}

.gtm-dismiss-btn {
  flex-shrink: 0;
  padding: 0 4px;
  border: none;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  text-decoration: underline;
  cursor: pointer;
}

.gtm-dismiss-btn:focus-visible {
  outline: 2px solid var(--gtm-accent);
  outline-offset: 2px;
  border-radius: 3px;
}

.gtm-icon {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
}

.gtm-spinner {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  border: 2px solid var(--gtm-border);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: gtm-spin 0.7s linear infinite;
}

.gtm-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@keyframes gtm-spin {
  to {
    transform: rotate(360deg);
  }
}
`;

export function ensureWatchlistCardStyles(shadowRoot: ShadowRoot): void {
  if (shadowRoot.querySelector(`style[${WATCHLIST_CARD_STYLE_ATTR}]`)) {
    return;
  }
  const style = shadowRoot.ownerDocument.createElement('style');
  style.setAttribute(WATCHLIST_CARD_STYLE_ATTR, 'true');
  style.textContent = WATCHLIST_CARD_STYLES;
  shadowRoot.appendChild(style);
}
