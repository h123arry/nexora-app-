import React, { useRef, useState, useEffect } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import QuickActionsSheet from './QuickActionsSheet';
import ShareSheet from './ShareSheet';
import { recordRecommendationEvent } from '../utils/recommendations';
import { useResolvedUrl } from '../utils/indexedDbStorage';
import { apiRequestUrl, normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import PurpleVerifiedBadge from './VohVerifiedBadge';
import { globalVideoPlaybackManager } from '../utils/VideoPlaybackManager';
import VideoBottomSheet from './VideoBottomSheet';
import NexoraLoader from './NexoraLoader';
import { Play, Pause, Volume2, VolumeX, Maximize2, Bookmark, Check, Plus, FolderHeart, Download, Settings, MoreVertical, Radio, Zap, Heart, MessageSquare, Send, X, EyeOff, Eye, Search, CheckCircle, Sun, Archive, Trash, UserPlus, Edit3, Music } from 'lucide-react';

import { motion, AnimatePresence } from 'motion/react';
import { recordReelReplay, recordReelSignal } from '../services/reels/reelsRanking';
import { getCreditedWatchDelta } from '../utils/watchTimePolicy';
import { shouldLoadVideoPoster } from '../utils/videoPreloadPolicy';
import { getVideoQualityPreference, type VideoQualityPreference } from '../utils/videoQualityPolicy';
import { hasAnalyticsObservationConsent, trackClientObservation } from '../services/analyticsService';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '../services/firebase/config';
import { playNexoraSound } from '../services/soundExperience';
import { getPublicVideoViewRetryDelayMs } from '../services/videoViewRetryPolicy';
import { beginVideoDownload, updateVideoDownload, finishVideoDownload } from '../services/videoDownloadStatus';

interface NexoraMediaPlugin {
  saveVideo(options: { filename: string; mimeType: string; base64Data: string }): Promise<{ saved: boolean; uri?: string }>;
  addListener?: (eventName: 'videoSaveProgress', listener: (event: { progress: number }) => void) => Promise<{ remove: () => Promise<void> }>;
}
const NexoraMedia = registerPlugin<NexoraMediaPlugin>('NexoraMedia');

interface Post {
  id: string;
  username: string;
  name: string;
  avatar: string;
  content: string;
  image?: string;
  images?: string[];
  videoUrl?: string;
  mediaAssetId?: string;
  likes: number;
  comments: any[];
  tags: string[];
  userId?: string;
  bookmarksCount?: number;
  shares?: number;
  views?: number;
  saves?: number;
  searchSuggestion?: string;
  isLikedByUser?: boolean;
  isVerified?: boolean;
  identityVerified?: boolean;
  isArchived?: boolean;
  isDraft?: boolean;
  location?: string;
  commentsDisabled?: boolean;
  soundTitle?: string;
  soundId?: string;
  soundCreatorId?: string;
  soundCreatorUsername?: string;
  soundCreatorName?: string;
  soundCreatorAvatar?: string;
}

interface NexoraVideoPlayerProps {
  post: Post;
  videoUrl: string;
  onOpenFullscreen: () => void;
  onSpark: () => void;
  isActive?: boolean;
  preloadMode?: 'auto' | 'metadata' | 'none';
  isReleased?: boolean;
  shouldPreload?: boolean;
  isFollowing?: boolean;
  isProcessing?: boolean; // New prop
  onToggleFollow?: () => void;
  onCommentToggle?: () => void;
  isCommentsOpen?: boolean;
  onNotInterested?: () => void;
  onHidePost?: () => void;
  onReportPost?: () => void;
  onViewProfile?: (userId: string) => void;
  hideTopRightSoundControl?: boolean;
}

export default function NexoraVideoPlayer({
  post,
  videoUrl,
  onOpenFullscreen,
  onSpark,
  isActive,
  preloadMode,
  isReleased,
  shouldPreload = false,
  isFollowing = false,
  isProcessing = false, // New prop
  onToggleFollow,
  onCommentToggle,
  isCommentsOpen = false,
  onNotInterested,
  onHidePost,
  onReportPost,
  onViewProfile,
  hideTopRightSoundControl = false
}: NexoraVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoImpressionRecordedRef = useRef(false);

  // A video gets its own qualified impression only while the player itself is
  // genuinely visible. Feed-card impressions remain a separate surface.
  useEffect(() => {
    const target = containerRef.current;
    if (!target || isActive === false || videoImpressionRecordedRef.current) return;
    let timer: number | null = null;
    if (typeof IntersectionObserver === 'undefined') {
      const checkVisibility = () => {
        const rect = target.getBoundingClientRect();
        const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
        const visibleEnough = document.visibilityState === 'visible' && rect.bottom > 0 && rect.top < window.innerHeight
          && visibleHeight >= Math.min(rect.height, window.innerHeight) * 0.5;
        if (visibleEnough && timer === null && !videoImpressionRecordedRef.current) {
          timer = window.setTimeout(() => {
            timer = null;
            if (videoImpressionRecordedRef.current) return;
            videoImpressionRecordedRef.current = true;
            trackClientObservation({ eventType: 'content_impression', eventId: 'video_player_impression_' + post.id + '_' + Date.now(),
              entityType: 'post', entityId: post.id,
              properties: { surface: 'video_player', qualification: '50_percent_for_1_second' } });
          }, 1000);
        } else if (!visibleEnough && timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
      };
      checkVisibility();
      window.addEventListener('scroll', checkVisibility, true);
      window.addEventListener('resize', checkVisibility);
      document.addEventListener('visibilitychange', checkVisibility);
      return () => {
        window.removeEventListener('scroll', checkVisibility, true);
        window.removeEventListener('resize', checkVisibility);
        document.removeEventListener('visibilitychange', checkVisibility);
        if (timer !== null) window.clearTimeout(timer);
      };
    }
    const observer = new IntersectionObserver(entries => {
      const entry = entries.find(item => item.target === target);
      if (!entry) return;
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        if (timer === null) {
          timer = window.setTimeout(() => {
            timer = null;
            if (videoImpressionRecordedRef.current) return;
            videoImpressionRecordedRef.current = true;
            trackClientObservation({
              eventType: 'content_impression',
              eventId: `${post.id}:video_player_impression:${Date.now()}`,
              entityType: 'post',
              entityId: post.id,
              properties: { surface: 'video_player', qualification: '50_percent_for_1_second' },
            });
            observer.disconnect();
          }, 1000);
        }
      } else if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    }, { threshold: [0, 0.5] });
    observer.observe(target);
    return () => {
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [post.id, isActive]);

  // Release the media element itself when this reel is outside the active preload window.
  // Removing the source and reloading drops its buffered resource on constrained devices.
  useEffect(() => {
    if (!isReleased || !videoRef.current) return;
    videoRef.current.pause();
    videoRef.current.removeAttribute('src');
    videoRef.current.load();
    setIsPlaying(false);
    setIsBuffering(false);
  }, [isReleased]);

  // Generate a unique player ID for this player instance to avoid any collisions
  const playerId = useRef(`player-${post.id}-${Math.random().toString(36).substring(2, 11)}`).current;
  const [isNearby, setIsNearby] = useState(false);

  const currentUser = (() => {
    try {
      const u = localStorage.getItem('nexora_user');
      return u ? JSON.parse(u) : null;
    } catch {
      return null;
    }
  })();
  const isOwnPost = currentUser && (post.userId === currentUser.id || post.username === currentUser.username);
  const serverWatchSessionId = useRef(`vw_${post.id}_${Math.random().toString(36).slice(2, 18)}`).current;

  const resolvedUrl = useResolvedUrl(videoUrl);
  const readQualityPreference = () => {
    const connection = typeof navigator !== 'undefined' ? (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection : undefined;
    let dataSaver = false;
    try { dataSaver = typeof localStorage !== 'undefined' && localStorage.getItem('nexora-data-saver') === 'true'; } catch { /* Use network capability when storage is unavailable. */ }
    return getVideoQualityPreference({ dataSaver, saveData: connection?.saveData, effectiveType: connection?.effectiveType, downlink: connection?.downlink, isWifi: connection?.type === 'wifi' || connection?.effectiveType === 'wifi' });
  };
  const [qualityPreference, setQualityPreference] = useState<VideoQualityPreference>(readQualityPreference);
  useEffect(() => {
    const connection = typeof navigator !== 'undefined' ? (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection : undefined;
    const updateQuality = () => {
      const activeVideo = videoRef.current;
      // Never replace a source while a viewer is watching or has paused mid-video.
      // Apply a changed network preference at the next untouched playback start.
      if (activeVideo && (!activeVideo.paused || activeVideo.currentTime > 0.25)) return;
      setQualityPreference(readQualityPreference());
    };
    connection?.addEventListener?.('change', updateQuality);
    window.addEventListener('nexora-data-saver-change', updateQuality);
    window.addEventListener('storage', updateQuality);
    return () => { connection?.removeEventListener?.('change', updateQuality); window.removeEventListener('nexora-data-saver-change', updateQuality); window.removeEventListener('storage', updateQuality); };
  }, []);
  // R2 gateway URLs already resolve the correct generation-scoped MP4 rendition
  // on the API server. Do not ask the Firebase Storage callable to look for an
  // R2 object in the separate Firebase Storage bucket.
  const isR2GatewayMedia = typeof videoUrl === 'string'
    && videoUrl.includes('/api/media/');
  const originalResolvedUrl = videoUrl?.startsWith('db-media://') || isR2GatewayMedia ? resolvedUrl : videoUrl;
  const [processedPlaybackUrl, setProcessedPlaybackUrl] = useState<string | null>(null);
  const [playbackRefreshKey, setPlaybackRefreshKey] = useState(0);
  const playbackRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackRetryAttemptRef = useRef(0);
  const wasPlayingBeforeFailureRef = useRef(false);
  const normalizedPlaybackUrl = safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(processedPlaybackUrl || originalResolvedUrl));
  const finalVideoUrl = (() => {
    if (!isR2GatewayMedia || !normalizedPlaybackUrl) return normalizedPlaybackUrl;
    try { const url = new URL(normalizedPlaybackUrl, window.location.origin); url.searchParams.set('quality', qualityPreference); return url.toString(); }
    catch { return normalizedPlaybackUrl; }
  })();

  // Resolve a short-lived, server-signed rendition only for visible/nearby public posts.
  // The callable verifies current post audience, media ID and owner before signing.
  useEffect(() => {
    let cancelled = false;
    let readinessRetry: ReturnType<typeof setTimeout> | null = null;
    setProcessedPlaybackUrl(null);
    if (!post.mediaAssetId || isR2GatewayMedia || !((isActive ?? true) || shouldPreload)) return () => { cancelled = true; };
    const resolvePlayback = httpsCallable<
      { postId: string; mediaAssetId: string; qualityPreference: VideoQualityPreference },
      { ready: boolean; playbackUrl?: string; renditionHeight?: number }
    >(getFunctions(app), 'getPublicPostPlayback');
    const retryResolution = () => {
      if (cancelled) return;
      readinessRetry = setTimeout(() => {
        if (!cancelled) setPlaybackRefreshKey(key => key + 1);
      }, 2500);
    };
    void resolvePlayback({ postId: post.id, mediaAssetId: post.mediaAssetId, qualityPreference })
      .then(result => {
        if (cancelled) return;
        if (result.data.ready && typeof result.data.playbackUrl === 'string') {
          setProcessedPlaybackUrl(result.data.playbackUrl);
        } else {
          retryResolution();
        }
      })
      .catch(() => retryResolution());
    return () => {
      cancelled = true;
      if (readinessRetry) clearTimeout(readinessRetry);
    };
  }, [post.id, post.mediaAssetId, videoUrl, isR2GatewayMedia, isActive, shouldPreload, playbackRefreshKey, qualityPreference]);
  const posterUrl = safeMediaDeliveryUrl(normalizeMediaDeliveryUrl((post as any).videoThumbnailUrl || (post as any).posterUrl || post.image || post.images?.[0]));

  // Connection & Speed playback status states
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(() => {
    return globalVideoPlaybackManager.getMute();
  });
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [showTapForSound, setShowTapForSound] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [showPostRoll, setShowPostRoll] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isLongPressing, setIsLongPressing] = useState(false);
  const [showLongPressMenu, setShowLongPressMenu] = useState(false);
  const [showQuickActions, setShowQuickActions] = useState(false);
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  
  // Premium Player Adjustments & HUD Telemetry
  const [brightnessLevel, setBrightnessLevel] = useState(100);
  const [volumeLevel, setVolumeLevel] = useState(() => {
    return globalVideoPlaybackManager.getMute() ? 0 : 80;
  });
  const [hud, setHud] = useState<{ type: 'volume' | 'brightness' | null; value: number; visible: boolean }>({
    type: null,
    value: 100,
    visible: false
  });
  const singleTapTimeoutRef = useRef<any>(null);
  const controlsTimeoutRef = useRef<any>(null);
  const bufferingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const postRollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playStateIndicatorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doubleTapHeartTimeoutRef = useRef<number | null>(null);
  
  // Double-tap pulse effect
  const [showDoubleTapHeart, setShowDoubleTapHeart] = useState(false);
  const [heartPosition, setHeartPosition] = useState({ x: 0, y: 0 });
  const [isQuickActionsOpen, setIsQuickActionsOpen] = useState(false);
  const lastTapRef = useRef<number>(0);
  const lastGestureAtRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const longPressTimerRef = useRef<any>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Save System & custom collections list
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [collections, setCollections] = useState<string[]>(() => {
    const saved = localStorage.getItem('nexora_collections_list');
    return saved ? JSON.parse(saved) : ['Favorites 🌟', 'Football ⚽', 'Business 💼'];
  });
  const [newCollectionName, setNewCollectionName] = useState('');
  const [savedCollectionForThis, setSavedCollectionForThis] = useState<string | null>(() => {
    const savedMapping = localStorage.getItem(`nexora_saved_mapping_${post.id}`);
    return savedMapping || null;
  });

  // Creator options
  const [commentsOn, setCommentsOn] = useState(true);
  const [downloadsOn, setDownloadsOn] = useState(true);
  const [showCreatorToggles, setShowCreatorToggles] = useState(false);

  // Watch duration log trigger state
  const viewLoggedRef = useRef(false);
  const publicViewRequestInFlightRef = useRef(false);
  const lastPublicViewAttemptAtRef = useRef(0);
  const publicViewRetryAttemptRef = useRef(0);
  const publicViewRetryAfterRef = useRef(0);
  const viewSessionIdRef = useRef('');
  const watchCompletedRef = useRef(false);
  const playStartedTimeRef = useRef<number>(0);
  const lastObservedMediaTimeRef = useRef<number | null>(null);
  const creditedWatchSecondsRef = useRef(0);
  const lastWatchSignalWriteRef = useRef(0);
  const profilePosterCandidateDispatchedRef = useRef(false);
  const [showPlayStateIndicator, setShowPlayStateIndicator] = useState<'play' | 'pause' | null>(null);

  const handleVolumeToggle = (forcedMute?: boolean) => {
    const newMuted = forcedMute !== undefined ? forcedMute : !isMuted;
    globalVideoPlaybackManager.setMute(newMuted);
    setIsMuted(newMuted);
    if (videoRef.current) {
      videoRef.current.muted = newMuted;
    }
    if (!newMuted) {
      localStorage.setItem('nexora_unmuted_once', 'true');
      setAutoplayBlocked(false);
    }
  };

  // Manage first-time user "Tap for Sound" overlay fading
  useEffect(() => {
    if (isPlaying && isMuted) {
      const hasUnmutedOnce = localStorage.getItem('nexora_unmuted_once') === 'true';
      if (!hasUnmutedOnce) {
        setShowTapForSound(true);
        const timer = setTimeout(() => {
          setShowTapForSound(false);
        }, 4000); // Fades away after 4 seconds
        return () => clearTimeout(timer);
      }
    } else {
      setShowTapForSound(false);
    }
  }, [isPlaying, isMuted]);

  useEffect(() => () => {
    if (postRollTimeoutRef.current) clearTimeout(postRollTimeoutRef.current);
    if (singleTapTimeoutRef.current) clearTimeout(singleTapTimeoutRef.current);
    if (playStateIndicatorTimeoutRef.current) clearTimeout(playStateIndicatorTimeoutRef.current);
    if (doubleTapHeartTimeoutRef.current) clearTimeout(doubleTapHeartTimeoutRef.current);
  }, []);

  // Register this player instance with the global VideoPlaybackManager
  useEffect(() => {
    globalVideoPlaybackManager.register(playerId, {
      pause: () => {
        if (videoRef.current) {
          try {
            videoRef.current.pause();
          } catch (e) {}
        }
        setIsPlaying(false);
      },
      play: () => {
        if (videoRef.current && isNearby) {
          try {
            videoRef.current.play().catch(() => {});
          } catch (e) {}
        }
        setIsPlaying(true);
      },
      setVolumeMuted: (muted) => {
        setIsMuted(muted);
        if (videoRef.current) {
          videoRef.current.muted = muted;
        }
      }
    });

    return () => {
      globalVideoPlaybackManager.unregister(playerId);
    };
  }, [playerId, isNearby]);

  // Observer 1: Detect if video container is nearby (within 1 viewport height above/below)
  // Used for preloading / unloading (lazy loading far off-screen videos to free memory)
  useEffect(() => {
    const target = containerRef.current;
    if (!target) return;
    if (typeof IntersectionObserver === 'undefined') {
      const checkNearby = () => {
        const rect = target.getBoundingClientRect();
        setIsNearby(rect.bottom > -window.innerHeight && rect.top < window.innerHeight * 2);
      };
      checkNearby();
      window.addEventListener('scroll', checkNearby, true);
      window.addEventListener('resize', checkNearby);
      return () => {
        window.removeEventListener('scroll', checkNearby, true);
        window.removeEventListener('resize', checkNearby);
      };
    }
    const observer = new IntersectionObserver(entries => entries.forEach(entry => setIsNearby(entry.isIntersecting)),
      { rootMargin: '100% 0px', threshold: 0.0 });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // Keep a strict viewport signal separate from the wider preload signal.
  useEffect(() => {
    const target = containerRef.current;
    if (!target) return;
    if (typeof IntersectionObserver === 'undefined') {
      const checkVisibility = () => {
        const rect = target.getBoundingClientRect();
        const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
        setIsVisible(document.visibilityState === 'visible' && rect.bottom > 0 && rect.top < window.innerHeight
          && visibleHeight >= Math.min(rect.height, window.innerHeight) * 0.45);
      };
      checkVisibility();
      window.addEventListener('scroll', checkVisibility, true);
      window.addEventListener('resize', checkVisibility);
      document.addEventListener('visibilitychange', checkVisibility);
      return () => {
        window.removeEventListener('scroll', checkVisibility, true);
        window.removeEventListener('resize', checkVisibility);
        document.removeEventListener('visibilitychange', checkVisibility);
      };
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting && entry.intersectionRatio >= 0.45),
      { threshold: [0, 0.45, 0.7] }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // Observer 2: Scroll-Based Playback for standalone players (when isActive is not controlled by parent)
  useEffect(() => {
    // If isActive is explicitly controlled by parent (FeedView, ImmersiveVideoViewer), delegate to isActive effect
    if (typeof isActive === 'boolean') {
      return;
    }

    if (!containerRef.current || !isNearby || !isVisible || !finalVideoUrl) {
      // If not nearby or no resolved URL yet, ensure paused
      globalVideoPlaybackManager.pause(playerId);
      setIsPlaying(false);
      return;
    }

    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.7) {
            if (videoRef.current && finalVideoUrl) {
              globalVideoPlaybackManager.play(playerId, videoRef.current, finalVideoUrl)
                .then((played) => {
                  if (played) {
                    setIsPlaying(true);
                    playStartedTimeRef.current = Date.now();
                  }
                });
            }
          } else {
            globalVideoPlaybackManager.pause(playerId);
            setIsPlaying(false);
          }
        });
      },
      {
        threshold: [0.0, 0.7, 1.0] // Observe transition boundaries clearly
      }
    );

    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
    };
  }, [playerId, videoUrl, isNearby, isVisible, finalVideoUrl, isActive]);

  // Sync playback with isActive prop to guarantee zero sound bleed from inactive/hidden tabs
  useEffect(() => {
    if (!videoRef.current) return;
    const shouldPlay = typeof isActive === 'boolean' ? isActive && isVisible : isNearby && isVisible;
    if (shouldPlay && finalVideoUrl) {
        globalVideoPlaybackManager.play(playerId, videoRef.current, finalVideoUrl)
          .then((played) => {
            if (played) {
              setIsPlaying(true);
            }
          });
    } else {
      globalVideoPlaybackManager.pause(playerId);
      setIsPlaying(false);
    }
  }, [isActive, isNearby, isVisible, playerId, videoUrl, finalVideoUrl]);


  useEffect(() => {
    const active = isActive !== false && isVisible;
    if (!active) {
      // A later return to this player is a new viewing session. Reset only
      // view qualification, not playback position or lifetime watch analytics.
      viewSessionIdRef.current = '';
      viewLoggedRef.current = false;
      creditedWatchSecondsRef.current = 0;
      lastObservedMediaTimeRef.current = null;
      return;
    }
    if (!viewSessionIdRef.current) {
      viewSessionIdRef.current = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `view-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    }
  }, [isActive, isVisible, post.id]);

  useEffect(() => {
    // A retry scheduled for the previous post/source must never reload a
    // different video after the feed recycles this player component.
    if (playbackRetryTimerRef.current) clearTimeout(playbackRetryTimerRef.current);
    playbackRetryTimerRef.current = null;
    wasPlayingBeforeFailureRef.current = false;
    setIsReady(false);
    playbackRetryAttemptRef.current = 0;
    lastObservedMediaTimeRef.current = null;
    creditedWatchSecondsRef.current = 0;
    lastWatchSignalWriteRef.current = 0;
    viewLoggedRef.current = false;
    publicViewRequestInFlightRef.current = false;
    lastPublicViewAttemptAtRef.current = 0;
    publicViewRetryAttemptRef.current = 0;
    publicViewRetryAfterRef.current = 0;
    watchCompletedRef.current = false;
  }, [finalVideoUrl, post.id]);

  useEffect(() => {
    if (!isBuffering) {
      if (bufferingTimeoutRef.current) clearTimeout(bufferingTimeoutRef.current);
      bufferingTimeoutRef.current = null;
      return;
    }
    bufferingTimeoutRef.current = setTimeout(() => {
      if (!isReady) handleVideoFailure();
    }, 8000);
    return () => {
      if (bufferingTimeoutRef.current) clearTimeout(bufferingTimeoutRef.current);
    };
  }, [isBuffering, isReady]);

  // Recover gracefully after temporary network loss without manual retry.
  useEffect(() => {
    const handleOffline = () => {
      if (playbackRetryTimerRef.current) clearTimeout(playbackRetryTimerRef.current);
      playbackRetryTimerRef.current = null;
      if (isActive) {
        setIsReady(false);
        setIsBuffering(true);
      }
    };
    const handleOnline = () => {
      if (isActive && videoRef.current) {
        window.dispatchEvent(new CustomEvent('toast', { detail: '⚡ Connection restored! Restabilizing playback stream...' }));
        setIsReady(false);
        playbackRetryAttemptRef.current = 0;
        videoRef.current.load();
        globalVideoPlaybackManager.play(playerId, videoRef.current, finalVideoUrl).catch(() => {});
      }
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [isActive]);

  // Try recovering playback history on load
  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    setDuration(videoRef.current.duration);
    
    // Restore a checkpoint only for a newly loaded element. Never overwrite a
    // live playback position during pause/resume or a metadata refresh.
    const savedPos = globalVideoPlaybackManager.getPosition(finalVideoUrl);
    if (videoRef.current.currentTime <= 0.25 && savedPos > 0 && savedPos < videoRef.current.duration - 2) {
      videoRef.current.currentTime = savedPos;
      setCurrentTime(savedPos);
    }
  };

  const markVideoReady = () => {
    setIsReady(true);
    setIsBuffering(false);
  };

  const lastSavedPosTimeRef = useRef<number>(0);
  const lastStateTimeRef = useRef<number>(0);

  // periodic update to record position
  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const time = videoRef.current.currentTime;
    const previousMediaTime = lastObservedMediaTimeRef.current;
    const creditedDelta = getCreditedWatchDelta(previousMediaTime, time, isPlaying);
    lastObservedMediaTimeRef.current = time;
    if (creditedDelta > 0) {
      creditedWatchSecondsRef.current = Math.min(3600, creditedWatchSecondsRef.current + creditedDelta);
      if (!profilePosterCandidateDispatchedRef.current && creditedWatchSecondsRef.current >= 8) {
        profilePosterCandidateDispatchedRef.current = true;
        window.dispatchEvent(new CustomEvent('nexora:qualified-video-watch', {
          detail: { postId: post.id, currentTime: time },
        }));
      }
      if (creditedWatchSecondsRef.current - lastWatchSignalWriteRef.current >= 3) {
        lastWatchSignalWriteRef.current = creditedWatchSecondsRef.current;
        recordReelSignal(post.id, { watchedSeconds: Math.floor(creditedWatchSecondsRef.current) }, currentUser?.id);
        if (currentUser?.id && hasAnalyticsObservationConsent()) {
          const recordHeartbeat = httpsCallable(getFunctions(app), 'recordVideoWatchHeartbeat');
          void recordHeartbeat({
            postId: post.id,
            sessionId: serverWatchSessionId,
            positionSeconds: Math.floor(time * 10) / 10,
          }).catch(() => {
            // Server-side watch analytics is best effort and never blocks playback.
          });
        }
        trackClientObservation({
          eventType: 'video_watch_progress',
          eventId: `${post.id}:watch:${Math.floor(creditedWatchSecondsRef.current / 5)}:${Date.now()}`,
          entityType: 'post',
          entityId: post.id,
          properties: {
            watchedSeconds: Math.floor(creditedWatchSecondsRef.current),
            durationSeconds: Number.isFinite(duration) ? Math.floor(duration) : 0,
          },
        });
      }
    }

    // Throttle React state update to ~250ms interval to prevent 60fps re-renders
    if (Math.abs(time - lastStateTimeRef.current) >= 0.25) {
      lastStateTimeRef.current = time;
      setCurrentTime(time);
    }

    // Throttle localStorage write to at most once every 4 seconds to eliminate main-thread storage locks
    if (Math.abs(time - lastSavedPosTimeRef.current) >= 4.0) {
      lastSavedPosTimeRef.current = time;
      globalVideoPlaybackManager.savePosition(finalVideoUrl, time);
    }

    // A seek or loop is not watch time. Completion is credited only after
    // meaningful playback has actually elapsed during this player session.
    if (time < 0.5 && lastTimeRef.current > duration - 1.5 && duration > 0 && watchCompletedRef.current) {
      watchCompletedRef.current = false;
      recordReelReplay(post.id, currentUser?.id);
      trackClientObservation({
        eventType: 'video_replayed',
        eventId: `${post.id}:replay:${Date.now()}`,
        entityType: 'post',
        entityId: post.id,
        properties: {
          watchedSeconds: Math.floor(creditedWatchSecondsRef.current),
          durationSeconds: Math.floor(duration),
        },
      });
    }
    lastTimeRef.current = time;

    // Detect complete watch
    if (duration > 0 && time > duration - 0.5
      && creditedWatchSecondsRef.current >= Math.min(3, duration * 0.5)) {
      if (!watchCompletedRef.current) {
        watchCompletedRef.current = true;
        recordRecommendationEvent('watch_complete', { tags: post.tags, creatorId: post.userId, creatorUsername: post.username });
        trackClientObservation({
          eventType: 'video_completed',
          eventId: `${post.id}:complete:${Date.now()}`,
          entityType: 'post',
          entityId: post.id,
          properties: {
            watchedSeconds: Math.floor(creditedWatchSecondsRef.current),
            durationSeconds: Math.floor(duration),
          },
        });
        recordReelSignal(post.id, { completed: true, watchedSeconds: Math.floor(creditedWatchSecondsRef.current) }, currentUser?.id);
      }
    }

    // Count a genuine video view after one second of forward playback.
    // This is deliberately independent of optional analytics consent.
    if (creditedWatchSecondsRef.current >= 1
      && !viewLoggedRef.current
      && !publicViewRequestInFlightRef.current
      && Date.now() - lastPublicViewAttemptAtRef.current >= 10_000
      && Date.now() >= publicViewRetryAfterRef.current) {
      logToWatchHistory();
      recordReelSignal(post.id, { watchedSeconds: Math.floor(creditedWatchSecondsRef.current) }, currentUser?.id);
      // Public view totals are essential product metrics, not optional analytics.
      // The server stores only a per-viewer/post/day marker and aggregate count.
      // Use Firebase's authenticated identity for the server callable. The
      // local profile cache can briefly be stale during auth restoration.
      const authenticatedUser = auth.currentUser;
      if (authenticatedUser) {
        const requestViewSessionId = viewSessionIdRef.current;
        publicViewRequestInFlightRef.current = true;
        lastPublicViewAttemptAtRef.current = Date.now();
        void authenticatedUser.getIdToken()
          .then(token => fetch(apiRequestUrl('api/social/post-view'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ postId: post.id, kind: 'video', viewSessionId: requestViewSessionId }),
          }))
          .then(async response => {
            if (!response.ok) throw new Error(`Post view request failed (${response.status}).`);
            return await response.json() as { counted?: boolean; views?: number };
          })
          .then(payload => {
            if (viewSessionIdRef.current === requestViewSessionId) viewLoggedRef.current = true;
            if (Number.isSafeInteger(payload?.views) && (payload.views as number) >= 0) {
              window.dispatchEvent(new CustomEvent('nexora-post-views-updated', {
                detail: { postId: post.id, views: payload.views },
              }));
            }
          }).catch(() => {
            // A failed request from a previous viewing session must not throttle
            // the next deliberate reopen of this video.
            if (viewSessionIdRef.current !== requestViewSessionId) return;
            publicViewRetryAttemptRef.current = Math.min(6, publicViewRetryAttemptRef.current + 1);
            publicViewRetryAfterRef.current = Date.now() + getPublicVideoViewRetryDelayMs(publicViewRetryAttemptRef.current);
          }).finally(() => {
            publicViewRequestInFlightRef.current = false;
          });
      } else {
        viewLoggedRef.current = true;
      }


    }
  };

  // Add video metadata to Watch History in localStorage
  const logToWatchHistory = () => {
    try {
      const historyKey = `nexora_watch_history_${encodeURIComponent(currentUser?.id || 'guest')}`;
      const historyJson = localStorage.getItem(historyKey);
      let historyList = historyJson ? JSON.parse(historyJson) : [];
      
      // Filter existing item to move to top of queue
      historyList = historyList.filter((item: any) => item.postId !== post.id);
      
      const newItem = {
        postId: post.id,
        videoUrl,
        username: post.username,
        name: post.name,
        avatar: post.avatar,
        content: post.content,
        timestamp: Date.now(),
        duration: videoRef.current?.duration || 0,
        progress: videoRef.current?.currentTime || 0
      };
      
      historyList.unshift(newItem);
      // Cap at 15 items
      if (historyList.length > 15) historyList.pop();
      
      localStorage.setItem(historyKey, JSON.stringify(historyList));
      // Dispatch event to refresh Watch History lists in UI
      window.dispatchEvent(new CustomEvent('update-watch-history'));
    } catch (e) {
      console.error("Watch history saving issue", e);
    }
  };

  // Periodic triggers for watch history updates
  useEffect(() => {
    if (currentTime > 0 && Math.floor(currentTime) % 3 === 0) {
      // Periodic save current progress to watch history if already logged
      if (viewLoggedRef.current) {
        logToWatchHistory();
      }
    }
  }, [currentTime]);

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;

    // Read the media element's actual state rather than React state, which can
    // lag behind native WebView playback events after a tap.
    if (!video.paused && !video.ended) {
      globalVideoPlaybackManager.pause(playerId);
      setIsPlaying(false);
      setShowPlayStateIndicator('pause');
    } else {
      // Only restart after a genuinely completed playback. React's duration
      // state can briefly be zero/stale while native metadata is settling;
      // comparing currentTime against that state incorrectly rewound paused
      // videos to the beginning on the next tap.
      const mediaDuration = video.duration;
      const hasReachedEnd = video.ended
        || (Number.isFinite(mediaDuration) && mediaDuration > 0 && video.currentTime >= mediaDuration - 0.05);
      if (showPostRoll || hasReachedEnd) {
        video.currentTime = 0;
        setCurrentTime(0);
        setShowPostRoll(false);
      }
      // Preserve the media element's exact position when resuming.
      globalVideoPlaybackManager.play(playerId, video, finalVideoUrl)
        .then((played) => {
          if (played) {
            setIsPlaying(true);
            setShowPlayStateIndicator('play');
          }
        });
    }
    if (playStateIndicatorTimeoutRef.current) clearTimeout(playStateIndicatorTimeoutRef.current);
    playStateIndicatorTimeoutRef.current = setTimeout(() => {
      setShowPlayStateIndicator(null);
      playStateIndicatorTimeoutRef.current = null;
    }, 600);
  };

  const handleVideoEnded = () => {
    if (currentUser?.id && hasAnalyticsObservationConsent()
      && creditedWatchSecondsRef.current - lastWatchSignalWriteRef.current >= 1) {
      lastWatchSignalWriteRef.current = creditedWatchSecondsRef.current;
      const recordHeartbeat = httpsCallable(getFunctions(app), 'recordVideoWatchHeartbeat');
      void recordHeartbeat({
        postId: post.id,
        sessionId: serverWatchSessionId,
        positionSeconds: Math.floor((videoRef.current?.currentTime || 0) * 10) / 10,
      }).catch(() => {
        // Final watch credit is best effort and never blocks playback completion.
      });
    }
    setIsPlaying(false);
    setShowPostRoll(true);
    if (postRollTimeoutRef.current) clearTimeout(postRollTimeoutRef.current);
    postRollTimeoutRef.current = setTimeout(() => setShowPostRoll(false), 5000);
  };

  // Gesture controls temporarily disabled during Nexora stability pass.
  const handleStartHold = (e: React.MouseEvent) => {
    // Disabled during gesture clearance pass
  };

  const handleReleaseHold = () => {
    // Disabled during gesture clearance pass
  };

  // Variables to hold swipe state (preserved for future restoration)
  const isDraggingVerticalRef = useRef(false);
  const initialVolumeRef = useRef(80);
  const initialBrightnessRef = useRef(100);
  const hudTimeoutRef = useRef<any>(null);
  const touchStartTimeRef = useRef<number>(0);

  // Helper to show HUD temporarily (disabled during gesture clearance pass)
  const triggerHud = (type: 'volume' | 'brightness', value: number) => {
    // Disabled during gesture clearance pass
  };

  const resetControlsTimeout = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    if (isPlaying) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000); // 3 seconds autohide when playing
    }
  };

  useEffect(() => {
    resetControlsTimeout();
    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, [isPlaying]);

  // Native short-form video gestures: one tap toggles playback; double taps
  // seek by five seconds on either edge or spark in the centre. A third tap
  // in the same burst is ignored instead of becoming a stray single tap.
  const handleTapOrGesture = (clientX: number, clientY: number) => {
    const now = Date.now();
    if (now - lastGestureAtRef.current < 420) return;

    if (lastTapRef.current && now - lastTapRef.current < 280) {
      if (singleTapTimeoutRef.current) clearTimeout(singleTapTimeoutRef.current);
      singleTapTimeoutRef.current = null;
      lastTapRef.current = 0;
      lastGestureAtRef.current = now;

      const bounds = containerRef.current?.getBoundingClientRect();
      const relativeX = bounds && bounds.width > 0
        ? (clientX - bounds.left) / bounds.width
        : 0.5;

      if (relativeX < 0.34 || relativeX > 0.66) {
        const video = videoRef.current;
        if (video && Number.isFinite(video.duration)) {
          const delta = relativeX < 0.34 ? -5 : 5;
          const nextTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
          video.currentTime = nextTime;
          setCurrentTime(nextTime);
        }
        return;
      }

      if (!post.isLikedByUser) { onSpark(); playNexoraSound('social.spark'); }
      recordReelSignal(post.id, { liked: true }, currentUser?.id);
      setHeartPosition({ x: clientX, y: clientY });
      setShowDoubleTapHeart(true);
      if (doubleTapHeartTimeoutRef.current) clearTimeout(doubleTapHeartTimeoutRef.current);
      doubleTapHeartTimeoutRef.current = window.setTimeout(() => {
        setShowDoubleTapHeart(false);
        doubleTapHeartTimeoutRef.current = null;
      }, 700);
      return;
    }

    lastTapRef.current = now;
    singleTapTimeoutRef.current = window.setTimeout(() => {
      if (lastTapRef.current !== now) return;
      lastTapRef.current = 0;
      singleTapTimeoutRef.current = null;
      togglePlayback();
    }, 280);
  };

  // Handle quick actions from sheet / menu
  const handleQuickAction = (actionId: string) => {
    setIsQuickActionsOpen(false);
    switch (actionId) {
      case 'download':
        handleSimulateDownload();
        break;
      case 'save':
        handleSaveToCollection('Favorites');
        break;
      case 'copy-link':
        try {
          const text = `${window.location.origin}/post/${post.id}`;
          navigator.clipboard.writeText(text);
        } catch (e) {}
        window.dispatchEvent(new CustomEvent('toast', { detail: '📋 Post link copied to clipboard!' }));
        break;
      case 'edit-caption':
        const newCaption = prompt('Edit caption:', post.content);
        if (newCaption !== null && newCaption.trim() !== '') {
          window.dispatchEvent(new CustomEvent('nexora-edit-caption', { detail: { postId: post.id, newCaption } }));
        }
        break;
      case 'archive':
        const archiveState = !post.isArchived;
        window.dispatchEvent(new CustomEvent('nexora-archive-post', { detail: { postId: post.id, archiveState } }));
        break;
      case 'delete':
        if (confirm('Are you sure you want to delete this post? This action cannot be undone.')) {
          window.dispatchEvent(new CustomEvent('nexora-delete-post', { detail: { postId: post.id } }));
        }
        break;
      case 'not-interested':
        recordReelSignal(post.id, { notInterested: true }, currentUser?.id);
        onNotInterested?.();
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Post marked as not interested.' }));
        break;
      case 'hide-post':
        onHidePost?.();
        break;
      case 'report':
        onReportPost?.();
        break;
      default:
        break;
    }
  };

  // Passive touch event listeners ensuring native vertical scrolling has absolute priority on mobile/Android
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const onTouchStart = (e: TouchEvent) => {
      const target = e.target;
      // Buttons, menus, inputs and sheets own their taps. Do not also interpret
      // their touch events as video pause/spark/seek gestures.
      if (target instanceof Element && target.closest(
        'button, a, input, textarea, select, [role="button"], [data-video-gesture-ignore]'
      )) {
        touchStartRef.current = null;
        return;
      }
      touchStartTimeRef.current = Date.now();
      const touch = e.touches[0];
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchStartRef.current) return;
      const touch = e.touches[0];
      const deltaX = Math.abs(touch.clientX - touchStartRef.current.x);
      const deltaY = Math.abs(touch.clientY - touchStartRef.current.y);
      if (deltaX > 10 || deltaY > 10) {
        touchStartRef.current = null;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchStartRef.current) return;
      const target = e.target;
      if (target instanceof Element && target.closest(
        'button, a, input, textarea, select, [role="button"], [data-video-gesture-ignore]'
      )) {
        touchStartRef.current = null;
        return;
      }
      const duration = Date.now() - touchStartTimeRef.current;
      const endTouch = e.changedTouches[0];
      const deltaX = Math.abs(endTouch.clientX - touchStartRef.current.x);
      const deltaY = Math.abs(endTouch.clientY - touchStartRef.current.y);

      if (duration < 280 && deltaX < 8 && deltaY < 8) {
        handleTapOrGesture(endTouch.clientX, endTouch.clientY);
      }

      touchStartRef.current = null;
    };

    element.addEventListener('touchstart', onTouchStart, { passive: true });
    element.addEventListener('touchmove', onTouchMove, { passive: true });
    element.addEventListener('touchend', onTouchEnd, { passive: true });
    const onTouchCancel = () => {
      touchStartRef.current = null;
      if (singleTapTimeoutRef.current) clearTimeout(singleTapTimeoutRef.current);
      singleTapTimeoutRef.current = null;
      lastTapRef.current = 0;
    };

    element.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [isMuted, autoplayBlocked]);

  // Seek bar scrub action
  const handleScrubChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!videoRef.current) return;
    const seekTo = parseFloat(e.target.value);
    videoRef.current.currentTime = seekTo;
    setCurrentTime(seekTo);
  };


  // Recover silently while the viewer remains on this video. Backoff is bounded,
  // but retries are never capped, so transient failures and expired signatures
  // cannot permanently strand a published post.
  const scheduleAutomaticPlaybackRetry = () => {
    if (playbackRetryTimerRef.current) clearTimeout(playbackRetryTimerRef.current);
    const attempt = playbackRetryAttemptRef.current++;
    const delay = Math.min(30_000, 1_000 * (2 ** Math.min(attempt, 5)));
    playbackRetryTimerRef.current = setTimeout(() => {
      playbackRetryTimerRef.current = null;
      if (isReleased || isActive === false || (!isVisible && isActive === undefined)) return;
      // Do not keep firing failed requests while the device is offline. The
      // online listener below resumes this stream immediately on reconnection.
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsBuffering(true);
        return;
      }
      setIsReady(false);
      setIsBuffering(true);
      if (post.mediaAssetId && !isR2GatewayMedia) setPlaybackRefreshKey(key => key + 1);
      else videoRef.current?.load();
    }, delay);
  };

  const handleVideoFailure = () => {
    wasPlayingBeforeFailureRef.current = isPlaying || isActive !== false;
    setIsReady(false);
    setIsBuffering(true);
    setIsPlaying(false);
    scheduleAutomaticPlaybackRetry();
  };

  const handleVideoCanPlay = () => {
    markVideoReady();
    playbackRetryAttemptRef.current = 0;
    if (playbackRetryTimerRef.current) {
      clearTimeout(playbackRetryTimerRef.current);
      playbackRetryTimerRef.current = null;
    }
    if (wasPlayingBeforeFailureRef.current && isActive !== false && isVisible && videoRef.current) {
      wasPlayingBeforeFailureRef.current = false;
      globalVideoPlaybackManager.play(playerId, videoRef.current, finalVideoUrl).catch(() => {});
    }
  };

  useEffect(() => () => {
    if (playbackRetryTimerRef.current) clearTimeout(playbackRetryTimerRef.current);
  }, []);

  useEffect(() => {
    if (isReleased || isActive === false) {
      if (playbackRetryTimerRef.current) clearTimeout(playbackRetryTimerRef.current);
      playbackRetryTimerRef.current = null;
      return;
    }
    if (wasPlayingBeforeFailureRef.current && !playbackRetryTimerRef.current) scheduleAutomaticPlaybackRetry();
  }, [isActive, isReleased, isVisible]);

  // Add the post URL to a bookmark collection
  const handleSaveToCollection = (collection: string) => {
    localStorage.setItem(`nexora_saved_mapping_${post.id}`, collection);
    setSavedCollectionForThis(collection);
    recordRecommendationEvent('save', { tags: post.tags, creatorId: post.userId, creatorUsername: post.username });

    // Record list of posts inside this collection
    try {
      const savedCollectionPosts = localStorage.getItem(`nexora_col_posts_${collection}`);
      const postsList = savedCollectionPosts ? JSON.parse(savedCollectionPosts) : [];
      
      if (!postsList.some((p: any) => p.id === post.id)) {
        postsList.push({
          id: post.id,
          username: post.username,
          name: post.name,
          avatar: post.avatar,
          content: post.content,
          videoUrl,
          likes: post.likes
        });
        localStorage.setItem(`nexora_col_posts_${collection}`, JSON.stringify(postsList));
      }
      
      window.dispatchEvent(new CustomEvent('toast', { detail: `📂 Saved video to "${collection}" successfully!` }));
      window.dispatchEvent(new CustomEvent('update-collections'));
    } catch (err) {
      console.error(err);
    }
    setShowSaveModal(false);
  };

  // Create an entirely custom new collection
  const handleCreateNewCollection = () => {
    if (!newCollectionName.trim()) return;
    const updated = [...collections, newCollectionName.trim()];
    setCollections(updated);
    localStorage.setItem('nexora_collections_list', JSON.stringify(updated));
    handleSaveToCollection(newCollectionName.trim());
    setNewCollectionName('');
  };

  // Export a creator-branded copy for the device gallery. The in-app source
  // remains untouched. Progress follows actual rendering and MediaStore writes.
  const handleSimulateDownload = async () => {
    if (!downloadsOn) {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Downloads are restricted for this video.' }));
      return;
    }
    const source = finalVideoUrl || videoUrl;
    if (!source) {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'This video is not available to download yet.' }));
      return;
    }

    if (!beginVideoDownload(post.id, 'Downloading video…')) {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'A video download is already in progress. Wait for it to finish.' }));
      return;
    }

    let exportVideo: HTMLVideoElement | null = null;
    let exportStream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let animationFrame = 0;
    let audioContext: AudioContext | null = null;

    try {
      exportVideo = document.createElement('video');
      exportVideo.crossOrigin = 'anonymous';
      exportVideo.playsInline = true;
      exportVideo.preload = 'auto';
      exportVideo.muted = false;
      exportVideo.src = source;

      await new Promise<void>((resolve, reject) => {
        exportVideo!.onloadedmetadata = () => resolve();
        exportVideo!.onerror = () => reject(new Error('The original video could not be loaded. Check its media access settings and try again.'));
        exportVideo!.load();
      });

      const sourceWidth = exportVideo.videoWidth || 720;
      const sourceHeight = exportVideo.videoHeight || 1280;
      const scale = Math.min(1, 1080 / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(2, Math.floor((sourceWidth * scale) / 2) * 2);
      const height = Math.max(2, Math.floor((sourceHeight * scale) / 2) * 2);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Video export is unavailable on this device.');

      const logoImage = new Image();
      logoImage.src = '/nexora-mark.png';
      await new Promise<void>((resolve, reject) => {
        logoImage.onload = () => resolve();
        logoImage.onerror = () => reject(new Error('NEXORA branding could not be loaded. Please retry.'));
      });

      // Check browser capabilities before invoking captureStream; older WebViews
      // may not expose it at all, and calling it first would throw a vague TypeError.
      if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
        throw new Error('Branded video export is not supported by this browser. Please update Nexora or use a supported device.');
      }
      const canvasStream = canvas.captureStream(30);
      exportStream = canvasStream;
      let audioDestination: MediaStreamAudioDestinationNode | null = null;
      try {
        audioContext = new AudioContext();
        audioDestination = audioContext.createMediaStreamDestination();
        const videoAudio = audioContext.createMediaElementSource(exportVideo);
        videoAudio.connect(audioDestination);
        const audioTrack = audioDestination.stream.getAudioTracks()[0];
        if (audioTrack) canvasStream.addTrack(audioTrack);
        await audioContext.resume();
      } catch (audioError) {
        console.warn('[NEXORA] Web Audio capture is unavailable; trying native media-stream audio.', audioError);
        try {
          const sourceStream = (exportVideo as any).captureStream?.() || (exportVideo as any).mozCaptureStream?.();
          sourceStream?.getAudioTracks().forEach((track: MediaStreamTrack) => canvasStream.addTrack(track));
        } catch (fallbackAudioError) {
          console.warn('[NEXORA] Source audio could not be attached to this export.', fallbackAudioError);
        }
      }

      const mimeType = ['video/mp4;codecs=h264,aac', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus']
        .find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('This device does not support branded video export.');

      recorder = new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 5_000_000 });
      const chunks: BlobPart[] = [];
      const recording = new Promise<Blob>((resolve, reject) => {
        recorder!.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder!.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
        recorder!.onerror = () => reject(new Error('Video encoding failed. Please retry the download.'));
      });

      const creatorLabel = `@${post.username || 'creator'}`;
      const creatorVerified = post.identityVerified === true || post.isVerified === true;
      const positions = (labelWidth: number, labelHeight: number): Array<[number, number]> => [
        [24, 24],
        [width - labelWidth - 24, 24],
        [24, height - labelHeight - 24],
        [width - labelWidth - 24, height - labelHeight - 24],
      ];

      const drawCreatorWatermark = (elapsedSeconds: number) => {
        const fontSize = Math.max(13, Math.round(width * 0.023));
        const labelHeight = Math.max(34, Math.round(width * 0.065));
        context.save();
        context.font = `700 ${fontSize}px Arial`;
        const labelWidth = Math.min(width - 48, context.measureText(creatorLabel).width + labelHeight + 28);
        const [x, y] = positions(labelWidth, labelHeight)[Math.floor(elapsedSeconds / 5) % 4];
        context.globalAlpha = 0.68;
        context.fillStyle = 'rgba(5,9,20,.68)';
        context.fillRect(x, y, labelWidth, labelHeight);
        const logoSize = labelHeight - 12;
        context.drawImage(logoImage, x + 6, y + 6, logoSize, logoSize);
        context.fillStyle = '#fff';
        context.textBaseline = 'middle';
        context.textAlign = 'left';
        context.fillText(creatorLabel, x + labelHeight, y + labelHeight / 2, labelWidth - labelHeight - 8);
        if (creatorVerified) {
          const badgeX = Math.min(x + labelWidth - 10, x + labelHeight + context.measureText(creatorLabel).width + 14);
          context.beginPath();
          context.arc(badgeX, y + labelHeight / 2, Math.max(5, fontSize * 0.42), 0, Math.PI * 2);
          context.fillStyle = '#7138ff';
          context.fill();
          context.strokeStyle = '#fff';
          context.lineWidth = 1.8;
          context.beginPath();
          context.moveTo(badgeX - 4, y + labelHeight / 2);
          context.lineTo(badgeX - 1, y + labelHeight / 2 + 3);
          context.lineTo(badgeX + 4, y + labelHeight / 2 - 3);
          context.stroke();
        }
        context.restore();
      };

      const drawOutroFrame = (elapsedSeconds: number) => {
        context.save();
        context.fillStyle = '#050914';
        context.fillRect(0, 0, width, height);
        const glow = context.createRadialGradient(width / 2, height / 2, 12, width / 2, height / 2, Math.max(width, height) * 0.65);
        glow.addColorStop(0, 'rgba(113,56,255,.22)');
        glow.addColorStop(1, 'rgba(5,9,20,0)');
        context.fillStyle = glow;
        context.fillRect(0, 0, width, height);
        const shake = Math.sin(elapsedSeconds * 28) * Math.max(1.5, width * 0.004);
        const introProgress = Math.min(1, Math.max(0, elapsedSeconds / 0.6));
        const introEase = 1 - Math.pow(1 - introProgress, 3);
        context.translate(width / 2 + shake, height / 2);
        context.rotate(Math.sin(elapsedSeconds * 24) * 0.035);
        context.scale(0.82 + introEase * 0.18, 0.82 + introEase * 0.18);
        context.globalAlpha = introEase;
        const logoSize = Math.min(width * 0.22, height * 0.14, 120);
        context.drawImage(logoImage, -logoSize / 2, -logoSize * 1.05, logoSize, logoSize);
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = '#fff';
        context.font = `900 ${Math.max(25, Math.round(width * 0.075))}px Arial`;
        context.fillText('NEXORA', 0, logoSize * 0.22);
        context.fillStyle = '#c4b5fd';
        context.font = `700 ${Math.max(14, Math.round(width * 0.033))}px Arial`;
        context.fillText(creatorLabel, 0, logoSize * 0.62);
        if (creatorVerified) {
          const handleWidth = context.measureText(creatorLabel).width;
          const badgeRadius = Math.max(6, Math.round(width * 0.012));
          const badgeX = handleWidth / 2 + badgeRadius + 7;
          const badgeY = logoSize * 0.62;
          context.beginPath();
          context.arc(badgeX, badgeY, badgeRadius, 0, Math.PI * 2);
          context.fillStyle = '#7138ff';
          context.fill();
          context.strokeStyle = '#fff';
          context.lineWidth = Math.max(1.5, badgeRadius * 0.22);
          context.beginPath();
          context.moveTo(badgeX - badgeRadius * 0.48, badgeY);
          context.lineTo(badgeX - badgeRadius * 0.12, badgeY + badgeRadius * 0.34);
          context.lineTo(badgeX + badgeRadius * 0.5, badgeY - badgeRadius * 0.38);
          context.stroke();
        }
        context.fillStyle = '#f5f3ff';
        context.font = `600 ${Math.max(13, Math.round(width * 0.026))}px Arial`;
        context.fillText(`Follow ${creatorLabel} on Nexora`, 0, logoSize * 1.02, width * 0.86);
        context.fillStyle = 'rgba(196,181,253,.78)';
        context.font = `500 ${Math.max(10, Math.round(width * 0.018))}px Arial`;
        context.fillText("THE WORLD'S LIVING SOCIAL NETWORK", 0, logoSize * 1.38, width * 0.9);
        context.restore();
      };

      let lastReportedProgress = 1;
      const drawFrame = () => {
        if (!exportVideo || !context) return;
        context.save();
        context.filter = 'none';
        context.clearRect(0, 0, width, height);
        context.drawImage(exportVideo, 0, 0, width, height);
        drawCreatorWatermark(exportVideo.currentTime || 0);
        context.restore();

        const duration = Number.isFinite(exportVideo.duration) ? exportVideo.duration : 0;
        if (duration > 0) {
          const progress = Math.min(70, 1 + Math.floor((exportVideo.currentTime / duration) * 69));
          if (progress > lastReportedProgress) {
            lastReportedProgress = progress;
            updateVideoDownload(progress, 'Downloading video…');
          }
        }
        if (!exportVideo.ended && !exportVideo.paused) animationFrame = requestAnimationFrame(drawFrame);
      };

      recorder.start(250);
      const ended = new Promise<void>((resolve, reject) => {
        exportVideo!.addEventListener('ended', () => resolve(), { once: true });
        exportVideo!.addEventListener('error', () => reject(new Error('The video stopped before the branded copy was complete.')), { once: true });
      });
      await exportVideo.play();
      updateVideoDownload(1, 'Downloading video…');
      drawFrame();
      await ended;
      if (animationFrame) cancelAnimationFrame(animationFrame);

      updateVideoDownload(71, 'Downloading video…');
      if (!audioContext || !audioDestination) {
        throw new Error('The NEXORA closing sound could not be added to this download.');
      }
      const sonicResponse = await fetch('/sounds/nexora-sonic-logo.mp3');
      if (!sonicResponse.ok) throw new Error('The NEXORA closing sound could not be loaded. Please retry.');
      let sonicBuffer: AudioBuffer;
      try {
        sonicBuffer = await audioContext.decodeAudioData(await sonicResponse.arrayBuffer());
      } catch {
        throw new Error('The NEXORA closing sound could not be decoded. Please retry.');
      }
      const sonicSource = audioContext.createBufferSource();
      sonicSource.buffer = sonicBuffer;
      sonicSource.connect(audioDestination);
      sonicSource.start(audioContext.currentTime);
      const outroDurationSeconds = Math.max(2.5, sonicBuffer.duration);
      const outroStartedAt = performance.now();
      await new Promise<void>(resolve => {
        const drawOutro = () => {
          const elapsed = (performance.now() - outroStartedAt) / 1000;
          drawOutroFrame(elapsed);
          const progress = Math.min(76, 71 + Math.floor((elapsed / outroDurationSeconds) * 5));
          if (progress > lastReportedProgress) {
            lastReportedProgress = progress;
            updateVideoDownload(progress, 'Downloading video…');
          }
          if (elapsed < outroDurationSeconds) animationFrame = requestAnimationFrame(drawOutro);
          else resolve();
        };
        drawOutro();
      });

      if (recorder.state !== 'inactive') recorder.stop();
      const brandedBlob = await recording;
      if (!brandedBlob.size) throw new Error('The branded video export was empty.');

      // Web and Android now share the exact same branded render. Only the final
      // delivery step differs: browser download on web, MediaStore on Android.
      if (!Capacitor.isNativePlatform()) {
        const extension = brandedBlob.type.includes('mp4') ? 'mp4' : 'webm';
        const filename = `NEXORA_${(post.username || 'creator').replace(/[^a-z0-9_-]/gi, '_')}_${post.id || Date.now()}.${extension}`;
        updateVideoDownload(90, 'Downloading video…');
        const objectUrl = URL.createObjectURL(brandedBlob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
        finishVideoDownload(true, 'Download started');
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Video download started.' }));
        return;
      }

      updateVideoDownload(77, 'Downloading video…');
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onprogress = event => {
          if (event.lengthComputable) {
            const progress = 77 + Math.round((event.loaded / Math.max(1, event.total)) * 7);
            updateVideoDownload(Math.min(84, progress), 'Downloading video…');
          }
        };
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Could not prepare the video for device storage.'));
        reader.readAsDataURL(brandedBlob);
      });

      updateVideoDownload(85, 'Downloading video…');
      const progressListener = await NexoraMedia.addListener?.('videoSaveProgress', event => {
        const progress = 85 + Math.round((Math.min(100, Math.max(0, event.progress)) / 100) * 14);
        updateVideoDownload(progress, 'Downloading video…');
      });
      let result: { saved: boolean; uri?: string };
      try {
        result = await NexoraMedia.saveVideo({
          filename: `NEXORA_${(post.username || 'creator').replace(/[^a-z0-9_-]/gi, '_')}_${post.id || Date.now()}.${brandedBlob.type.includes('mp4') ? 'mp4' : 'webm'}`,
          mimeType: brandedBlob.type,
          base64Data,
        });
      } finally {
        await progressListener?.remove();
      }
      if (!result?.saved) throw new Error('Android did not confirm that the video was saved.');
      finishVideoDownload(true, 'Saved to your gallery');
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Video saved to Movies/NEXORA.' }));
    } catch (error) {
      console.error('[NEXORA] Branded video export failed:', error);
      const message = "Couldn't download this video. Please try again.";
      window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      finishVideoDownload(false, message);
    } finally {
      if (animationFrame) cancelAnimationFrame(animationFrame);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      exportStream?.getTracks().forEach(track => track.stop());
      exportVideo?.pause();
      if (exportVideo) { exportVideo.removeAttribute('src'); exportVideo.load(); }
      if (audioContext && audioContext.state !== 'closed') void audioContext.close().catch(() => undefined);
    }
  };

  const handleOpenFullscreenWithSync = () => {
    if (videoRef.current) {
      (window as any).nexoraFullscreenSync = {
        postId: post.id,
        currentTime: videoRef.current.currentTime,
        isPlaying: isPlaying,
        isMuted: isMuted,
        videoElement: videoRef.current,
        onClose: (finalTime: number, finalIsPlaying: boolean, finalIsMuted: boolean) => {
          if (videoRef.current) {
            videoRef.current.currentTime = finalTime;
            setIsMuted(finalIsMuted);
            videoRef.current.muted = finalIsMuted;
            if (finalIsPlaying) {
              videoRef.current.play().catch(() => {});
              setIsPlaying(true);
            } else {
              videoRef.current.pause();
              setIsPlaying(false);
            }
          }
        }
      };
    }
    onOpenFullscreen();
  };

  return (
    <div 
      ref={containerRef}
      onMouseDown={handleStartHold}
      onMouseUp={handleReleaseHold}
      onMouseLeave={handleReleaseHold}
      className="nx-video-frame relative overflow-hidden bg-black select-none group w-full flex items-center justify-center animate-fade-in touch-pan-y"
    >
       {/* Absolute Video Frame */}
       {finalVideoUrl ? (
          <>
            {/* Soft Ambient Contrast Gradients for Controls Readability */}
            <div className="bg-gradient-to-t from-black/90 via-black/25 to-transparent absolute bottom-0 inset-x-0 h-52 pointer-events-none z-10" />
            <div className="bg-gradient-to-l from-black/55 via-transparent to-transparent absolute right-0 inset-y-0 w-28 pointer-events-none z-10" />
            
            {/* Ambient dimming for inactive video slides without obscuring posters */}
            {typeof isActive === 'boolean' && !isActive && (
              <div className="absolute inset-0 bg-black/40 z-20 pointer-events-none transition-opacity duration-300" />
            )}

            {posterUrl && (
              <img
                src={posterUrl}
                alt=""
                aria-hidden="true"
                loading={(isActive || shouldPreload) ? 'eager' : 'lazy'}
                decoding="async"
                className="nx-video-poster z-[3] pointer-events-none"
                style={{ opacity: isReady ? 0 : 1 }}
                onError={(event) => {
                  // A failed poster must never expose the browser's broken-image glyph.
                  event.currentTarget.style.display = 'none';
                  videoRef.current?.removeAttribute('poster');
                }}
              />
            )}
            <video
              ref={videoRef}
              src={isReleased ? undefined : ((isActive ?? true) || shouldPreload ? finalVideoUrl : undefined)}
              poster={shouldLoadVideoPoster({ isActive, isNearby, shouldPreload, isReleased }) ? (posterUrl || undefined) : undefined}
              playsInline
              preload={isReleased ? "none" : (preloadMode || ((isNearby || shouldPreload) ? "auto" : "none"))}
              muted={isMuted}
              // Prevent the browser/WebView's native video-click action from
              // independently toggling playback (which can restart at 0).
              // All taps are handled by the gesture controller on the frame.
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              onLoadStart={() => { setIsReady(false); setIsBuffering(true); }}
              onLoadedMetadata={handleLoadedMetadata}
              onLoadedData={markVideoReady}
              onCanPlay={handleVideoCanPlay}
              onTimeUpdate={handleTimeUpdate}
              onWaiting={() => setIsBuffering(true)}
              onPlaying={() => { markVideoReady(); setIsPlaying(true); }}
              onError={handleVideoFailure}
              onStalled={() => setIsBuffering(true)}
              onAbort={() => setIsBuffering(false)}
              onEnded={handleVideoEnded}
              // Never expose the raw source through the browser's native "Save video as"
              // menu. All supported downloads must use the branded MediaRecorder export.
              onContextMenu={(event) => event.preventDefault()}
              onDragStart={(event) => event.preventDefault()}
              controlsList="nodownload noremoteplayback"
              disablePictureInPicture
              draggable={false}
              className="nx-video-element relative z-[2] block w-full h-full max-h-none object-cover cursor-pointer transition-opacity duration-200"
              style={{ filter: `brightness(${brightnessLevel}%)`, opacity: isReady ? 1 : 0 }}
            />
            {/* Published videos remain completely clean. NEXORA branding is
                applied only to the exported download, never to playback. */}
            {isBuffering && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/10 pointer-events-none z-10 animate-fade-in">
                <div className="rounded-full bg-black/55 px-3 py-2 backdrop-blur-md"><NexoraLoader size="sm" center={true} /></div>
              </div>
            )}

             {/* Keep the sound control available on standard players, but leave immersive
                 viewer top space for the related-content search card. */}
             {!hideTopRightSoundControl && (
               <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20">
                 <button
                   onClick={(e) => { e.stopPropagation(); handleVolumeToggle(); }}
                   className="p-2.5 bg-black/40 hover:bg-black/70 backdrop-blur-md rounded-full text-white border border-white/10 transition-all cursor-pointer shadow-lg active:scale-95"
                   title={isMuted ? "Unmute sound" : "Mute sound"}
                   aria-label={isMuted ? "Unmute sound" : "Mute sound"}
                 >
                   {isMuted ? <VolumeX className="w-4 h-4 text-white/80" /> : <Volume2 className="w-4 h-4 text-white" />}
                 </button>
               </div>
             )}

             {/* Engagement actions are rendered in the shared horizontal feed row below the video. */}

             {/* 4. BOTTOM-LEFT INFORMATION OVERLAY */}
             <div 
               className="absolute z-20 flex flex-col items-start gap-1.5 text-left pointer-events-auto max-w-[70%] sm:max-w-[75%]"
               style={{
                 bottom: "calc(env(safe-area-inset-bottom, 0px) + 24px)",
                 left: 'calc(env(safe-area-inset-left, 0px) + 16px)'
               }}
             >
               {/* Keep creator identity directly above the caption and sound details. */}
               <div className="flex items-center gap-2.5 max-w-full pointer-events-auto mb-1">
                 <button type="button"
                   onClick={(e) => { e.stopPropagation(); if (post.userId) onViewProfile?.(post.userId); }}
                   aria-label={`Open ${post.name}'s profile`}
                   className="flex min-w-0 items-center gap-2 text-left">
                   <span className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border border-white/50 bg-[#211447] shadow-lg">
                     <img
                       src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(post.avatar))}
                       alt=""
                       className="relative z-10 h-full w-full object-cover"
                       loading="lazy"
                       decoding="async"
                       onError={(event) => { event.currentTarget.style.display = 'none'; }}
                     />
                     <span className="absolute inset-0 z-0 flex items-center justify-center text-[11px] font-bold text-violet-100">
                       {(post.name || post.username || 'N').trim().charAt(0).toUpperCase()}
                     </span>
                   </span>
                   <span className="min-w-0">
                     <span className="flex items-center gap-1 text-xs font-bold text-white drop-shadow-md">
                       <span className="truncate">{post.name || post.username}</span>
                       {(post.identityVerified || post.isVerified) && <PurpleVerifiedBadge className="h-3.5 w-3.5 shrink-0" type="default" />}
                     </span>
                     <span className="block truncate text-[10px] text-white/75">@{post.username}</span>
                   </span>
                 </button>
                 {!isOwnPost && onToggleFollow && !isFollowing && (
                   <button type="button" onClick={(e) => { e.stopPropagation(); onToggleFollow(); }}
                     aria-pressed={isFollowing}
                     aria-label={isFollowing ? `Following ${post.username}. Unfollow` : `Follow ${post.username}`}
                     className={`shrink-0 rounded-full border px-3 py-1 text-[10px] font-bold shadow-md transition active:scale-95 ${isFollowing ? "border-white/40 bg-black/45 text-white" : "border-violet-300/60 bg-violet-600 text-white hover:bg-violet-500"}`}>
                     {isFollowing ? "Following" : "Follow"}
                   </button>
                 )}
               </div>

               {/* Search Suggestion if available */}
               {post.searchSuggestion && (
                 <button 
                   onClick={(e) => {
                     e.stopPropagation();
                     window.dispatchEvent(new CustomEvent('toast', { detail: `🔍 Searching: ${post.searchSuggestion}` }));
                   }}
                   className="flex items-center gap-1.5 px-2.5 py-1 mb-0.5 rounded-full bg-black/40 backdrop-blur-md border border-white/10 hover:bg-black/60 transition-colors pointer-events-auto cursor-pointer"
                 >
                   <Search className="w-3 h-3 text-violet-300" />
                   <span className="text-[10px] font-mono text-white tracking-wider">Search • {post.searchSuggestion}</span>
                 </button>
               )}

               {/* Caption & Read More Toggle */}
               {post.content && (
                 <div className="text-xs sm:text-sm text-zinc-100 font-sans leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] pointer-events-auto">
                   <p className={isExpanded ? "" : "line-clamp-2"}>
                     {post.content}
                   </p>
                   {post.content.length > 50 && (
                     <button 
                       onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }} 
                       className="text-[11px] font-mono font-bold text-violet-300 hover:text-white mt-0.5 cursor-pointer"
                     >
                       {isExpanded ? "Show less" : "More"}
                     </button>
                   )}
                 </div>
               )}

               {/* Hashtags */}
               {post.tags && post.tags.length > 0 && (
                 <div className="flex flex-wrap gap-1.5 pointer-events-auto mt-0.5">
                   {post.tags.slice(0, 4).map(tag => (
                     <span
                       key={tag}
                       className="text-[11px] font-mono text-violet-300 hover:text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] font-semibold cursor-pointer"
                       onClick={(e) => {
                         e.stopPropagation();
                         window.dispatchEvent(new CustomEvent('toast', { detail: `🏷️ Filter: #${tag}` }));
                       }}
                     >
                       #{tag}
                     </span>
                   ))}
                 </div>
               )}

               {/* Location if present */}
               {post.location && (
                 <div className="flex items-center gap-1 text-[11px] font-mono text-zinc-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                   <span className="text-pink-400">📍</span>
                   <span>{post.location}</span>
                 </div>
               )}

               {/* Bottom Music Info Indicator */}
               <div 
                 className="flex items-center gap-2 text-xs font-mono text-white/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] mt-1 cursor-pointer hover:text-violet-300 transition-colors pointer-events-auto" 
                 onClick={(e) => { e.stopPropagation(); if (post.soundId) window.dispatchEvent(new CustomEvent('nexora:open-sound', { detail: { soundId: post.soundId } })); }}
               >
                 <div className="w-6 h-6 rounded-full overflow-hidden border border-white/45 bg-black/60 shrink-0 animate-spin-slow shadow-md">
                   <img
                     src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(
                       (post as any).soundCreatorAvatar
                       || (post as any).originalSoundCreatorAvatar
                       || (post as any).soundOwnerAvatar
                       || post.avatar
                     ))}
                     alt=""
                     className="h-full w-full object-cover"
                     loading="lazy"
                     decoding="async"
                     onError={(event) => { event.currentTarget.style.display = 'none'; }}
                   />
                 </div>
                 <span className="truncate max-w-[200px]">
                   {post.soundTitle || `Original Sound - ${post.name}`} {post.soundCreatorUsername ? `· @${post.soundCreatorUsername}` : ''}
                 </span>
               </div>
             </div>

             <VideoBottomSheet
               isOpen={showShareSheet}
               onClose={() => setShowShareSheet(false)}
               post={post}
               onDownload={handleSimulateDownload}
               onSave={() => {}}
               onShare={() => {}}
               onReport={() => {}}
               onNotInterested={() => {}}
               onViewProfile={() => onViewProfile?.(post.userId || '')}
               onFollowToggle={() => onToggleFollow?.()}
               isFollowing={isFollowing}
             />
          </>
         ) : (
         <div className="w-full h-full bg-black/90 flex flex-col items-center justify-center gap-2">
           <NexoraLoader size="md" center={true} />
         </div>
       )}

      {/* Tap for sound overlay */}
      <AnimatePresence>
        {showTapForSound && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              e.stopPropagation();
              handleVolumeToggle(false);
            }}
            className="absolute inset-0 bg-black/30 flex items-center justify-center z-10 cursor-pointer"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-purple-600/95 hover:bg-purple-500/95 backdrop-blur-md px-4 py-2.5 rounded-full border border-purple-400/30 text-white text-xs font-mono font-black uppercase tracking-widest flex items-center gap-2 shadow-lg"
            >
              <VolumeX className="w-4 h-4 animate-bounce" />
              <span>Tap for sound</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hold to Pause Overlay Indicator */}
      {isLongPressing && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-black/80 backdrop-blur-md px-3 py-1 rounded-full text-[10px] font-sans text-zinc-300 font-bold flex items-center gap-1.5 z-20 shadow-lg pointer-events-none tracking-widest uppercase">
          <span>Paused</span>
        </div>
      )}

      {/* DOUBLE TAP ANIMATED SPARK OR HEART */}
      <AnimatePresence>
        {showDoubleTapHeart && (
          <motion.div
            initial={{ scale: 0, opacity: 0, y: -20 }}
            animate={{ scale: [1, 1.3, 1], opacity: [1, 1, 0], y: -50 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            style={{ 
              position: 'absolute',
              left: `${heartPosition.x - 30}px`, 
              top: `${heartPosition.y - 30}px`,
              zIndex: 30
            }}
            className="flex flex-col items-center justify-center leading-none pointer-events-none bg-purple-600/40 backdrop-blur-md p-3.5 rounded-full border border-purple-400/50"
          >
            <Zap className="w-8 h-8 text-pink-400 fill-current drop-shadow-[0_0_15px_rgba(236,72,153,0.8)]" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Play/Pause state tap indicator */}
      <AnimatePresence>
        {showPlayStateIndicator && (
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1.2, opacity: 1 }}
            exit={{ scale: 1.4, opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
          >
            <div className="p-4 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-white shadow-md">
              {showPlayStateIndicator === 'play' ? (
                <Play className="w-6 h-6 fill-current text-white ml-0.5" />
              ) : (
                <Pause className="w-6 h-6 fill-current text-white" />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sleek Central HUD Overlay for Volume/Brightness gesture feedback */}
      <AnimatePresence>
        {hud.visible && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-4 py-3.5 rounded-2xl bg-black/85 backdrop-blur-md border border-white/10 flex flex-col items-center gap-2.5 z-50 shadow-md min-w-[120px]"
          >
            {hud.type === 'brightness' ? (
              <Sun className="w-5 h-5 text-amber-400" />
            ) : (
              <Volume2 className="w-5 h-5 text-violet-400" />
            )}
            <span className="text-[9px] font-mono text-zinc-400 font-bold uppercase tracking-widest">{hud.type}</span>
            <div className="w-20 h-1 bg-white/15 rounded-full overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-violet-500 to-pink-500 transition-all duration-75" 
                style={{ width: `${hud.value}%` }}
              />
            </div>
            <span className="text-xs font-mono text-white font-extrabold">{hud.value}%</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Save to Collection Modal */}
      <AnimatePresence>
        {showSaveModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={(e) => { e.stopPropagation(); setShowSaveModal(false); }}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs z-45 flex items-center justify-center p-4 cursor-pointer"
            >
              <motion.div
                initial={{ scale: 0.95, y: 15 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 15 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm bg-[#0a071d]/95 border border-white/10 p-5 rounded-3xl text-left shadow-md backdrop-blur-xl cursor-default"
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-mono tracking-widest text-[#8B5CF6] font-extrabold uppercase flex items-center gap-1.5">
                    🔖 Save to Collection
                  </span>
                  <button
                    onClick={() => setShowSaveModal(false)}
                    className="p-1 rounded-full hover:bg-white/15 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Collections List */}
                <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1 mb-4">
                  {collections.map((col) => (
                    <button
                      key={col}
                      onClick={() => handleSaveToCollection(col)}
                      className={`w-full p-3 rounded-2xl text-left text-xs font-sans font-semibold flex items-center justify-between transition-all border cursor-pointer ${
                        savedCollectionForThis === col
                          ? 'bg-violet-600/25 border-white/10 text-violet-200'
                          : 'bg-white/5 border-white/5 hover:border-white/10 text-zinc-300 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span>📁</span>
                        <span>{col}</span>
                      </div>
                      {savedCollectionForThis === col && (
                        <Check className="w-3.5 h-3.5 text-violet-400" />
                      )}
                    </button>
                  ))}
                </div>

                {/* Create New Collection Form */}
                <div className="flex gap-2 pt-2 border-t border-white/5">
                  <input
                    type="text"
                    placeholder="New folder name..."
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    className="flex-1 bg-white/5 hover:bg-white/8 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-white/10 font-sans"
                  />
                  <button
                    onClick={handleCreateNewCollection}
                    className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-sans font-extrabold cursor-pointer transition-colors shrink-0"
                  >
                    Create
                  </button>
                </div>
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>


      {/* Nexora Share Sheet */}
      <ShareSheet 
        isOpen={showShareSheet} 
        onClose={() => setShowShareSheet(false)} 
        post={post}
        onShare={(recipientId) => {
          recordRecommendationEvent('share', { tags: post.tags, creatorId: post.userId, creatorUsername: post.username });
        }}
        onSave={() => {
          setShowSaveModal(true);
        }}
      />

      {/* Quick Actions Sheet (Triggered by 5s intentional long press or three-dot button) */}
      <QuickActionsSheet 
        isOpen={isQuickActionsOpen}
        onClose={() => setIsQuickActionsOpen(false)}
        onAction={handleQuickAction}
        isOwnPost={isOwnPost}
        isArchived={post.isArchived}
        compact
      />

      {/* Floating Bottom custom simplified controls block */}
      <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
        {/* More actions stay one tap away; the existing action sheet owns download/save/report actions. */}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setIsQuickActionsOpen(true); }}
          className="p-2 bg-black/60 hover:bg-black/85 border border-white/10 backdrop-blur-md rounded-full text-white transition-all cursor-pointer active:scale-90 shadow-md"
          title="More video actions"
          aria-label="More video actions"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
        {/* Maximize / Fullscreen Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleOpenFullscreenWithSync();
          }}
          className="p-2 bg-black/60 hover:bg-black/85 border border-white/10 backdrop-blur-md rounded-full text-white transition-all cursor-pointer active:scale-90 shadow-md"
          title="Expand Full Immersive Player Mode"
        >
          <Maximize2 className="w-3.5 h-3.5 text-violet-300" />
        </button>
      </div>

      {/* Thin elegant progress bar indicator at the very bottom edge of the player */}
      <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/10 z-10 pointer-events-none">
        <div 
          className="h-full bg-linear-to-r from-violet-600 via-pink-500 to-cyan-400 transition-all duration-100"
          style={{ width: `${(currentTime / (duration || 1)) * 100}%` }}
        />
      </div>

    </div>
  );
}
