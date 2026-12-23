import type { MediaDetectionResult, MediaIdentity, MountAnchor, MountedCardHandle } from './types';

export const SHADOW_HOST_ATTRIBUTE = 'data-mdblist-for-google-host';
export const CARD_CONTAINER_ATTRIBUTE = 'data-mdblist-card-root';

const handlesByDocument = new WeakMap<Document, MountedCardHandle>();

export interface ThemeVars {
  '--gtm-bg': string;
  '--gtm-border': string;
  '--gtm-text': string;
  '--gtm-muted': string;
  '--gtm-surface-hover': string;
  '--gtm-accent': string;
  '--gtm-accent-hover': string;
  '--gtm-accent-text': string;
  '--gtm-tonal-bg': string;
  '--gtm-tonal-hover': string;
  '--gtm-tonal-text': string;
  '--gtm-focus': string;
  '--gtm-danger': string;
  '--gtm-success': string;
  '--gtm-shadow': string;
}

export const LIGHT_THEME_VARS: ThemeVars = {
  '--gtm-bg': '#f3f5f6',
  '--gtm-border': '#d2d5d9',
  '--gtm-text': '#202124',
  '--gtm-muted': '#4d5156',
  '--gtm-surface-hover': '#e4e7ea',
  '--gtm-accent': '#1765cc',
  '--gtm-accent-hover': '#1558b0',
  '--gtm-accent-text': '#ffffff',
  '--gtm-tonal-bg': '#d3e3fd',
  '--gtm-tonal-hover': '#c2d7fa',
  '--gtm-tonal-text': '#041e49',
  '--gtm-focus': '#1765cc',
  '--gtm-danger': '#b3261e',
  '--gtm-success': '#137333',
  '--gtm-shadow': 'none',
};

export const DARK_THEME_VARS: ThemeVars = {
  '--gtm-bg': '#363840',
  '--gtm-border': '#52555f',
  '--gtm-text': '#e8eaed',
  '--gtm-muted': '#c2c6cc',
  '--gtm-surface-hover': '#434650',
  '--gtm-accent': '#8ab4f8',
  '--gtm-accent-hover': '#aecbfa',
  '--gtm-accent-text': '#17181b',
  '--gtm-tonal-bg': '#394d6d',
  '--gtm-tonal-hover': '#42597d',
  '--gtm-tonal-text': '#d2e3fc',
  '--gtm-focus': '#aecbfa',
  '--gtm-danger': '#f6aea9',
  '--gtm-success': '#81c995',
  '--gtm-shadow': 'none',
};

function formatCssVars(vars: ThemeVars): string {
  return Object.entries(vars)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join('\n');
}

const CARD_SHELL_STYLES = `
:host {
  all: initial;
  display: block;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  margin: 0 0 12px 0;
  font-family: "Google Sans", Roboto, Arial, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color-scheme: light;
${formatCssVars(LIGHT_THEME_VARS)}
}

:host([data-theme="dark"]) {
  color-scheme: dark;
${formatCssVars(DARK_THEME_VARS)}
}

:host([data-placement="inline"]) {
  margin: 8px 0 12px 0;
  max-width: min(100%, 420px);
}

.gtm-card {
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  padding: 16px;
  border: none;
  border-radius: 16px;
  background: var(--gtm-bg);
  color: var(--gtm-text);
  box-shadow: var(--gtm-shadow);
  font-size: 14px;
  line-height: 1.4;
}

.gtm-placeholder-label {
  margin: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--gtm-muted);
}
`;

export function isSameMediaIdentity(a: MediaIdentity | null | undefined, b: MediaIdentity | null | undefined): boolean {
  if (!a || !b) {
    return false;
  }
  return (
    a.mediaType === b.mediaType &&
    a.title === b.title &&
    a.year === b.year &&
    a.imdbId === b.imdbId
  );
}

/**
 * Best-effort light/dark theme detection for Google Search pages.
 * Checks body background luminance, `color-scheme` meta/style, and `prefers-color-scheme`.
 */
export function detectGoogleTheme(doc: Document = document): 'light' | 'dark' {
  const colorSchemeMeta = doc.querySelector('meta[name="color-scheme"]');
  const metaContent = (colorSchemeMeta?.getAttribute('content') ?? '').toLowerCase();
  if (metaContent.includes('dark') && !metaContent.includes('light dark')) {
    return 'dark';
  }

  const rootDarkAttr = doc.documentElement?.getAttribute('data-darkmode');
  const bodyDarkAttr = doc.body?.getAttribute('data-darkmode');
  if (
    rootDarkAttr === 'true' ||
    rootDarkAttr === '1' ||
    bodyDarkAttr === 'true' ||
    bodyDarkAttr === '1'
  ) {
    return 'dark';
  }

  const win = doc.defaultView;
  if (win && typeof win.getComputedStyle === 'function' && doc.body) {
    const bodyStyle = win.getComputedStyle(doc.body);
    const bodyBg = parseRgbLuminance(bodyStyle.backgroundColor);
    if (bodyBg !== null) {
      return bodyBg < 0.45 ? 'dark' : 'light';
    }
    const htmlStyle = doc.documentElement
      ? win.getComputedStyle(doc.documentElement)
      : null;
    if (htmlStyle) {
      const htmlBg = parseRgbLuminance(htmlStyle.backgroundColor);
      if (htmlBg !== null) {
        return htmlBg < 0.45 ? 'dark' : 'light';
      }
    }
    const bodyCs = (bodyStyle.colorScheme ?? '').toLowerCase();
    const htmlCs = (htmlStyle?.colorScheme ?? '').toLowerCase();
    if (bodyCs === 'dark' || htmlCs === 'dark') {
      return 'dark';
    }
  }

  if (
    doc.body?.getAttribute('data-theme') === 'dark' ||
    doc.documentElement?.getAttribute('data-theme') === 'dark'
  ) {
    return 'dark';
  }

  if (win && typeof win.matchMedia === 'function') {
    if (win.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  }

  return 'light';
}

function parseRgbLuminance(color: string | null | undefined): number | null {
  if (!color) {
    return null;
  }
  const match = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!match) {
    return null;
  }
  const alpha = match[4] !== undefined ? Number.parseFloat(match[4]) : 1;
  if (alpha < 0.1) {
    return null;
  }
  const rRaw = match[1];
  const gRaw = match[2];
  const bRaw = match[3];
  if (!rRaw || !gRaw || !bRaw) {
    return null;
  }
  const r = Number.parseInt(rRaw, 10) / 255;
  const g = Number.parseInt(gRaw, 10) / 255;
  const b = Number.parseInt(bRaw, 10) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Returns true if `host` is already positioned at `anchor`.
 */
function isPositionedAtAnchor(host: HTMLElement, anchor: MountAnchor): boolean {
  if (!host.isConnected) {
    return false;
  }
  switch (anchor.placement) {
    case 'before':
      return host.nextElementSibling === anchor.target;
    case 'after':
      return host.previousElementSibling === anchor.target;
    case 'prepend':
      return anchor.target.firstElementChild === host;
  }
}

function placeHostAtAnchor(host: HTMLElement, anchor: MountAnchor): void {
  if (isPositionedAtAnchor(host, anchor)) {
    return;
  }

  switch (anchor.placement) {
    case 'before':
      anchor.target.before(host);
      break;
    case 'after':
      anchor.target.after(host);
      break;
    case 'prepend':
      anchor.target.prepend(host);
      break;
  }
}

function removeDuplicateHosts(doc: Document, keep?: HTMLElement): void {
  const hosts = doc.querySelectorAll<HTMLElement>(`[${SHADOW_HOST_ATTRIBUTE}]`);
  for (const host of hosts) {
    if (host !== keep) {
      host.remove();
    }
  }
}

function renderDefaultPlaceholder(container: HTMLElement): void {
  const card = container.ownerDocument.createElement('div');
  card.className = 'gtm-card';

  const label = container.ownerDocument.createElement('p');
  label.className = 'gtm-placeholder-label';
  label.textContent = 'MDBList';

  card.appendChild(label);
  container.replaceChildren(card);
}

/**
 * Idempotently mounts or repositions the single Shadow DOM card host at `media.mountAnchor`.
 * Guarantees at most one `[data-mdblist-for-google-host]` element exists in `doc`.
 */
export function mountCard(
  media: MediaDetectionResult,
  doc: Document = document,
): MountedCardHandle {
  const existingHandle = handlesByDocument.get(doc);
  const existingDomHost = doc.querySelector<HTMLElement>(`[${SHADOW_HOST_ATTRIBUTE}]`);
  const theme = detectGoogleTheme(doc);

  let host: HTMLElement;
  let shadowRoot: ShadowRoot;
  let container: HTMLElement;

  if (existingHandle && existingHandle.host.shadowRoot) {
    host = existingHandle.host;
    shadowRoot = existingHandle.shadowRoot;
    container = existingHandle.container;
  } else if (existingDomHost && existingDomHost.shadowRoot) {
    host = existingDomHost;
    shadowRoot = existingDomHost.shadowRoot;
    container =
      shadowRoot.querySelector<HTMLElement>(`[${CARD_CONTAINER_ATTRIBUTE}]`) ??
      createShadowContents(doc, shadowRoot);
  } else {
    if (existingDomHost) {
      existingDomHost.remove();
    }
    host = doc.createElement('div');
    host.setAttribute(SHADOW_HOST_ATTRIBUTE, 'true');
    shadowRoot = host.attachShadow({ mode: 'open' });
    container = createShadowContents(doc, shadowRoot);
  }

  removeDuplicateHosts(doc, host);

  if (host.getAttribute('data-theme') !== theme) {
    host.setAttribute('data-theme', theme);
  }

  const isInline = media.mountAnchor.placement === 'after';
  const isInSidebar = Boolean(media.mountAnchor.target.closest('#rhs, [data-rhs]'));
  host.setAttribute('data-placement', isInline ? 'inline' : isInSidebar ? 'sidebar' : 'inline-before');
  if (isInline) {
    host.style.marginTop = '8px';
    host.style.marginBottom = '12px';
    host.style.maxWidth = 'min(100%, 420px)';
    host.style.width = '100%';
  } else if (isInSidebar) {
    host.style.marginTop = '0';
    host.style.marginBottom = '12px';
    host.style.maxWidth = '100%';
    host.style.width = '100%';
  } else {
    host.style.marginTop = '12px';
    host.style.marginBottom = '12px';
    host.style.maxWidth = '100%';
    host.style.width = '100%';
  }

  placeHostAtAnchor(host, media.mountAnchor);

  const handle: MountedCardHandle = {
    host,
    shadowRoot,
    container,
    media,
    theme,
    unmount: () => unmountCard(doc),
  };

  handlesByDocument.set(doc, handle);
  return handle;
}

function createShadowContents(doc: Document, shadowRoot: ShadowRoot): HTMLElement {
  const style = doc.createElement('style');
  style.textContent = CARD_SHELL_STYLES;

  const container = doc.createElement('div');
  container.setAttribute(CARD_CONTAINER_ATTRIBUTE, 'true');
  renderDefaultPlaceholder(container);

  shadowRoot.replaceChildren(style, container);
  return container;
}

export function getMountedCard(doc: Document = document): MountedCardHandle | null {
  const handle = handlesByDocument.get(doc);
  if (!handle) {
    return null;
  }
  if (!handle.host.isConnected) {
    handlesByDocument.delete(doc);
    return null;
  }
  return handle;
}

export function unmountCard(doc: Document = document): void {
  handlesByDocument.delete(doc);
  const hosts = doc.querySelectorAll<HTMLElement>(`[${SHADOW_HOST_ATTRIBUTE}]`);
  for (const host of hosts) {
    host.remove();
  }
}
