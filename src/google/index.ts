export { detectGoogleMedia } from './detector';
export { extractCleanTitle, extractEntityYear, extractYearFromText } from './extractor';
export { extractScopedImdbId, parseImdbTitleIdFromHref } from './imdb';
export {
  CARD_CONTAINER_ATTRIBUTE,
  DARK_THEME_VARS,
  LIGHT_THEME_VARS,
  SHADOW_HOST_ATTRIBUTE,
  detectGoogleTheme,
  getMountedCard,
  isSameMediaIdentity,
  mountCard,
  unmountCard,
  type ThemeVars,
} from './mount';
export {
  startGoogleMediaObserver,
  type GoogleMediaObserverController,
  type GoogleMediaObserverOptions,
} from './observer';
export type {
  DetectionResult,
  MediaDetectionResult,
  MediaIdentity,
  MountAnchor,
  MountPlacement,
  MountedCardHandle,
  NotSupportedResult,
} from './types';
