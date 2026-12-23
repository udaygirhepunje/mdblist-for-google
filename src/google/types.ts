import type { MediaTypeHint } from '../shared/types';

export type MountPlacement = 'before' | 'prepend' | 'after';

export interface MountAnchor {
  target: Element;
  placement: MountPlacement;
}

export interface NotSupportedResult {
  kind: 'not_supported';
  reason?: string;
}

export interface MediaDetectionResult {
  kind: 'media';
  mediaType: MediaTypeHint;
  title: string;
  year?: number;
  imdbId?: string;
  mountAnchor: MountAnchor;
}

export type DetectionResult = NotSupportedResult | MediaDetectionResult;

export interface MediaIdentity {
  mediaType: MediaTypeHint;
  title: string;
  year?: number;
  imdbId?: string;
}

export interface MountedCardHandle {
  host: HTMLElement;
  shadowRoot: ShadowRoot;
  container: HTMLElement;
  media: MediaDetectionResult;
  theme: 'light' | 'dark';
  unmount: () => void;
}
