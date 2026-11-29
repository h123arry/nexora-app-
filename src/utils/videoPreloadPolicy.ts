export type VideoPreloadMode = 'auto' | 'metadata' | 'none';

export interface VideoPreloadPlanInput {
  isVideo: boolean;
  isActive: boolean;
  postIndex: number;
  activePostIndex: number;
  postVideoIndex: number;
  activeVideoIndex: number;
  isSlowConnection: boolean;
  isOffline?: boolean;
  isConstrainedDevice?: boolean;
  isDataSaver?: boolean;
}

export interface VideoPreloadPlan {
  shouldPreload: boolean;
  isReleased: boolean;
  preloadMode: VideoPreloadMode;
}

/**
 * Keeps the active video ready and prepares the next two video positions
 * in either direction. Data-saving/slow connections use metadata-only preparation;
 * offline sessions never start speculative network requests.
 */
export function getVideoPreloadPlan(input: VideoPreloadPlanInput): VideoPreloadPlan {
  if (!input.isVideo) {
    return { shouldPreload: false, isReleased: false, preloadMode: 'none' };
  }

  if (input.isActive) {
    return { shouldPreload: false, isReleased: false, preloadMode: 'auto' };
  }

  const hasActiveVideo = input.activeVideoIndex >= 0;
  // Warm nearby videos even before the first video becomes active (for example,
  // when the feed opens on a text or image post). Once a video is active, use
  // video order so image/text posts do not consume the preload window.
  const isWithinPreloadWindow = hasActiveVideo
    ? Math.abs(input.postVideoIndex - input.activeVideoIndex) <= 2
      && input.postVideoIndex !== input.activeVideoIndex
    : input.activePostIndex >= 0
      && Math.abs(input.postIndex - input.activePostIndex) <= 2;
  const preloadDistance = input.isDataSaver ? 1 : 2;
  const preloadPositionDistance = hasActiveVideo
    ? Math.abs(input.postVideoIndex - input.activeVideoIndex)
    : Math.abs(input.postIndex - input.activePostIndex);
  const isNextVideo = !hasActiveVideo || input.postVideoIndex > input.activeVideoIndex;
  const isWithinEffectivePreloadWindow = isWithinPreloadWindow
    && (input.isDataSaver ? isNextVideo : true)
    && preloadPositionDistance <= preloadDistance;
  const isReleased = input.activePostIndex < 0
    || !isWithinEffectivePreloadWindow;

  if (input.isOffline) {
    // Offline mode suppresses speculative requests, but distant players must
    // still release decoded and buffered media resources.
    return { shouldPreload: false, isReleased, preloadMode: 'none' };
  }

  const shouldPreload = isWithinEffectivePreloadWindow;
  return {
    shouldPreload,
    isReleased,
    preloadMode: shouldPreload
      ? (input.isDataSaver || input.isSlowConnection || input.isConstrainedDevice ? 'metadata' : 'auto')
      : 'none',
  };
}


export interface VideoPosterLoadInput {
  isActive?: boolean;
  isNearby: boolean;
  shouldPreload: boolean;
  isReleased?: boolean;
}

/** Avoid fetching poster assets for released/offscreen video players. */
export function shouldLoadVideoPoster(input: VideoPosterLoadInput): boolean {
  if (input.isReleased) return false;
  // The parent feed's preload window is authoritative. Intersection visibility
  // alone must not fan out poster requests for every mounted feed card.
  return (input.isActive ?? true) || input.shouldPreload;
}
