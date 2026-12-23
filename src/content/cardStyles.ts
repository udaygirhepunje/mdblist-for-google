export const WATCHLIST_CARD_STYLE_ATTR = 'data-gtm-watchlist-styles';

export const WATCHLIST_CARD_STYLES = `
*,
*::before,
*::after {
  box-sizing: border-box;
}

.gtm-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 100%;
  container-type: inline-size;
  overflow-wrap: break-word;
}

.gtm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 8px;
}

.gtm-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--gtm-text);
}

.gtm-brand-logo {
  flex-shrink: 0;
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 4px;
}

.gtm-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--gtm-surface-hover);
  border: none;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--gtm-muted);
}

.gtm-media-title {
  margin: -4px 0 0 0;
  font-size: 15px;
  font-weight: 500;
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
  outline: 2px solid var(--gtm-focus, var(--gtm-accent));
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
  background: var(--gtm-accent-hover, var(--gtm-accent));
}

.gtm-btn-secondary {
  background: transparent;
  border-color: var(--gtm-border);
  color: var(--gtm-text);
}

.gtm-btn-secondary:hover:not(:disabled) {
  background: var(--gtm-surface-hover);
}

.gtm-action-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.gtm-action-row > .gtm-btn {
  width: 100%;
  min-width: 0;
  padding: 7px 10px;
  gap: 6px;
  font-size: 12.5px;
  white-space: nowrap;
}

.gtm-btn-saved,
.gtm-btn-watched-active {
  background: var(--gtm-tonal-bg);
  border-color: transparent;
  color: var(--gtm-tonal-text);
}

.gtm-btn-saved .gtm-saved-hover,
.gtm-btn-watched-active .gtm-watched-hover {
  display: none;
}

.gtm-btn-saved:focus-visible,
.gtm-btn-watched-active:focus-visible {
  background: var(--gtm-tonal-hover);
  border-color: transparent;
  color: var(--gtm-tonal-text);
}

.gtm-btn-saved:focus-visible .gtm-saved-default,
.gtm-btn-watched-active:focus-visible .gtm-watched-default {
  display: none;
}

.gtm-btn-saved:focus-visible .gtm-saved-hover,
.gtm-btn-watched-active:focus-visible .gtm-watched-hover {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

@media (hover: hover) {
  .gtm-btn-saved:hover:not(:disabled),
  .gtm-btn-watched-active:hover:not(:disabled) {
    background: var(--gtm-tonal-hover);
    border-color: transparent;
    color: var(--gtm-tonal-text);
  }

  .gtm-btn-saved:hover:not(:disabled) .gtm-saved-default,
  .gtm-btn-watched-active:hover:not(:disabled) .gtm-watched-default {
    display: none;
  }

  .gtm-btn-saved:hover:not(:disabled) .gtm-saved-hover,
  .gtm-btn-watched-active:hover:not(:disabled) .gtm-watched-hover {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
}

.gtm-saved-default,
.gtm-watched-default {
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
  outline: 2px solid var(--gtm-focus, var(--gtm-accent));
  outline-offset: 2px;
  border-radius: 3px;
}

.gtm-icon {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
}

.gtm-icon-sm {
  width: 12px;
  height: 12px;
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

.gtm-footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
}

.gtm-link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--gtm-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
}

.gtm-link-btn:hover {
  color: var(--gtm-text);
  text-decoration: underline;
}

.gtm-external-link {
  color: var(--gtm-accent);
}

.gtm-external-link:hover {
  color: var(--gtm-accent-hover, var(--gtm-accent));
}

.gtm-link-btn:focus-visible {
  outline: 2px solid var(--gtm-focus, var(--gtm-accent));
  outline-offset: 2px;
  border-radius: 3px;
}

.gtm-badge-saved {
  border: 1px solid var(--gtm-success);
  color: var(--gtm-success);
}

.gtm-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 2px;
  padding: 12px 0 0 0;
  border: none;
  border-top: 1px solid var(--gtm-border);
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.gtm-picker-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.gtm-picker-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--gtm-text);
}

.gtm-picker-close {
  color: var(--gtm-muted);
  text-decoration: none;
}

.gtm-picker-close:hover {
  color: var(--gtm-text);
  text-decoration: underline;
}

.gtm-picker-form {
  display: flex;
  align-items: center;
  gap: 6px;
}

.gtm-picker-input {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--gtm-border);
  border-radius: 999px;
  background: transparent;
  color: var(--gtm-text);
  font-family: inherit;
  font-size: 13px;
}

.gtm-picker-input:focus-visible {
  outline: 1px solid var(--gtm-focus, var(--gtm-accent));
  outline-offset: 0;
  border-color: var(--gtm-focus, var(--gtm-accent));
}

.gtm-picker-submit {
  width: auto;
  min-height: 32px;
  padding: 0 12px;
  flex-shrink: 0;
}

.gtm-picker-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 260px;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.gtm-picker-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  transition: background-color 100ms ease, border-color 100ms ease;
}

.gtm-picker-row:hover,
.gtm-picker-row[data-active="true"] {
  background: var(--gtm-surface-hover);
  border-color: transparent;
}

.gtm-picker-row[data-active="true"] {
  box-shadow: inset 0 0 0 1px var(--gtm-focus, var(--gtm-accent));
}

.gtm-picker-poster {
  flex-shrink: 0;
  width: 34px;
  height: 51px;
  border-radius: 4px;
  object-fit: cover;
  background: var(--gtm-surface-hover);
}

.gtm-picker-row-body {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}

.gtm-picker-row-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
}

.gtm-picker-row-title {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--gtm-text);
  overflow-wrap: anywhere;
}

.gtm-picker-badges {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
}

.gtm-picker-row-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}

.gtm-picker-external {
  font-size: 11px;
  font-weight: 500;
  color: var(--gtm-accent);
  text-decoration: none;
  white-space: nowrap;
}

.gtm-picker-external:hover {
  text-decoration: underline;
}

.gtm-picker-external:focus-visible {
  outline: 2px solid var(--gtm-focus, var(--gtm-accent));
  outline-offset: 2px;
  border-radius: 3px;
}

.gtm-picker-empty {
  padding: 6px 2px;
}

.gtm-picker-error {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

@media (max-width: 520px) {
  .gtm-card {
    padding: 10px 12px;
  }

  .gtm-action-row {
    gap: 6px;
  }

  .gtm-btn {
    white-space: normal;
    text-align: center;
  }

  .gtm-action-row > .gtm-btn {
    white-space: nowrap;
  }

  .gtm-alert {
    flex-wrap: wrap;
  }

  .gtm-picker-form {
    flex-wrap: wrap;
  }

  .gtm-picker-input {
    flex: 1 1 140px;
  }

  .gtm-picker-submit {
    width: 100%;
  }

  .gtm-picker-row-top {
    flex-wrap: wrap;
  }
}

@media (max-width: 340px) {
  .gtm-action-row {
    grid-template-columns: 1fr;
  }
}

@container (max-width: 310px) {
  .gtm-action-row {
    grid-template-columns: 1fr;
  }

  .gtm-action-row > .gtm-btn {
    white-space: normal;
  }
}

@media (pointer: coarse) {
  .gtm-btn {
    min-height: 44px;
  }

  .gtm-link-btn {
    min-height: 40px;
    padding: 6px 2px;
  }

  .gtm-dismiss-btn {
    min-height: 40px;
    padding: 4px 8px;
  }

  .gtm-picker-input {
    height: 42px;
    font-size: 16px;
  }

  .gtm-picker-submit {
    min-height: 42px;
  }

  .gtm-picker-row {
    min-height: 48px;
    padding: 10px;
  }

  .gtm-picker-external {
    min-height: 36px;
    display: inline-flex;
    align-items: center;
  }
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
