import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronLeft, ChevronRight, Zap, Trash, Send, MessageSquare, Search, Repeat2, Bookmark, Eye } from 'lucide-react';
import { getNearestMediaIndex, resolvePreservedMediaIndex } from '../utils/immersiveMediaViewerPolicy';
import { Post, User } from '../types';
import NexoraVideoPlayer from './NexoraVideoPlayer';
import NexoraImagePlayer from './NexoraImagePlayer';
import RelativeTime from './RelativeTime';
import { getVideoPreloadPlan } from '../utils/videoPreloadPolicy';
import { onAuthStateChanged } from 'firebase/auth';
import { apiRequestUrl } from '../lib/apiBaseUrl';
import { auth } from '../services/firebase/config';

const VIDEO_MEDIA_URL_PATTERN = /\\.(?:mp4|m4v|mov|webm|m3u8)(?:$|[?#])/i;

function getImmersiveVideoUrl(post: Post): string {
  const mediaUrl = typeof post.media === 'string' ? post.media : '';
  const mediaType = String((post as any).mediaType || (post as any).type || '').toLowerCase();
  return post.videoUrl || ((mediaType === 'video' || VIDEO_MEDIA_URL_PATTERN.test(mediaUrl)) ? mediaUrl : '');
}

function getImmersiveImageUrl(post: Post): string {
  const mediaUrl = typeof post.media === 'string' ? post.media : '';
  return post.image
    || post.images?.find(Boolean)
    || (post as any).thumbnailUrl
    || (post as any).thumbnail
    || (post as any).posterUrl
    || (!getImmersiveVideoUrl(post) ? mediaUrl : '')
    || '';
}

interface ImmersiveVideoViewerProps {
  initialPost: Post;
  creatorPosts: Post[];
  currentUser: User;
  onClose: () => void;
  onLikePost: (postId: string) => boolean | void | Promise<boolean | void>;
  onToggleFollow?: (userId: string) => void;
  isFollowing?: boolean;
  followingIds?: string[];
  onAddComment?: (postId: string, content: string) => boolean | void | Promise<boolean | void>;
  onAddReply?: (postId: string, commentId: string, content: string, replyId: string) => boolean | Promise<boolean>;
  onRepostPost?: (postId: string) => boolean | Promise<boolean>;
  onBookmarkPost?: (postId: string) => void;
  bookmarkedPostIds?: string[];
}

export default function ImmersiveVideoViewer({
  initialPost,
  creatorPosts = [],
  currentUser,
  onClose,
  onLikePost,
  onToggleFollow,
  isFollowing = false,
  followingIds,
  onAddComment,
  onAddReply,
  onRepostPost,
  onBookmarkPost,
  bookmarkedPostIds = [],
}: ImmersiveVideoViewerProps) {
  if (!initialPost) {
    return (
      <div className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center text-white">
        <div className="w-8 h-8 rounded-full border-2 border-violet-400 border-t-transparent animate-spin mb-4" aria-label="Loading" /><p className="text-sm font-medium text-zinc-300 mb-4">Preparing your video…</p>
        <button onClick={onClose} className="px-4 py-2 bg-violet-600 rounded-xl text-xs font-bold cursor-pointer">Close</button>
      </div>
    );
  }

  // Filter posts with videoUrl or media, and guarantee the clicked initialPost is included
  const postsToShow = useMemo(() => {
    const list = (creatorPosts || []).filter(p => p && (getImmersiveVideoUrl(p) || getImmersiveImageUrl(p) || p.id === initialPost.id));
    if (initialPost && !list.some(p => p.id === initialPost.id)) {
      return [initialPost, ...list];
    }
    return list.length > 0 ? list : [initialPost];
  }, [creatorPosts, initialPost]);

  // Keep the selected media stable when a parent refreshes or reorders the creator feed.
  const [currentIndex, setCurrentIndex] = useState(() => {
    const startIndex = postsToShow.findIndex(post => post?.id === initialPost?.id);
    return startIndex >= 0 ? startIndex : 0;
  });
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const activePostIdRef = useRef(initialPost?.id || '');
  const previousInitialPostIdRef = useRef(initialPost?.id || '');

  useEffect(() => {
    const nextIndex = resolvePreservedMediaIndex(
      postsToShow,
      activePostIdRef.current,
      initialPost?.id || '',
      previousInitialPostIdRef.current,
    );
    previousInitialPostIdRef.current = initialPost?.id || '';
    activePostIdRef.current = postsToShow[nextIndex]?.id || '';
    setCurrentIndex(nextIndex);
    const container = scrollContainerRef.current;
    if (container) container.scrollTop = nextIndex * container.clientHeight;
  }, [initialPost?.id, postsToShow]);

  useEffect(() => {
    const activePost = postsToShow[currentIndex];
    if (activePost?.id) activePostIdRef.current = activePost.id;
  }, [currentIndex]);

  // Listen for post deletions while viewer is open to avoid crashing
  useEffect(() => {
    const handleDeleteEvent = (e: Event) => {
      const { postId } = (e as CustomEvent).detail || {};
      if (!postId) return;
      if (postsToShow.length <= 1) {
        onClose();
      } else {
        setCurrentIndex(prev => {
          const nextIndex = Math.max(0, Math.min(prev, postsToShow.length - 2));
          const container = scrollContainerRef.current;
          if (container) container.scrollTop = nextIndex * container.clientHeight;
          return nextIndex;
        });
      }
    };
    window.addEventListener('nexora-delete-post', handleDeleteEvent);
    return () => {
      window.removeEventListener('nexora-delete-post', handleDeleteEvent);
    };
  }, [postsToShow.length, onClose]);

  const currentPost = postsToShow[currentIndex] || postsToShow[0] || initialPost;

  // Record public posts when opened from Reels or a profile grid.
  // In profile mode currentUser is the profile owner, not necessarily the
  // authenticated viewer. Firebase Auth is the source of viewer identity.
  const openedViewIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const post = currentPost;
    const isVideo = Boolean(getImmersiveVideoUrl(post));
    const isNonCountableAudio = (post as any)?.mediaType === 'audio'
      || (post as any)?.isVoice === true
      || Boolean((post as any)?.voiceAudioUrl)
      || Boolean((post as any)?.opportunityType)
      || (post as any)?.isBroadcastPost === true;
    if (!post?.id || post.audience !== 'public' || isNonCountableAudio) return;
    const key = post.id;
    let cancelled = false;
    const recordView = (user: typeof auth.currentUser) => {
      if (cancelled || !user || openedViewIdsRef.current.has(key)) return;
      openedViewIdsRef.current.add(key);
      void user.getIdToken()
        .then(token => fetch(apiRequestUrl('api/social/post-view'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ postId: key, kind: isVideo ? 'video' : 'text', visibleSeconds: 0 }),
        }))
        .then(async response => {
          if (!response.ok) throw new Error(`Post view request failed (${response.status}).`);
          return await response.json() as { views?: number };
        })
        .then(data => {
          if (cancelled) return;
          if (typeof data.views === 'number') window.dispatchEvent(new CustomEvent('nexora-post-views-updated', { detail: { postId: key, views: data.views } }));
        })
        .catch(() => { openedViewIdsRef.current.delete(key); });
    };
    if (auth.currentUser) recordView(auth.currentUser);
    const unsubscribe = onAuthStateChanged(auth, recordView);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    currentPost?.id,
    currentPost?.audience,
    currentPost?.videoUrl,
    currentPost?.media,
    currentPost?.image,
    (currentPost as any)?.mediaType,
    (currentPost as any)?.isVoice,
    (currentPost as any)?.voiceAudioUrl,
    (currentPost as any)?.opportunityType,
    (currentPost as any)?.isBroadcastPost,
  ]);


  if (!currentPost || !currentPost.id) {
    return (
      <div className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center text-white">
        <div className="w-8 h-8 rounded-full border-2 border-violet-400 border-t-transparent animate-spin mb-4" aria-label="Loading" /><p className="text-sm font-medium text-zinc-300 mb-4">Preparing your video…</p>
        <button onClick={onClose} className="px-4 py-2 bg-violet-600 rounded-xl text-xs font-bold cursor-pointer">Close</button>
      </div>
    );
  }

  const [isProcessing, setIsProcessing] = useState(false);
  const [sparkOverrides, setSparkOverrides] = useState<Record<string, boolean>>({});
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [activeReplyFieldId, setActiveReplyFieldId] = useState<string | null>(null);
  const [replyInputs, setReplyInputs] = useState<Record<string, string>>({});
  const [sendingReplyIds, setSendingReplyIds] = useState<Record<string, boolean>>({});
  const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
  const [isReposting, setIsReposting] = useState(false);
  const [repostCountOverrides, setRepostCountOverrides] = useState<Record<string, number>>({});
  const [viewerViewportHeight, setViewerViewportHeight] = useState(() => typeof window !== 'undefined' ? (window.visualViewport?.height || window.innerHeight) : 0);

  // Keep the viewer inside the actually visible viewport when the mobile keyboard opens.
  useEffect(() => {
    const viewport = window.visualViewport;
    const updateHeight = () => setViewerViewportHeight(viewport?.height || window.innerHeight);
    updateHeight();
    viewport?.addEventListener('resize', updateHeight);
    viewport?.addEventListener('scroll', updateHeight);
    window.addEventListener('resize', updateHeight);
    return () => {
      viewport?.removeEventListener('resize', updateHeight);
      viewport?.removeEventListener('scroll', updateHeight);
      window.removeEventListener('resize', updateHeight);
    };
  }, []);

  // Save last watched position to localStorage whenever currentIndex changes
  useEffect(() => {
    if (currentPost?.id) {
      localStorage.setItem('nexora_last_reels_post_id', currentPost.id);
      localStorage.setItem('nexora_last_reels_index', String(currentIndex));
    }
  }, [currentIndex, currentPost?.id]);

  // Prevent background scrolling
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const scrollToIndex = (index: number) => {
    const nextIndex = Math.max(0, Math.min(postsToShow.length - 1, index));
    const container = scrollContainerRef.current;
    if (!container || container.clientHeight <= 0) {
      setCurrentIndex(nextIndex);
      return;
    }
    container.scrollTo({ top: nextIndex * container.clientHeight, behavior: 'smooth' });
  };

  const handleStageScroll = (event: React.UIEvent<HTMLDivElement>) => {
    if (isCommentsOpen) return;
    const container = event.currentTarget;
    const nextIndex = getNearestMediaIndex(container.scrollTop, container.clientHeight, postsToShow.length);
    if (nextIndex !== currentIndex) {
      setCurrentIndex(nextIndex);
      setIsCommentsOpen(false);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        if (currentIndex > 0) {
          scrollToIndex(currentIndex - 1);
          setIsCommentsOpen(false);
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        if (currentIndex < postsToShow.length - 1) {
          scrollToIndex(currentIndex + 1);
          setIsCommentsOpen(false);
        }
      } else if (e.key === 'Escape') {
        if (isCommentsOpen) {
          setIsCommentsOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, postsToShow.length, isCommentsOpen, onClose]);

  // Android Back & Global escape handling
  useEffect(() => {
    const handleEscape = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (isCommentsOpen) {
        setIsCommentsOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('nexora-escape', handleEscape);
    return () => window.removeEventListener('nexora-escape', handleEscape);
  }, [isCommentsOpen, onClose]);

  const handleNext = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (currentIndex < postsToShow.length - 1) {
      scrollToIndex(currentIndex + 1);
      setIsCommentsOpen(false);
    }
  };

  const handlePrev = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (currentIndex > 0) {
      scrollToIndex(currentIndex - 1);
      setIsCommentsOpen(false);
    }
  };

  const handleLike = async (postId = currentPost.id) => {
    setIsProcessing(true);
    const post = postsToShow.find(item => item.id === postId);
    const next = !(sparkOverrides[postId] ?? Boolean(post?.isLikedByUser));
    setSparkOverrides(previous => ({ ...previous, [postId]: next }));
    try {
      const saved = await onLikePost(postId);
      if (saved === false) setSparkOverrides(previous => ({ ...previous, [postId]: !next }));
    } catch {
      setSparkOverrides(previous => ({ ...previous, [postId]: !next }));
    }
    setIsProcessing(false);
  };

  // Comment Actions
  const handleSendComment = async () => {
    const content = commentInput.trim();
    if (!content || !onAddComment || isSendingComment) return;
    setIsSendingComment(true);
    setCommentError('');
    try {
      const saved = await onAddComment(currentPost.id, content);
      if (saved === false) {
        setCommentError('Your comment was not confirmed as saved. Your draft is still here. Please try again.');
        return;
      }
      setCommentInput('');
    } catch (error) {
      setCommentError(error instanceof Error ? error.message : 'Your comment could not be sent. Your draft is still here.');
    } finally {
      setIsSendingComment(false);
    }
  };

  const handleRepost = async (postId: string) => {
    if (!onRepostPost || isReposting) return;
    setIsReposting(true);
    try {
      const saved = await onRepostPost(postId);
      if (saved) setRepostCountOverrides(previous => ({ ...previous, [postId]: (previous[postId] ?? (postsToShow.find(post => post.id === postId)?.shares || 0)) + 1 }));
    } finally {
      setIsReposting(false);
    }
  };

  const handleSparkCommentLocal = (commentId: string) => {
    window.dispatchEvent(new CustomEvent('nexora-spark-comment', { 
      detail: { postId: currentPost.id, commentId } 
    }));
  };

  const handleSendReply = async (commentId: string) => {
    const content = replyInputs[commentId]?.trim();
    if (!content || !onAddReply || sendingReplyIds[commentId]) return;
    setSendingReplyIds(previous => ({ ...previous, [commentId]: true }));
    setReplyErrors(previous => ({ ...previous, [commentId]: '' }));
    const replyId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `reply-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const saved = await onAddReply(currentPost.id, commentId, content, replyId);
      if (!saved) {
        setReplyErrors(previous => ({ ...previous, [commentId]: 'Your reply was not confirmed as saved. Your draft is still here.' }));
        return;
      }
      setReplyInputs(previous => ({ ...previous, [commentId]: '' }));
      setActiveReplyFieldId(null);
    } catch (error) {
      setReplyErrors(previous => ({ ...previous, [commentId]: error instanceof Error ? error.message : 'Your reply could not be sent. Your draft is still here.' }));
    } finally {
      setSendingReplyIds(previous => ({ ...previous, [commentId]: false }));
    }
  };


  const relatedSearchQuery = useMemo(() => {
    const suggestion = typeof currentPost.searchSuggestion === 'string' ? currentPost.searchSuggestion.trim() : '';
    if (suggestion) return suggestion.slice(0, 100);
    const tags = Array.isArray(currentPost.tags) ? currentPost.tags : [];
    const firstTag = tags.find(tag => typeof tag === 'string' && tag.trim());
    if (firstTag) return firstTag.replace(/^#/, '').trim().slice(0, 100);
    const hashtag = currentPost.content?.match(/#[A-Za-z0-9_]+/)?.[0];
    if (hashtag) return hashtag.slice(1);
    return (currentPost.content || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  }, [currentPost.id, currentPost.searchSuggestion, currentPost.tags, currentPost.content]);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, ease: "easeOut" }}
      className="nx-reels-viewer fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center overflow-hidden w-full select-none"
      style={{ height: viewerViewportHeight ? `${viewerViewportHeight}px` : '100dvh', top: 0 }}
      data-comments-open={isCommentsOpen ? 'true' : 'false'}
    >
      {/* Related-content discovery replaces redundant top-right viewer controls. */}
      <div
        className={`absolute left-4 right-4 z-50 flex justify-center pointer-events-none ${isCommentsOpen ? 'hidden' : ''}`}
        style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
      >
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('openUniversalSearch', { detail: { query: relatedSearchQuery } }))}
          aria-label="Find related content"
          className="pointer-events-auto flex h-11 w-full max-w-[560px] items-center gap-3 rounded-full border border-white/12 bg-[#10131d]/82 px-4 text-left text-sm font-medium text-white/90 shadow-lg shadow-black/20 backdrop-blur-xl transition-colors hover:bg-[#171b29]/95 active:scale-[0.99]"
        >
          <Search className="h-4 w-4 shrink-0 text-violet-300" />
          <span className="min-w-0 flex-1 truncate">Find related content</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-white/45" />
        </button>
      </div>

      {/* Desktop Floating Navigation Arrows on edges */}
      {currentIndex > 0 && (
        <button 
          onClick={handlePrev}
          className="absolute left-6 z-40 p-3.5 bg-black/40 hover:bg-black/80 text-white rounded-full border border-white/10 backdrop-blur-md transition-all hidden md:block active:scale-95 cursor-pointer shadow-md"
          title="Previous video"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}
      
      {currentIndex < postsToShow.length - 1 && (
        <button 
          onClick={handleNext}
          className="absolute right-6 z-40 p-3.5 bg-black/40 hover:bg-black/80 text-white rounded-full border border-white/10 backdrop-blur-md transition-all hidden md:block active:scale-95 cursor-pointer shadow-md"
          title="Next video"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}

      {/* Full-screen vertical media pager. Native scroll + mandatory snap prevents half-visible posts. */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="w-full h-full min-h-0 bg-black relative overflow-hidden flex flex-col"
      >
        <div
          ref={scrollContainerRef}
          onScroll={handleStageScroll}
          className="relative min-h-0 w-full overflow-y-auto overscroll-y-contain touch-pan-y"
          style={{ height: isCommentsOpen ? '42%' : '100%', flex: isCommentsOpen ? '0 0 42%' : '1 1 100%', display: 'flex', flexDirection: 'column', scrollSnapType: 'y mandatory', scrollSnapStop: 'always', scrollbarWidth: 'none', overscrollBehaviorY: 'contain' }}
        >
          {postsToShow.map((post, idx) => {
            const isCurrent = idx === currentIndex;
            const isNearby = idx >= currentIndex - 1 && idx <= currentIndex + 3;
            const videoUrl = getImmersiveVideoUrl(post);
            const imageUrl = getImmersiveImageUrl(post);
            const isVideo = Boolean(videoUrl);
            const isPostSparked = sparkOverrides[post.id] ?? Boolean(post.isLikedByUser);
            const hasImages = Boolean(imageUrl);
            const connection = typeof navigator !== 'undefined'
              ? (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
              : undefined;
            const isSlowConnection = Boolean(connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType || ''));
            const postVideoIndex = postsToShow.slice(0, idx + 1).filter(item => Boolean(getImmersiveVideoUrl(item))).length - 1;
            const activeVideoIndex = postsToShow.slice(0, currentIndex + 1).filter(item => Boolean(getImmersiveVideoUrl(item))).length - 1;
            const preloadPlan = getVideoPreloadPlan({
              isVideo,
              isActive: isCurrent,
              postIndex: idx,
              activePostIndex: currentIndex,
              postVideoIndex,
              activeVideoIndex,
              isSlowConnection,
            });

            return (
              <section
                key={post.id}
                className="relative h-full min-h-full w-full shrink-0 overflow-hidden bg-black"
                style={{ height: '100%', minHeight: '100%', flex: '0 0 100%', scrollSnapAlign: 'start', scrollSnapStop: 'always' }}
                aria-label={isVideo ? 'Video post' : hasImages ? 'Photo post' : 'Post'}
              >
                {isNearby && isVideo ? (
                  <>
                  <NexoraVideoPlayer
                    post={{ ...post, isLikedByUser: sparkOverrides[post.id] ?? post.isLikedByUser }}
                    videoUrl={videoUrl}
                    onOpenFullscreen={() => {}}
                    onSpark={() => handleLike(post.id)}
                    isProcessing={isProcessing && isCurrent}
                    isActive={isCurrent}
                    hideTopRightSoundControl
                    preloadMode={preloadPlan.preloadMode}
                    isReleased={preloadPlan.isReleased}
                    shouldPreload={preloadPlan.shouldPreload}
                    isFollowing={followingIds ? followingIds.includes(post.userId || '') : isFollowing}
                    onToggleFollow={onToggleFollow ? () => onToggleFollow(post.userId || post.id) : undefined}
                    onCommentToggle={() => setIsCommentsOpen(open => !open)}
                    isCommentsOpen={isCurrent && isCommentsOpen}
                    onNotInterested={handleNext}
                    onViewProfile={(userId) => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userIdOrUsername: userId || post.userId || post.username } }));
                    }}
                    onViewSound={(soundId) => {
                      window.dispatchEvent(new CustomEvent('nexora-view-sound', { detail: { soundId } }));
                    }}
                  />
                  {isCurrent && !isCommentsOpen && (
                    <div className="nx-profile-video-actions absolute right-3 z-30 flex flex-col items-center gap-3" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 76px)' }} aria-label="Video actions">
                      <button type="button" onClick={event => { event.stopPropagation(); void handleLike(post.id); }} disabled={isProcessing} aria-label={isPostSparked ? 'Un-spark video' : 'Spark video'} className={`flex min-w-11 flex-col items-center gap-1 text-white drop-shadow-lg ${isPostSparked ? 'text-violet-300' : ''}`}>
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm"><Zap className={`h-6 w-6 ${isPostSparked ? 'fill-current text-violet-300' : ''}`} /></span><span className="text-[10px] font-semibold tabular-nums">{post.likes || 0}</span>
                      </button>
                      <button type="button" onClick={event => { event.stopPropagation(); setIsCommentsOpen(true); }} aria-label="Open comments" className="flex min-w-11 flex-col items-center gap-1 text-white drop-shadow-lg">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm"><MessageSquare className="h-6 w-6" /></span><span className="text-[10px] font-semibold tabular-nums">{post.commentsCount ?? post.comments?.length ?? 0}</span>
                      </button>
                      <button type="button" onClick={event => { event.stopPropagation(); void handleRepost(post.id); }} disabled={!onRepostPost || isReposting} aria-label="Repost video" className="flex min-w-11 flex-col items-center gap-1 text-white drop-shadow-lg disabled:opacity-50">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm"><Repeat2 className="h-6 w-6" /></span><span className="text-[10px] font-semibold tabular-nums">{repostCountOverrides[post.id] ?? post.shares ?? 0}</span>
                      </button>
                      <button type="button" onClick={event => { event.stopPropagation(); onBookmarkPost?.(post.id); }} disabled={!onBookmarkPost} aria-label={bookmarkedPostIds.includes(post.id) ? 'Remove bookmark' : 'Bookmark video'} aria-pressed={bookmarkedPostIds.includes(post.id)} className={`flex min-w-11 flex-col items-center gap-1 drop-shadow-lg disabled:opacity-50 ${bookmarkedPostIds.includes(post.id) ? 'text-violet-300' : 'text-white'}`}>
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm"><Bookmark className={`h-6 w-6 ${bookmarkedPostIds.includes(post.id) ? 'fill-current' : ''}`} /></span><span className="text-[10px] font-semibold tabular-nums">{post.bookmarksCount ?? post.saves ?? 0}</span>
                      </button>
                      <div className="flex min-w-11 flex-col items-center gap-1 text-white drop-shadow-lg" aria-label={`${post.views || 0} video views`}>
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm"><Eye className="h-5 w-5" /></span><span className="text-[10px] font-semibold tabular-nums">{post.views || 0}</span>
                      </div>
                    </div>
                  )}
                  </>
                ) : isNearby && hasImages ? (
                  <div className="h-full w-full">
                    <NexoraImagePlayer
                      post={{ ...post, isLikedByUser: sparkOverrides[post.id] ?? post.isLikedByUser }}
                      image={imageUrl}
                      images={post.images}
                      onSpark={() => handleLike(post.id)}
                      isProcessing={isProcessing && isCurrent}
                      isFollowing={followingIds ? followingIds.includes(post.userId || '') : isFollowing}
                      onToggleFollow={onToggleFollow ? () => onToggleFollow(post.userId || post.id) : undefined}
                      onCommentToggle={() => setIsCommentsOpen(open => !open)}
                      isCommentsOpen={isCurrent && isCommentsOpen}
                      onNotInterested={handleNext}
                      onViewProfile={(userId) => {
                        onClose();
                        window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userIdOrUsername: userId || post.userId || post.username } }));
                      }}
                      isActive={isCurrent}
                      shouldPreload={preloadPlan.shouldPreload}
                      isReleased={preloadPlan.isReleased}
                      isImmersive
                    />
                  </div>
                ) : isNearby ? (
                  <div className="flex h-full w-full items-center justify-center px-6 text-center">
                    <p className="max-w-xl px-4 text-base font-bold leading-relaxed text-white">{post.content}</p>
                  </div>
                ) : (
                  <div className="h-full w-full bg-black" aria-hidden="true" />
                )}
              </section>
            );
          })}
        </div>
        {/* THREADED COMMENTS DRAWER ACCORDION OVERLAY */}
        <AnimatePresence>
          {isCommentsOpen && (
            <motion.div
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 260 }}
              style={{ flex: '1 1 58%', minHeight: 0 }}
              className="nx-profile-video-comments relative z-40 min-h-0 w-full flex-1 rounded-t-2xl nx-glass-strong border-t border-white/10 flex flex-col px-3 pt-3 pb-[max(8px,env(safe-area-inset-bottom,0px))] shadow-md overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-2 border-b border-white/5 mb-1.5 shrink-0">
                <span className="text-xs font-semibold tracking-normal text-white flex items-center gap-2">
                  Comments ({currentPost.commentsCount ?? currentPost.comments?.length ?? 0})
                </span>
                <button
                  onClick={() => setIsCommentsOpen(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable List */}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain pr-1 mb-2 custom-scrollbar">
                {(!currentPost.comments || currentPost.comments.length === 0) && (
                  <p className="text-[11px] font-mono text-violet-300/40 italic py-6 text-center">
                    No comments yet. Start the conversation!
                  </p>
                )}
                {currentPost.comments?.map((c, commentIndex) => (
                  <div key={c.id} className="border-b border-white/[0.07] px-1 py-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <div 
                        className="flex gap-2 items-center cursor-pointer group/commentuser"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                          window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userIdOrUsername: c.userId || c.username } }));
                        }}
                      >
                        <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(c.avatar))} alt={c.name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                        <div>
                          <span className="font-sans font-semibold text-[11px] text-zinc-100 group-hover/commentuser:underline">{c.name}</span>
                          <span className="text-[9px] text-zinc-500 block group-hover/commentuser:underline">
                            @{c.username} • <RelativeTime timestamp={c.timestamp} />
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button 
                          onClick={() => handleSparkCommentLocal(c.id)}
                          className={`flex items-center gap-1 font-mono text-[10px] hover:text-violet-200 cursor-pointer transition-colors ${
                            c.isLikedByUser ? 'text-violet-200' : 'text-violet-400/50'
                          }`}
                        >
                          <Zap className="w-3 h-3 fill-current" />
                          <span>{c.likes}</span>
                        </button>
                        {(c.username === currentUser.username || currentPost.userId === currentUser.id) && (
                          <button
                            onClick={() => {
                              if (confirm('Delete this comment?')) {
                                window.dispatchEvent(new CustomEvent('nexora-delete-comment', { 
                                  detail: { postId: currentPost.id, commentIndex } 
                                }));
                              }
                            }}
                            className="p-1 text-red-400 hover:text-red-300 transition-colors rounded-md hover:bg-white/5 cursor-pointer"
                            title="Delete comment"
                          >
                            <Trash className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    
                    <p className="text-[12px] leading-[1.45] text-zinc-200 pl-8 font-sans break-words">{c.content}</p>

                    {/* Standard Threaded/Nested Replies */}
                    {c.replies && c.replies.length > 0 && (
                      <div className="pl-8 ml-2 space-y-1.5 pt-1 border-l border-white/10">
                        {c.replies.map(rep => (
                          <div key={rep.id} className="py-1 pl-2">
                            <div 
                              className="flex items-center gap-2 mb-1 cursor-pointer group/replyuser"
                              onClick={(e) => {
                                e.stopPropagation();
                                onClose();
                                window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userIdOrUsername: rep.userId || rep.username } }));
                              }}
                            >
                              <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(rep.avatar))} alt={rep.name} className="w-5 h-5 rounded-full object-cover" />
                              <div>
                                <span className="font-sans font-black text-violet-200 text-[11px] group-hover/replyuser:underline">{rep.name}</span>
                                <span className="text-[9px] font-mono text-violet-400/50 block group-hover/replyuser:underline">
                                  @{rep.username} • <RelativeTime timestamp={rep.timestamp} />
                                </span>
                              </div>
                            </div>
                            <p className="text-violet-200 pl-7 text-[11.5px] leading-relaxed">{rep.content}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Reply compose activator */}
                    <div className="pl-8">
                      {replyErrors[c.id] && <p role="alert" className="mt-1 text-[10px] text-rose-300">{replyErrors[c.id]}</p>}
                      {activeReplyFieldId === c.id ? (
                        <div className="flex gap-2 mt-2">
                          <input 
                            type="text"
                            placeholder="Write nested thread reply..."
                            value={replyInputs[c.id] || ''}
                            onChange={(e) => setReplyInputs(prev => ({ ...prev, [c.id]: e.target.value }))}
                            onKeyDown={(e) => { if(e.key === 'Enter' && !e.nativeEvent.isComposing) void handleSendReply(c.id); }}
                            disabled={!!sendingReplyIds[c.id]}
                            className="flex-1 nx-field py-1 px-3 text-xs text-white"
                          />
                          <button 
                            onClick={() => void handleSendReply(c.id)}
                            disabled={!!sendingReplyIds[c.id] || !replyInputs[c.id]?.trim()}
                            className="bg-violet-600 hover:bg-violet-500 p-1.5 rounded-xl text-white cursor-pointer"
                          >
                            {sendingReplyIds[c.id] ? '…' : <Send className="w-3.5 h-3.5" />}
                          </button>
                          <button 
                            onClick={() => setActiveReplyFieldId(null)}
                            className="text-violet-400 text-xs hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button 
                          onClick={() => setActiveReplyFieldId(c.id)}
                          className="text-[10px] font-mono text-violet-400 hover:text-white flex items-center gap-1 mt-1 cursor-pointer"
                        >
                          Reply to Thread 💬
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Main comment form */}
              {commentError && <p role="alert" className="text-[11px] text-rose-300 px-1">{commentError}</p>}
              <div className="flex items-center gap-2 pt-2 border-t border-white/5 shrink-0">
                <input 
                  type="text"
                  placeholder="Add a comment..."
                  value={commentInput}
                  enterKeyHint="send"
                  autoComplete="off"
                  onChange={(e) => setCommentInput(e.target.value)}
                  onKeyDown={(e) => { if(e.key === 'Enter' && !e.nativeEvent.isComposing) void handleSendComment(); }}
                  disabled={isSendingComment}
                  className="min-w-0 flex-1 nx-field py-2.5 px-3 text-sm text-white placeholder-zinc-500"
                />
                <button 
                  onClick={() => void handleSendComment()}
                  disabled={isSendingComment || !commentInput.trim()}
                  className="nx-btn-primary !min-h-0 py-2 px-4 text-xs disabled:opacity-50"
                >
                  <span>{isSendingComment ? 'Sending…' : 'Send'}</span>
                  <Send className="w-3 h-3" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}