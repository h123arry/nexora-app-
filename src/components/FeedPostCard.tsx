import React, { useState, useRef, useEffect } from 'react';
import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { getMotionPreset } from '../utils/motionPresets';
import { 
  Zap, Repeat, Quote, MessageCircle, Bookmark, Play, Pause, Volume2, Send, 
  Globe, CheckCircle, MoreHorizontal, EyeOff, FolderPlus, ShieldAlert, GitBranch, 
  Edit2, UserPlus, VolumeX, Pin, BookOpen, Archive, Trash, Sparkles, 
  BarChart2, Sliders, X, Check, ShieldCheck, Eye
} from 'lucide-react';
import { Post, User } from '../types';
import NexoraVideoPlayer from './NexoraVideoPlayer';
import PurpleVerifiedBadge from './VohVerifiedBadge';
import NexoraImagePlayer from './NexoraImagePlayer';
import VohSummaryButton from './VohSummaryButton';
import RelativeTime from './RelativeTime';
import OriginAttributionPreviewModal from './OriginAttributionPreviewModal';
import OriginAttributionViewer from './OriginAttributionViewer';
import ShareSheet from './ShareSheet';

interface FeedPostCardProps {
  post: Post;
  index: number;
  isActive: boolean;
  activeCommentsPostId: string | null;
  followingIds: string[];
  pinnedPostIds: string[];
  shouldPreload: boolean;
  shouldPreloadImage: boolean;
  isReleased: boolean;
  preloadMode: 'auto' | 'metadata' | 'none';
  currentUser: User | null;
  activeDotsMenuPostId: string | null;
  setActiveDotsMenuPostId: (id: string | null) => void;
  onImpression?: (postId: string) => void;
  onQualifiedPostView?: (postId: string, visibleSeconds: number, isVideo?: boolean) => void | Promise<boolean>;
  onSpark: (postId: string) => void;
  onSave: (postId: string) => void;
  onSharePost?: (postId: string) => void;
  onRepostPost?: (postId: string) => void | Promise<boolean>;
  onQuotePost?: (postId: string) => void;
  onVotePoll?: (postId: string, optionId: string) => void;
  onCommentToggle: (postId: string) => void;
  onToggleFollow?: (userId: string) => void;
  onViewProfile?: (userId: string) => void;
  onViewSound?: (soundId: string) => void;
  setActiveVideoFullscreen: (post: Post) => void;
  setContextualMenuPost: (post: Post) => void;
  setMutedUserIds: React.Dispatch<React.SetStateAction<string[]>>;
  setBlockedUserIds: React.Dispatch<React.SetStateAction<string[]>>;
  setPinnedPostIds: React.Dispatch<React.SetStateAction<string[]>>;
  setHiddenPostIds: React.Dispatch<React.SetStateAction<string[]>>;
  setNotInterestedTags: React.Dispatch<React.SetStateAction<string[]>>;
  setMutedCreatorIds: React.Dispatch<React.SetStateAction<string[]>>;
  handlePublishScheduledPostNow: (postId: string) => void;
  handleBroadcastReaction: (postId: string, emoji: string) => void;
  votedPolls: Record<string, string>;
  selectedTag: string | null;
  setSelectedTag: (tag: string | null) => void;
  setNidaDiagnosticPost: (post: Post) => void;
  setAnalyticsPost: (post: Post) => void;
  setReportingPost: (post: any) => void;
  setShowSaveToCollectionModalId: (id: string | null) => void;
  setViewHistoryPost: (post: Post) => void;
  editingPostId: string | null;
  editingPostContent: string;
  setEditingPostId: (id: string | null) => void;
  setEditingPostContent: (content: string) => void;
  handleSaveEditPost: (postId: string) => void;
  expandedPostIds: string[];
  setExpandedPostIds: React.Dispatch<React.SetStateAction<string[]>>;
}

const FeedPostCardImpl: React.FC<FeedPostCardProps> = ({
  post,
  index,
  isActive,
  activeCommentsPostId,
  followingIds,
  pinnedPostIds,
  shouldPreload,
  shouldPreloadImage,
  isReleased,
  preloadMode,
  currentUser,
  activeDotsMenuPostId,
  setActiveDotsMenuPostId,
  onImpression,
  onQualifiedPostView,
  onSpark,
  onSave,
  onSharePost,
  onRepostPost,
  onQuotePost,
  onVotePoll,
  onCommentToggle,
  onToggleFollow,
  onViewProfile,
  setActiveVideoFullscreen,
  setContextualMenuPost,
  setMutedUserIds,
  setBlockedUserIds,
  setPinnedPostIds,
  setHiddenPostIds,
  setNotInterestedTags,
  setMutedCreatorIds,
  handlePublishScheduledPostNow,
  handleBroadcastReaction,
  votedPolls,
  selectedTag,
  setSelectedTag,
  setNidaDiagnosticPost,
  setAnalyticsPost,
  setReportingPost,
  setShowSaveToCollectionModalId,
  setViewHistoryPost,
  editingPostId,
  editingPostContent,
  setEditingPostId,
  setEditingPostContent,
  handleSaveEditPost,
  expandedPostIds,
  setExpandedPostIds
}) => {
  const reduceMotion = useReducedMotion();
  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const isCommentsOpen = activeCommentsPostId === post.id;
  const isOwnPost = currentUser && (post.userId === currentUser.id || post.username === currentUser.username);
  const hasMediaCaptionOverlay = Boolean(post.videoUrl) && !post.isQuoteRepost;
  const cardRef = useRef<HTMLDivElement | null>(null);
  const impressionTimerRef = useRef<number | null>(null);
  const impressionRecordedRef = useRef(false);
  const qualifiedTextViewTimerRef = useRef<number | null>(null);
  const qualifiedTextViewRetryTimerRef = useRef<number | null>(null);
  const qualifiedTextViewAttemptRef = useRef(0);
  const qualifiedTextViewVisibleRef = useRef(false);
  const qualifiedTextViewRecordedRef = useRef(false);
  const [originPreviewAssetId, setOriginPreviewAssetId] = useState<string | null>(null);
  const [showOriginViewer, setShowOriginViewer] = useState(false);
  const originViewerEnabled = import.meta.env.VITE_NEXORA_ORIGIN_VIEWER_ENABLED === 'true';
  const [isReposting, setIsReposting] = useState(false);

  useEffect(() => {
    const target = cardRef.current;
    if (!onImpression || !target) return;
    const checkVisibility = () => {
      const rect = target.getBoundingClientRect();
      const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
      const visibleEnough = document.visibilityState === 'visible' && rect.bottom > 0 && rect.top < window.innerHeight
        && visibleHeight >= Math.min(rect.height, window.innerHeight) * 0.5;
      if (visibleEnough && impressionTimerRef.current === null && !impressionRecordedRef.current) {
        impressionTimerRef.current = window.setTimeout(() => {
          impressionTimerRef.current = null;
          if (impressionRecordedRef.current) return;
          impressionRecordedRef.current = true;
          onImpression(post.id);
        }, 1000);
      } else if (!visibleEnough && impressionTimerRef.current !== null) {
        window.clearTimeout(impressionTimerRef.current);
        impressionTimerRef.current = null;
      }
    };
    if (typeof IntersectionObserver === 'undefined') {
      checkVisibility();
      window.addEventListener('scroll', checkVisibility, true);
      window.addEventListener('resize', checkVisibility);
      document.addEventListener('visibilitychange', checkVisibility);
      return () => {
        window.removeEventListener('scroll', checkVisibility, true);
        window.removeEventListener('resize', checkVisibility);
        document.removeEventListener('visibilitychange', checkVisibility);
        if (impressionTimerRef.current !== null) window.clearTimeout(impressionTimerRef.current);
        impressionTimerRef.current = null;
      };
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target !== target) continue;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (impressionTimerRef.current === null && !impressionRecordedRef.current) {
            impressionTimerRef.current = window.setTimeout(() => {
              impressionTimerRef.current = null;
              if (impressionRecordedRef.current) return;
              impressionRecordedRef.current = true;
              onImpression(post.id);
              observer.disconnect();
            }, 1000);
          }
        } else if (impressionTimerRef.current !== null) {
          window.clearTimeout(impressionTimerRef.current);
          impressionTimerRef.current = null;
        }
      }
    }, { threshold: [0, 0.5] });
    observer.observe(target);
    return () => {
      observer.disconnect();
      if (impressionTimerRef.current !== null) window.clearTimeout(impressionTimerRef.current);
      impressionTimerRef.current = null;
    };
  }, [post.id, onImpression]);

  useEffect(() => {
    const target = cardRef.current;
    const isViewablePost = !post.isVoice && !post.voiceAudioUrl && !post.opportunityType && !post.isBroadcastPost;
    if (!onQualifiedPostView || !target || !isViewablePost) return;

    function recordQualifiedView() {
      if (!qualifiedTextViewVisibleRef.current || qualifiedTextViewRecordedRef.current) return;
      if (document.visibilityState !== 'visible') return;
      qualifiedTextViewRecordedRef.current = true;
      qualifiedTextViewAttemptRef.current += 1;
      void Promise.resolve(onQualifiedPostView(post.id, 0, Boolean(post.videoUrl || post.mediaType === 'video')))
        .then(accepted => {
          if (accepted !== false) return;
          qualifiedTextViewRecordedRef.current = false;
          scheduleQualifiedViewRetry();
        })
        .catch(() => {
          qualifiedTextViewRecordedRef.current = false;
          scheduleQualifiedViewRetry();
        });
    }

    function scheduleQualifiedViewRetry() {
      if (!qualifiedTextViewVisibleRef.current || qualifiedTextViewRecordedRef.current
        || qualifiedTextViewAttemptRef.current >= 5 || qualifiedTextViewRetryTimerRef.current !== null) return;
      const delay = Math.min(1000 * (2 ** Math.max(0, qualifiedTextViewAttemptRef.current - 1)), 15000);
      qualifiedTextViewRetryTimerRef.current = window.setTimeout(() => {
        qualifiedTextViewRetryTimerRef.current = null;
        recordQualifiedView();
      }, delay);
    }

    const handleDocumentVisibility = () => {
      if (document.visibilityState !== 'visible' || !qualifiedTextViewVisibleRef.current
        || qualifiedTextViewRecordedRef.current || qualifiedTextViewTimerRef.current !== null
        || qualifiedTextViewRetryTimerRef.current !== null) return;
      qualifiedTextViewTimerRef.current = window.setTimeout(() => {
        qualifiedTextViewTimerRef.current = null;
        recordQualifiedView();
      }, 0);
    };
    document.addEventListener('visibilitychange', handleDocumentVisibility);

    if (typeof IntersectionObserver === 'undefined') {
      const checkVisibility = () => {
        const rect = target.getBoundingClientRect();
        const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
        const visibleEnough = document.visibilityState === 'visible' && rect.bottom > 0 && rect.top < window.innerHeight
          && visibleHeight >= Math.min(rect.height, window.innerHeight) * 0.5;
        qualifiedTextViewVisibleRef.current = visibleEnough;
        if (visibleEnough) {
          if (qualifiedTextViewTimerRef.current === null && !qualifiedTextViewRecordedRef.current
            && qualifiedTextViewRetryTimerRef.current === null) {
            qualifiedTextViewTimerRef.current = window.setTimeout(() => {
              qualifiedTextViewTimerRef.current = null;
              recordQualifiedView();
            }, 0);
          }
        } else {
          if (qualifiedTextViewTimerRef.current !== null) window.clearTimeout(qualifiedTextViewTimerRef.current);
          if (qualifiedTextViewRetryTimerRef.current !== null) window.clearTimeout(qualifiedTextViewRetryTimerRef.current);
          qualifiedTextViewTimerRef.current = null;
          qualifiedTextViewRetryTimerRef.current = null;
          qualifiedTextViewAttemptRef.current = 0;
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
        document.removeEventListener('visibilitychange', handleDocumentVisibility);
        qualifiedTextViewVisibleRef.current = false;
        if (qualifiedTextViewTimerRef.current !== null) window.clearTimeout(qualifiedTextViewTimerRef.current);
        if (qualifiedTextViewRetryTimerRef.current !== null) window.clearTimeout(qualifiedTextViewRetryTimerRef.current);
        qualifiedTextViewTimerRef.current = null;
        qualifiedTextViewRetryTimerRef.current = null;
      };
    }

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target !== target) continue;
        const visibleEnough = entry.intersectionRect.height >= Math.min(entry.boundingClientRect.height, window.innerHeight) * 0.5;
        if (entry.isIntersecting && visibleEnough) {
          qualifiedTextViewVisibleRef.current = true;
          if (qualifiedTextViewTimerRef.current === null && !qualifiedTextViewRecordedRef.current
            && qualifiedTextViewRetryTimerRef.current === null) {
            qualifiedTextViewTimerRef.current = window.setTimeout(() => {
              qualifiedTextViewTimerRef.current = null;
              recordQualifiedView();
            }, 0);
          }
        } else {
          qualifiedTextViewVisibleRef.current = false;
          if (qualifiedTextViewTimerRef.current !== null) window.clearTimeout(qualifiedTextViewTimerRef.current);
          if (qualifiedTextViewRetryTimerRef.current !== null) window.clearTimeout(qualifiedTextViewRetryTimerRef.current);
          qualifiedTextViewTimerRef.current = null;
          qualifiedTextViewRetryTimerRef.current = null;
          qualifiedTextViewAttemptRef.current = 0;
        }
      }
    }, { threshold: [0, 0.05, 0.1, 0.25, 0.5] });
    observer.observe(target);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleDocumentVisibility);
      qualifiedTextViewVisibleRef.current = false;
      if (qualifiedTextViewTimerRef.current !== null) window.clearTimeout(qualifiedTextViewTimerRef.current);
      if (qualifiedTextViewRetryTimerRef.current !== null) window.clearTimeout(qualifiedTextViewRetryTimerRef.current);
      qualifiedTextViewTimerRef.current = null;
      qualifiedTextViewRetryTimerRef.current = null;
    };
  }, [post.id, post.videoUrl, post.media, post.mediaType, post.image, post.images, post.isVoice, post.voiceAudioUrl, post.opportunityType, post.isBroadcastPost, onQualifiedPostView]);

  return (
    <div
      ref={cardRef}
      id={`post-${post.id}`}
      data-post-id={post.id}
      style={{ contentVisibility: 'auto', containIntrinsicSize: '1px 450px' }}
      className={`nx-post-card nx-feed-post ${post.videoUrl ? 'nx-feed-post-video' : '' } py-3 sm:py-4 border-b border-white/[0.035] transition-colors duration-150 group text-left relative space-y-2 transform-gpu ${
        post.isBroadcastPost
          ? 'bg-gradient-to-b from-amber-500/5 to-transparent'
          : post.userId === 'user-0'
          ? 'bg-gradient-to-b from-violet-500/5 to-transparent'
          : 'bg-transparent'
      }`}
    >

      {/* Scheduled Queue Warning */}
      {post.scheduledTime && new Date(post.scheduledTime).getTime() > Date.now() && (
        <div className="mx-4 sm:mx-6 mb-4 p-3 bg-violet-600/15 border border-white/10 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-violet-300">
          <span className="flex items-center gap-1.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-500"></span>
            </span>
            <span>📅 SCHEDULED QUEUE: {new Date(post.scheduledTime).toLocaleString()}</span>
          </span>
          <button
            onClick={() => handlePublishScheduledPostNow(post.id)}
            className="bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-[9px] px-3 py-1 rounded-xl uppercase tracking-wider cursor-pointer"
          >
            Publish Now 🚀
          </button>
        </div>
      )}

      {/* Card Header Row */}
      <div className="nx-feed-post-header px-4 sm:px-6 flex items-start justify-between gap-3 mb-2 pt-1">
        {!post.videoUrl && !post.isQuoteRepost && (
        <div className="flex gap-3">
          <button
            type="button"
            aria-label={`View ${post.name}'s profile`}
            disabled={!onViewProfile}
            className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-violet-300"
            onClick={(e) => {
              e.stopPropagation();
              onViewProfile?.(post.userId || post.username);
            }}
          >
            <img
              src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(post.avatar))}
              alt=""
              loading="lazy"
              decoding="async"
              className="w-10 h-10 rounded-full object-cover ring-2 ring-violet-500/40"
            />
          </button>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                aria-label={`View ${post.name}'s profile`}
                disabled={!onViewProfile}
                onClick={(e) => {
                  e.stopPropagation();
                  onViewProfile?.(post.userId || post.username);
                }}
                className="font-sans font-extrabold text-sm text-white hover:text-violet-400 transition-colors cursor-pointer disabled:cursor-default"
              >
                {post.name}
              </button>
              {(post.identityVerified || post.username === 'voh' || post.userId === 'user-0' || post.username === 'voh_ai' || post.username === 'nexora_ai') && (
                <PurpleVerifiedBadge className="h-3.5 w-3.5 shrink-0" type={post.userId === 'user-0' || post.username === 'voh' ? 'founder' : 'default'} />
              )}
              {post.isBroadcastPost && (
                <span className="text-[8px] font-mono font-black uppercase text-amber-300 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 rounded-md flex items-center gap-0.5 tracking-wider">
                  <span>📣</span> BROADCASTS CHN
                </span>
              )}
              {post.content.length > 100 && <VohSummaryButton content={post.content} />}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono text-violet-400/80 leading-tight">
              <button
                type="button"
                aria-label={`View @${post.username}'s profile`}
                disabled={!onViewProfile}
                onClick={() => (post.userId || post.username) && onViewProfile?.(post.userId || post.username)}
                className="hover:underline cursor-pointer disabled:cursor-default"
              >
                @{post.username}
              </button>
              <span>•</span>
              <span><RelativeTime timestamp={post.timestamp} /></span>
              <span>•</span>
              <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] text-violet-300 bg-violet-500/8 px-1 py-0.5 rounded border border-violet-400/15">
                <BookOpen className="w-2.5 h-2.5 shrink-0" />
                {(() => {
                  const words = post.content.trim().split(/\s+/).length;
                  const min = Math.max(1, Math.ceil(words / 200));
                  return `${min} min read`;
                })()}
              </span>
            </div>
            {post.isRepost && (
              <div className="mt-1 text-[10px] text-violet-300/80">
                Reposted from <span className="font-semibold">@{post.sourceAuthorUsername || 'member'}</span>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Badges & Menu Button */}
        <div className="flex flex-col items-end gap-1.5 text-[9.5px] font-mono shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {pinnedPostIds.includes(post.id) && (
              <span className="text-[8.5px] font-black uppercase text-violet-200 bg-violet-500/10 border border-violet-400/20 px-1.5 py-0.5 rounded-md flex items-center gap-0.5 tracking-wider animate-pulse">
                <Pin className="w-2.5 h-2.5 text-violet-300 fill-current shrink-0" /> PINNED
              </span>
            )}
            {(post.userId === 'user-0' || post.username === 'voh') && (
              <span className="text-[8px] font-black uppercase text-amber-400 bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 rounded-md tracking-wider flex items-center gap-0.5">
                FOUNDER 👑
              </span>
            )}
            {post.username === 'voh_ai' && (
              <span className="text-[8px] font-black uppercase text-violet-400 bg-violet-500/10 border border-white/10 px-1.5 py-0.5 rounded-md tracking-wider flex items-center gap-0.5">
                VOH AI 🧠
              </span>
            )}
            {post.username === 'nexora_ai' && (
              <span className="text-[8px] font-black uppercase text-violet-300 bg-violet-500/10 border border-violet-500/20 px-1.5 py-0.5 rounded-md tracking-wider flex items-center gap-0.5">
                NEXORA AI 🌌
              </span>
            )}

            {/* Three Dots Menu Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setActiveDotsMenuPostId(activeDotsMenuPostId === post.id ? null : post.id)}
                className={`min-w-11 min-h-11 p-2 rounded-xl hover:bg-white/10 text-violet-400 transition-colors cursor-pointer ${post.videoUrl ? 'hidden' : ''}`}
                title="Post Options"
                aria-label={`Post options for ${post.name}`}
                aria-haspopup="menu"
                aria-expanded={activeDotsMenuPostId === post.id}
                aria-controls={`post-options-${post.id}`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              <AnimatePresence>
                {activeDotsMenuPostId === post.id && (
                  <>
                    <div 
                      className="fixed inset-0 z-40" 
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveDotsMenuPostId(null);
                      }} 
                    />
                    <motion.div
                      {...getMotionPreset('menu', Boolean(reduceMotion))}
                      id={`post-options-${post.id}`}
                      role="menu"
                      aria-label={`Post options for ${post.name}`}
                      className="absolute right-0 mt-1 w-48 max-h-[60vh] overflow-y-auto bg-[#0c091f] border border-white/10 rounded-xl shadow-md z-50 font-sans py-1"
                    >
                    <button
                      role="menuitem"
                      onClick={() => {
                        setNidaDiagnosticPost(post);
                        setActiveDotsMenuPostId(null);
                      }}
                      className="w-full text-left px-3 py-2.5 bg-gradient-to-r from-violet-950/40 via-violet-950/20 to-indigo-950/15 text-violet-200 font-extrabold flex items-center gap-2 text-xs transition-colors cursor-pointer border-b border-white/5"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0 text-violet-300 animate-pulse" />
                      NIDA Diagnostics 🧬
                    </button>

                    {isOwnPost && (
                      <button
                      role="menuitem"
                        onClick={() => {
                          setAnalyticsPost(post);
                          setActiveDotsMenuPostId(null);
                        }}
                        className="w-full text-left px-3 py-2.5 bg-gradient-to-r from-violet-600/20 to-indigo-500/20 text-violet-200 font-extrabold flex items-center gap-2 text-xs transition-colors cursor-pointer border-b border-white/5"
                      >
                        <BarChart2 className="w-3.5 h-3.5 shrink-0 text-violet-300" />
                        View Analytics 📊
                      </button>
                    )}
                    {isOwnPost && (post.mediaAssetId || post.mediaAssetIds?.length) && (
                      <button
                        role="menuitem"
                        onClick={() => {
                          setOriginPreviewAssetId(post.mediaAssetId || post.mediaAssetIds![0]);
                          setActiveDotsMenuPostId(null);
                        }}
                        className="w-full text-left px-3 py-2.5 hover:bg-violet-500/10 text-violet-200 font-semibold flex items-center gap-2 text-xs transition-colors cursor-pointer border-b border-white/5"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-violet-300" />
                        View Origin attribution
                      </button>
                    )}

                    {isOwnPost && (
                      <button
                      role="menuitem"
                        onClick={() => {
                          const isPinned = pinnedPostIds.includes(post.id);
                          setPinnedPostIds((prev) => {
                            const next = isPinned ? prev.filter((id) => id !== post.id) : [...prev, post.id];
                            return next;
                          });
                          setActiveDotsMenuPostId(null);
                          window.dispatchEvent(
                            new CustomEvent('toast', { detail: isPinned ? '📌 Post unpinned!' : '📌 Post pinned successfully!' })
                          );
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-white/5 text-violet-300 font-bold flex items-center gap-2 text-xs transition-colors cursor-pointer border-b border-white/5"
                      >
                        <Pin className="w-3.5 h-3.5 shrink-0 text-violet-400" />
                        {pinnedPostIds.includes(post.id) ? 'Unpin Post' : 'Pin Post'}
                      </button>
                    )}

                    {isOwnPost && (
                      <button
                      role="menuitem"
                        onClick={() => {
                          const newCaption = prompt('Edit caption:', post.content);
                          if (newCaption !== null && newCaption.trim() !== '') {
                            window.dispatchEvent(
                              new CustomEvent('nexora-edit-caption', { detail: { postId: post.id, newCaption } })
                            );
                          }
                          setActiveDotsMenuPostId(null);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-white/5 text-violet-300 font-bold flex items-center gap-2 text-xs transition-colors cursor-pointer border-b border-white/5"
                      >
                        <Edit2 className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                        Edit Caption
                      </button>
                    )}

                    {!isOwnPost && post.userId && (
                      <button
                      role="menuitem"
                        onClick={() => {
                          onToggleFollow?.(post.userId!);
                          setActiveDotsMenuPostId(null);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-white/5 text-violet-300 font-bold flex items-center gap-2 text-xs transition-colors cursor-pointer border-b border-white/5"
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0 text-violet-400" />
                        {followingIds.includes(post.userId) ? 'Unfollow Creator' : 'Follow Creator'}
                      </button>
                    )}

                    <button
                      role="menuitem"
                      onClick={() => {
                        setReportingPost(post);
                        setActiveDotsMenuPostId(null);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-red-500/10 text-red-400 font-bold flex items-center gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      Report Post
                    </button>

                    <button
                      role="menuitem"
                      onClick={() => {
                        setHiddenPostIds((prev) => [...prev, post.id]);
                        setActiveDotsMenuPostId(null);
                        window.dispatchEvent(new CustomEvent('toast', { detail: '🙈 Post hidden from active feed.' }));
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-white/5 text-zinc-300 flex items-center gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5 shrink-0" />
                      Hide Post
                    </button>

                    <button
                      role="menuitem"
                      onClick={() => {
                        const text = `https://nexoraapp.com.ng/s/post/${encodeURIComponent(post.id)}`;
                        navigator.clipboard.writeText(text);
                        setActiveDotsMenuPostId(null);
                        window.dispatchEvent(new CustomEvent('toast', { detail: '🔗 Link copied to clipboard!' }));
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-white/5 text-emerald-400 flex items-center gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <span className="text-emerald-400 font-bold text-xs">➥</span>
                      Copy Link
                    </button>

                    {originViewerEnabled && post.mediaAssetId && post.audience === 'public' && (
                      <button
                        role="menuitem"
                        onClick={() => {
                          setShowOriginViewer(true);
                          setActiveDotsMenuPostId(null);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-white/5 text-violet-200 flex items-center gap-2 text-xs transition-colors cursor-pointer border-t border-white/5"
                      >
                        <GitBranch className="w-3.5 h-3.5 shrink-0" />
                        View NEXORA Origin
                      </button>
                    )}

                    <button
                      role="menuitem"
                      onClick={() => {
                        setShowSaveToCollectionModalId(post.id);
                        setActiveDotsMenuPostId(null);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-white/5 text-violet-300 font-bold flex items-center gap-2 text-xs transition-colors cursor-pointer border-t border-white/5"
                    >
                      <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                      Save to Folder
                    </button>
                  </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>

          {post.communityName && (
            <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-md font-bold uppercase tracking-wide">
              🏟 {post.communityName}
            </span>
          )}
          {post.location && (
            <span className="bg-violet-500/10 text-violet-300 border border-violet-500/20 px-2 py-0.5 rounded-md flex items-center gap-1 animate-pulse">
              <Globe className="w-2.5 h-2.5 text-violet-200" />
              <span>🌍 Pulse Report</span>
            </span>
          )}
        </div>
      </div>

      {/* Media-player cards already render the caption in their in-player information overlay. */}
      {(editingPostId === post.id || !hasMediaCaptionOverlay) && (
      <div className="px-4 sm:px-6 space-y-3 mb-4 text-left">
        {editingPostId === post.id ? (
          <div className="space-y-2 bg-slate-950/60 p-3 rounded-2xl border border-white/10">
            <textarea
              value={editingPostContent}
              onChange={(e) => setEditingPostContent(e.target.value)}
              className="w-full bg-zinc-900 text-xs text-white p-2.5 rounded-xl border border-zinc-800 focus:outline-none font-sans min-h-[80px]"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => {
                  setEditingPostId(null);
                  setEditingPostContent('');
                }}
                className="px-3 py-1.5 bg-zinc-850 hover:bg-zinc-800 text-zinc-300 font-bold text-[10px] uppercase tracking-wider rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleSaveEditPost(post.id)}
                className="px-3 py-1.5 bg-gradient-to-r from-violet-600 to-indigo-700 hover:brightness-110 text-white font-bold text-[10px] uppercase tracking-wider rounded-lg cursor-pointer"
              >
                Save Changes 💾
              </button>
            </div>
          </div>
        ) : (
          <div>
            {(() => {
              const isExpanded = expandedPostIds.includes(post.id);
              const shouldTruncate = post.content.length > 280;
              const displayContent = shouldTruncate && !isExpanded ? `${post.content.slice(0, 280)}...` : post.content;

              return (
                <>
                  {post.isQuoteRepost && (
                    <div className="mx-4 sm:mx-6 mb-3 rounded-2xl border border-violet-400/20 bg-[#0d0a20] p-3.5">
                      <div className="mb-2 flex items-center gap-2">
                        <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(post.sourceAuthorAvatar || ''))} alt="" className="h-8 w-8 rounded-full object-cover ring-1 ring-violet-400/25" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">{post.sourceAuthorName || 'Original creator'}</p>
                          <p className="truncate text-[10px] text-violet-300/70">@{post.sourceAuthorUsername || 'member'} · Original publication</p>
                        </div>
                      </div>
                      <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">{post.sourcePostContent || 'Original publication unavailable.'}</p>
                    </div>
                  )}
                  {!post.isQuoteRepost && (
                    <p className="text-sm text-slate-100 font-sans leading-relaxed whitespace-pre-wrap select-all">
                      {displayContent}
                    </p>
                  )}
                  {shouldTruncate && !post.isQuoteRepost && !isExpanded && (
                    <button
                      onClick={() => setExpandedPostIds((prev) => [...prev, post.id])}
                      className="text-violet-400 hover:text-violet-300 font-bold text-xs mt-2 block cursor-pointer transition-all hover:underline"
                    >
                      Continue Reading...
                    </button>
                  )}
                </>
              );
            })()}
            {post.editHistory && post.editHistory.length > 0 && (
              <button
                onClick={() => setViewHistoryPost(post)}
                className="mt-1.5 text-[9px] font-mono text-violet-400 hover:text-violet-300 flex items-center gap-1 cursor-pointer bg-violet-950/20 px-2 py-0.5 rounded-md border border-white/10"
              >
                ✏️ Edited ({post.editHistory.length}x) • View Change Log
              </button>
            )}
          </div>
        )}
      </div>
      )}

      {/* Media Players (Photo or Video) */}
      {post.isRepost && !post.isQuoteRepost && post.videoUrl ? (
        <button type="button" onClick={() => setActiveVideoFullscreen(post)} className="nx-feed-media relative mb-0 block w-full overflow-hidden bg-black text-left" aria-label="Open original reposted video">
          {(post as any).thumbnailUrl || (post as any).posterUrl ? (
            <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl((post as any).thumbnailUrl || (post as any).posterUrl))} alt="" loading="lazy" className="aspect-video w-full object-cover" />
          ) : (
            <video src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(post.videoUrl))} muted playsInline preload="metadata" className="aspect-video w-full object-cover" />
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/20"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/60 bg-black/55 text-white shadow-xl"><Play className="ml-1 h-6 w-6 fill-current" /></span></span>
          <span className="absolute bottom-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-semibold text-white">Original video · Reposted</span>
        </button>
      ) : post.videoUrl ? (
        <div className="nx-feed-media relative mb-0 w-full overflow-hidden bg-black">
          <NexoraVideoPlayer
            post={post.isQuoteRepost ? { ...post, content: post.sourcePostContent || '' } : post}
            videoUrl={post.videoUrl}
            onOpenFullscreen={() => setActiveVideoFullscreen(post)}
            onSpark={() => onSpark(post.id)}
            isActive={isActive}
            preloadMode={preloadMode}
            isReleased={isReleased}
            shouldPreload={shouldPreload}
            isFollowing={post.userId ? followingIds.includes(post.userId) : false}
            onToggleFollow={() => post.userId && onToggleFollow?.(post.userId)}
            onCommentToggle={() => onCommentToggle(post.id)}
            isCommentsOpen={isCommentsOpen}
            onNotInterested={() => {
              if (post.userId) setMutedUserIds((prev) => [...new Set([...prev, post.userId!])]);
              window.dispatchEvent(new CustomEvent('toast', { detail: 'Not interested. Creator muted.' }));
            }}
            onHidePost={() => {
              setHiddenPostIds(previous => previous.includes(post.id) ? previous : [...previous, post.id]);
              window.dispatchEvent(new CustomEvent('toast', { detail: 'Post hidden from your feed.' }));
            }}
            onReportPost={() => setReportingPost(post)}
            onViewProfile={(userId) => onViewProfile?.(userId)}
          />
        </div>
      ) : (post.image || (post.images && post.images.length > 0)) && !post.opportunityType ? (
        <div className="nx-feed-media mb-0 w-full overflow-hidden bg-black">
          <NexoraImagePlayer
            post={post}
            image={post.image}
            images={post.images}
            isActive={isActive}
            shouldPreload={shouldPreloadImage}
            isReleased={!isActive && !shouldPreloadImage}
            onSpark={() => onSpark(post.id)}
            isFollowing={post.userId ? followingIds.includes(post.userId) : false}
            onToggleFollow={() => post.userId && onToggleFollow?.(post.userId)}
            onCommentToggle={() => onCommentToggle(post.id)}
            isCommentsOpen={isCommentsOpen}
            onNotInterested={() => {
              if (post.userId) setMutedUserIds((prev) => [...prev, post.userId!]);
              window.dispatchEvent(new CustomEvent('toast', { detail: '👎 Not interested. Creator muted.' }));
            }}
            onViewProfile={(userId) => onViewProfile?.(userId)}
          />
        </div>
      ) : null}

      {/* Video engagement lives below the media, matching NEXORA's horizontal post actions. */}
      {post.videoUrl && (
        <div className="nx-video-feed-actions mx-4 sm:mx-6 mt-0! mb-1 border-b border-white/[0.045] pb-2">
          <div className="flex items-center justify-between gap-2 text-white">
            <div className="flex min-w-0 items-center gap-3 sm:gap-5">
              <button type="button" onClick={() => onSpark(post.id)} aria-label={`${post.isLikedByUser ? 'Un-spark' : 'Spark'} video; ${post.likes} sparks`} aria-pressed={!!post.isLikedByUser} className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-white/85 transition-colors hover:text-violet-200">
                <Zap className={`h-[18px] w-[18px] ${post.isLikedByUser ? 'fill-violet-400 text-violet-300' : ''}`} /><span>{post.likes || 0}</span>
              </button>
              <button type="button" disabled={Boolean(post.commentsDisabled)} onClick={() => { if (!post.commentsDisabled) onCommentToggle(post.id); }} aria-label={`Comments; ${post.comments?.length || 0}`} className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-white/85 transition-colors hover:text-violet-200 disabled:opacity-40">
                <MessageCircle className="h-[18px] w-[18px]" /><span>{post.comments?.length || 0}</span>
              </button>
              <button type="button" onClick={() => { onSharePost?.(post.id); setIsShareSheetOpen(true); }} aria-label={`Share video; ${post.shares || 0} shares`} className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-white/85 transition-colors hover:text-violet-200">
                <Send className="h-[18px] w-[18px]" /><span>{post.shares || 0}</span>
              </button>
            </div>
            <div className="flex shrink-0 items-center gap-3 sm:gap-5">
              <button type="button" disabled={!onRepostPost || isReposting} onClick={async () => { if (!onRepostPost || isReposting) return; setIsReposting(true); try { await onRepostPost(post.id); } finally { setIsReposting(false); } }} aria-label={`Repost video; ${post.shares || 0} reposts`} className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-white/85 transition-colors hover:text-violet-200 disabled:opacity-50">
                <Repeat className={`h-[18px] w-[18px] ${isReposting ? 'animate-spin' : ''}`} />
              </button>
              <button type="button" onClick={() => onSave(post.id)} aria-label={`Bookmark video; ${post.bookmarksCount || post.saves || 0} saves`} aria-pressed={!!post.isBookmarkedByUser} className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-white/85 transition-colors hover:text-violet-200">
                <Bookmark className={`h-[18px] w-[18px] ${post.isBookmarkedByUser ? 'fill-violet-400 text-violet-300' : ''}`} /><span>{post.bookmarksCount || post.saves || 0}</span>
              </button>
              <button type="button" onClick={() => setActiveDotsMenuPostId(activeDotsMenuPostId === post.id ? null : post.id)} aria-label="More video options" aria-haspopup="menu" aria-expanded={activeDotsMenuPostId === post.id} className="inline-flex h-10 w-8 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white">
                <MoreHorizontal className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-medium text-white/45" aria-label={`${(post.views || 0).toLocaleString()} video views`}>
            <Eye className="h-3.5 w-3.5" />
            <span>{(post.views || 0).toLocaleString()} views</span>
          </div>
        </div>
      )}

      {post.isQuoteRepost && (
        <div className="mx-4 sm:mx-6 mb-2 rounded-2xl border border-violet-400/15 bg-violet-500/[0.045] p-3.5">
          <div className="mb-2 flex items-center gap-2">
            <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(post.avatar || ''))} alt="" className="h-8 w-8 rounded-full object-cover ring-1 ring-violet-400/25" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">{post.name}</p>
              <p className="truncate text-[10px] text-violet-300/70">@{post.username} · Quote</p>
            </div>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">{post.quoteText || post.content}</p>
        </div>
      )}

      {/* Voice posts play only the audio asset actually uploaded with the post. */}
      {post.isVoice && (
        <div className="px-4 sm:px-6 mb-4">
          <div className="p-4 rounded-2xl bg-[#070518] border border-white/10 space-y-3">
            <div className="flex items-center gap-2 text-[10px] font-mono font-extrabold text-violet-300">
              <Volume2 className="w-3.5 h-3.5" />
              VOICE POST
            </div>
            {post.voiceAudioUrl ? (
              <audio controls preload="none" src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(post.voiceAudioUrl))} className="w-full" aria-label="Play voice post">
                Your browser does not support audio playback.
              </audio>
            ) : (
              <p className="text-xs text-amber-200/80">Audio file unavailable. This post has no playable voice recording.</p>
            )}
            {post.voiceTranscript && (
              <div className="bg-violet-950/30 p-2.5 rounded-xl border border-white/10">
                <span className="text-[8.5px] font-mono text-violet-400 block uppercase font-bold tracking-widest mb-0.5">Transcript</span>
                <p className="text-xs font-sans text-violet-300 italic">{post.voiceTranscript}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Poll */}
      {post.interactivePoll && (
        <div className="px-4 sm:px-6 mb-4">
          <div className="p-4 rounded-2xl bg-slate-950/60 border border-white/10 space-y-3">
            <p className="text-xs font-sans text-violet-100 font-bold">{post.interactivePoll.question}</p>
          <div className="space-y-2">
            {post.interactivePoll.options.map((opt) => {
              const userVote = votedPolls[post.id];
              const totalVotes = post.interactivePoll!.options.reduce((acc, o) => acc + o.votes, 0);
              const currentVotes = opt.votes;
              const percentage = totalVotes > 0 ? Math.round((currentVotes / totalVotes) * 100) : 0;

              return (
                <button
                  key={opt.id}
                  disabled={!!userVote}
                  onClick={() => onVotePoll?.(post.id, opt.id)}
                  className={`w-full text-left p-2.5 rounded-xl border relative overflow-hidden transition-all text-xs font-sans cursor-pointer ${
                    userVote === opt.id
                      ? 'border-violet-500 bg-violet-600/10 font-bold text-white'
                      : 'border-white/5 bg-white/3 hover:border-white/10 text-violet-200'
                  }`}
                >
                  {userVote && (
                    <div
                      className="absolute left-0 top-0 bottom-0 bg-violet-500/10 transition-all duration-700"
                      style={{ width: `${percentage}%` }}
                    />
                  )}
                  <div className="relative flex justify-between items-center z-10">
                    <span>{opt.text}</span>
                    {userVote && <span className="font-mono text-[10px] text-violet-400 font-bold">{percentage}% ({currentVotes})</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      )}

      {/* Hashtags */}
      {post.tags.length > 0 && (
        <div className="px-4 sm:px-6 flex flex-wrap gap-1.5 mb-4">
          {post.tags.map((tag) => (
            <button
              key={tag}
              onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
              className={`text-[10px] font-mono px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                selectedTag === tag ? 'bg-violet-600 text-white' : 'bg-[#15112e] text-violet-400 hover:bg-violet-500/10'
              }`}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Action Row for text posts */}
      {!(post.videoUrl || (post.image && !post.opportunityType) || (post.images && post.images.length > 0)) && (
        post.isBroadcastPost ? (
          <div className="px-4 sm:px-6 flex flex-col gap-3 border-t border-white/5 pt-3.5 mb-1 text-left w-full">
            <span className="text-[9.5px] font-mono text-amber-400 font-bold tracking-widest uppercase flex items-center gap-1">
              <span>🔒</span> COMMENTS LOCKED • REACTIONS ALLOWED
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {[
                { emoji: '🔥', label: 'Inspirational' },
                { emoji: '🙌', label: 'Applaud' },
                { emoji: '⚡', label: 'High Power' },
                { emoji: '🏆', label: 'Milestone' }
              ].map((reactOption) => {
                const count = post.broadcastReactions ? post.broadcastReactions[reactOption.emoji] || 0 : 0;
                return (
                  <button
                    key={reactOption.emoji}
                    onClick={() => handleBroadcastReaction(post.id, reactOption.emoji)}
                    className="p-1 px-3 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 hover:border-amber-500/40 rounded-xl flex items-center gap-2 text-xs font-mono font-bold text-amber-200 transition-all active:scale-95 cursor-pointer"
                    title={reactOption.label}
                  >
                    <span>{reactOption.emoji}</span>
                    <span className="text-[11px] font-mono text-amber-300/80">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="px-4 sm:px-6 flex items-start gap-4 border-t border-white/5 pt-4 mt-2 text-white">
            {/* Spark (Zap) */}
            <button
              type="button"
              onClick={() => onSpark(post.id)}
              className="min-w-11 min-h-11 px-1 flex flex-col items-center justify-center gap-1 group cursor-pointer"
              title="Spark"
              aria-label={`${post.isLikedByUser ? 'Un-spark' : 'Spark'} post by ${post.name}; ${post.likes} sparks`}
              aria-pressed={!!post.isLikedByUser}
            >
              <Zap className={`w-6 h-6 ${post.isLikedByUser ? 'fill-violet-400 text-violet-300' : 'text-white'}`} />
              <span className="text-[10px] font-mono font-bold">{post.likes}</span>
            </button>

            {/* Comment */}
            <button
              type="button"
              disabled={Boolean(post.commentsDisabled)}
              onClick={() => { if (!post.commentsDisabled) onCommentToggle(post.id); }}
              className="min-w-11 min-h-11 px-1 flex flex-col items-center justify-center gap-1 group cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
              title={post.commentsDisabled ? 'Comments are turned off for this post' : 'Comment'}
              aria-label={post.commentsDisabled ? 'Comments are turned off' : `${isCommentsOpen ? 'Close comments' : 'Open comments'} on post by ${post.name}; ${post.comments?.length || 0} comments`}
              aria-expanded={isCommentsOpen}
            >
              <MessageCircle className="w-6 h-6 text-white" />
              <span className="text-[10px] font-mono font-bold">{post.comments?.length || 0}</span>
            </button>

            {/* Qualified text-post views. Media counters remain in their existing players. */}
            <div className="min-w-11 min-h-11 px-1 flex flex-col items-center justify-center gap-1 text-violet-200" aria-label={`${(post.views || 0).toLocaleString()} views`}>
              <Eye className="w-5 h-5" />
              <span className="text-[10px] font-mono font-bold">{(post.views || 0).toLocaleString()}</span>
                          </div>

            {/* Repost */}
            <button
              type="button"
              disabled={!onRepostPost || isReposting}
              onClick={async () => {
                if (!onRepostPost || isReposting) return;
                setIsReposting(true);
                try { await onRepostPost(post.id); }
                finally { setIsReposting(false); }
              }}
              className="min-w-11 min-h-11 px-1 flex flex-col items-center justify-center gap-1 group cursor-pointer disabled:cursor-wait disabled:opacity-60"
              title={isReposting ? "Reposting…" : "Repost"}
              aria-label={`${isReposting ? 'Reposting' : 'Repost'} by ${post.name}; ${post.shares || 0} reposts`}
              aria-busy={isReposting}
            >
              <Repeat className={`w-6 h-6 text-white ${isReposting ? 'animate-spin' : ''}`} />
              <span className="text-[10px] font-mono font-bold">{post.shares || 0}</span>
            </button>

            <button type="button" onClick={() => onQuotePost?.(post.id)} disabled={!onQuotePost} className="min-w-11 min-h-11 px-1 flex flex-col items-center justify-center gap-1 group cursor-pointer disabled:opacity-40" title="Quote post" aria-label={`Quote post by ${post.name}`}><Quote className="w-5 h-5 text-violet-200" /><span className="text-[10px] font-mono font-bold">Quote</span></button>

            {/* Share */}
            <button
              type="button"
              onClick={() => setIsShareSheetOpen(true)}
              className="min-w-11 min-h-11 px-1 flex flex-col items-center justify-center gap-1 group cursor-pointer"
              title="Share"
              aria-label={`Share post by ${post.name}`}
            >
              <Send className="w-6 h-6 text-white" />
              <span className="text-[10px] font-mono font-bold">Share</span>
            </button>

            {/* Bookmark */}
            <button
              type="button"
              onClick={() => onSave(post.id)}
              className="min-w-11 min-h-11 px-1 flex flex-col items-center justify-center gap-1 group cursor-pointer"
              title="Bookmark"
              aria-label={`${post.isBookmarkedByUser ? 'Remove bookmark from' : 'Bookmark'} post by ${post.name}; ${post.bookmarksCount || 0} saves`}
              aria-pressed={!!post.isBookmarkedByUser}
            >
              <Bookmark className={`w-6 h-6 ${post.isBookmarkedByUser ? 'fill-violet-400 text-violet-300' : 'text-white'}`} />
              <span className="text-[10px] font-mono font-bold">{post.bookmarksCount || 0}</span>
            </button>
          </div>
        )
      )}
      {originPreviewAssetId && (
        <OriginAttributionPreviewModal
          assetId={originPreviewAssetId}
          onClose={() => setOriginPreviewAssetId(null)}
        />
      )}
      {showOriginViewer && <OriginAttributionViewer postId={post.id} onClose={() => setShowOriginViewer(false)} />}
      <ShareSheet
        isOpen={isShareSheetOpen}
        onClose={() => setIsShareSheetOpen(false)}
        onShare={() => {}}
        post={post}
        currentUser={currentUser || undefined}
        onSave={() => onSave(post.id)}
        showFriends={false}
      />
    </div>
  );
};

export const FeedPostCard = React.memo(FeedPostCardImpl, (prev, next) => {
  if (prev.post.id !== next.post.id) return false;
  if (prev.onImpression !== next.onImpression) return false;
  if (prev.onQualifiedPostView !== next.onQualifiedPostView) return false;
  if (prev.isActive !== next.isActive) return false;
  if (prev.shouldPreload !== next.shouldPreload) return false;
  if (prev.shouldPreloadImage !== next.shouldPreloadImage) return false;
  if (prev.isReleased !== next.isReleased) return false;
  if (prev.preloadMode !== next.preloadMode) return false;
  if (prev.selectedTag !== next.selectedTag) return false;

  // Post core metrics and contents
  if (
    prev.post.isLikedByUser !== next.post.isLikedByUser ||
    prev.post.likes !== next.post.likes ||
    prev.post.isBookmarkedByUser !== next.post.isBookmarkedByUser ||
    prev.post.bookmarksCount !== next.post.bookmarksCount ||
    prev.post.shares !== next.post.shares ||
    prev.post.comments?.length !== next.post.comments?.length ||
    prev.post.content !== next.post.content ||
    prev.post.mediaAssetId !== next.post.mediaAssetId ||
    (prev.post.mediaAssetIds || []).join('|') !== (next.post.mediaAssetIds || []).join('|') ||
    prev.post.mediaAssetId !== next.post.mediaAssetId ||
    (prev.post.mediaAssetIds || []).join('|') !== (next.post.mediaAssetIds || []).join('|') ||
    prev.post.isArchived !== next.post.isArchived ||
    prev.post.scheduledTime !== next.post.scheduledTime ||
    prev.post.views !== next.post.views ||
    prev.post.identityVerified !== next.post.identityVerified ||
    prev.post.audience !== next.post.audience
  ) {
    return false;
  }

  // Active UI overlays targeting this specific post
  const wasDotsActive = prev.activeDotsMenuPostId === prev.post.id;
  const isDotsActive = next.activeDotsMenuPostId === next.post.id;
  if (wasDotsActive !== isDotsActive) return false;

  const wasCommentsActive = prev.activeCommentsPostId === prev.post.id;
  const isCommentsActive = next.activeCommentsPostId === next.post.id;
  if (wasCommentsActive !== isCommentsActive) return false;


  const wasExpanded = prev.expandedPostIds.includes(prev.post.id);
  const isExpanded = next.expandedPostIds.includes(next.post.id);
  if (wasExpanded !== isExpanded) return false;

  const wasEditing = prev.editingPostId === prev.post.id;
  const isEditing = next.editingPostId === next.post.id;
  if (wasEditing !== isEditing) return false;
  if (isEditing && prev.editingPostContent !== next.editingPostContent) return false;

  const wasPinned = prev.pinnedPostIds.includes(prev.post.id);
  const isPinned = next.pinnedPostIds.includes(next.post.id);
  if (wasPinned !== isPinned) return false;

  if (prev.votedPolls[prev.post.id] !== next.votedPolls[next.post.id]) return false;

  if (prev.post.userId) {
    const wasFollowing = prev.followingIds.includes(prev.post.userId);
    const isFollowing = next.followingIds.includes(next.post.userId);
    if (wasFollowing !== isFollowing) return false;
  }

  return true;
});
export default FeedPostCard;