import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, Flame, ArrowRight, Play, X, UserPlus, Check, Trash2, Clock, Globe, Users, Radio } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { User, Post, Chat } from '../types';
import { SettingsService } from '../services/firebase/settingsService';
import { normalizeFeedPreferences } from '../services/discovery/feedPreferences';
import { auth } from '../services/firebase/config';
import PurpleVerifiedBadge from './VohVerifiedBadge';
import { searchCreators, searchPosts, recommendCreators, rankTrendingTopics, rankPosts } from '../services/discovery/discoveryService';
import { searchPublicDirectory, type PublicDirectoryResult } from '../services/firebase/directorySearchService';
import { getNexoraTrendingTopics, searchNexora, type NexoraSearchResult } from '../services/firebase/universalSearchService';
import { getTranslations } from '../utils/translations';
import { readUserScopedJson } from '../utils/userScopedStorage';

interface ExploreViewProps {
  creators: User[];
  posts: Post[];
  chats?: Chat[];
  setSelectedTag: (tag: string | null) => void;
  setActiveTab: (tab: any) => void;
  onLikePost: (postId: string) => void;
  onToggleFollow?: (creatorId: string) => void;
  followingIds: string[];
  onViewProfile?: (userIdOrUsername: string) => void;
  interestDNA?: Record<string, number>;
  currentUserId?: string;
  onOpenVohAi: () => void;
  locale?: string;
}

export default function ExploreView({
  creators,
  posts,
  chats = [],
  setSelectedTag,
  setActiveTab,
  onLikePost,
  onToggleFollow,
  followingIds,
  onViewProfile,
  interestDNA = {},
  currentUserId = '',
  onOpenVohAi,
  locale = 'en'
}: ExploreViewProps) {
  const copy = getTranslations(locale);
  const [localSearch, setLocalSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [searchFilterType, setSearchFilterType] = useState<'all' | 'users' | 'posts' | 'videos' | 'communities' | 'live' | 'events' | 'services' | 'hashtags'>('all');
  const [showAllPulse, setShowAllPulse] = useState(false);
  const [blockedCreatorIds, setBlockedCreatorIds] = useState<string[]>(() => readUserScopedJson(localStorage, 'nexora_blocked_users', currentUserId, []));
  const [mutedCreatorIds, setMutedCreatorIds] = useState<string[]>(() => readUserScopedJson(localStorage, 'nexora_muted_users', currentUserId, []));

  useEffect(() => {
    setBlockedCreatorIds(readUserScopedJson(localStorage, 'nexora_blocked_users', currentUserId, []));
    setMutedCreatorIds(readUserScopedJson(localStorage, 'nexora_muted_users', currentUserId, []));
  }, [currentUserId]);

  // Use the same owner-scoped relationship preferences as For You. Local
  // storage is only the offline/guest fallback, never the signed-in source.
  useEffect(() => {
    if (!currentUserId || auth.currentUser?.uid !== currentUserId) return;
    let cancelled = false;
    SettingsService.getSettings(currentUserId).then(settings => {
      if (cancelled) return;
      const preferences = normalizeFeedPreferences(settings.feed);
      setBlockedCreatorIds(preferences.blockedCreatorIds);
      setMutedCreatorIds(preferences.mutedCreatorIds);
    }).catch(() => {
      // Keep the existing local fallback if the preference read is unavailable.
    });
    return () => { cancelled = true; };
  }, [currentUserId]);

  const [directoryResults, setDirectoryResults] = useState<PublicDirectoryResult | null>(null);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState('');
  const [directoryLoadingMore, setDirectoryLoadingMore] = useState(false);
  const [universalResults, setUniversalResults] = useState<NexoraSearchResult | null>(null);
  const [universalLoading, setUniversalLoading] = useState(false);
  const [universalLoadingMore, setUniversalLoadingMore] = useState(false);
  const [universalError, setUniversalError] = useState('');
  const [serverTrendingTags, setServerTrendingTags] = useState<Array<[string, number]>>([]);
  const universalRequestKey = useRef('');
  universalRequestKey.current = currentUserId + ':' + debouncedSearch.trim();
  const directoryRequestKey = useRef('');
  directoryRequestKey.current = currentUserId + ':' + debouncedSearch.trim();

  // Signed-in discovery uses the privacy-filtered server directory for people,
  // Pages and public Circles. Local post search remains scoped to loaded public posts.
  useEffect(() => {
    const term = debouncedSearch.trim();
    if (!currentUserId || term.length < 2) {
      setDirectoryResults(null);
      setDirectoryLoading(false);
      setDirectoryError('');
      return;
    }
    let cancelled = false;
    setDirectoryLoading(true);
    setDirectoryLoadingMore(false);
    setDirectoryResults(null);
    setDirectoryError('');
    void searchPublicDirectory(term).then(results => {
      if (!cancelled) setDirectoryResults(results);
    }).catch(error => {
      if (!cancelled) {
        setDirectoryResults(null);
        setDirectoryError(error instanceof Error ? error.message : 'Directory search is temporarily unavailable.');
      }
    }).finally(() => {
      if (!cancelled) setDirectoryLoading(false);
    });
    return () => { cancelled = true; };
  }, [currentUserId, debouncedSearch]);

  useEffect(() => {
    if (!currentUserId) { setServerTrendingTags([]); return; }
    let active = true;
    void getNexoraTrendingTopics().then(topics => {
      if (active) setServerTrendingTags(topics.map(topic => ['#' + topic.tag, topic.postCount] as [string, number]));
    }).catch(() => { if (active) setServerTrendingTags([]); });
    return () => { active = false; };
  }, [currentUserId]);
  // Server-indexed search spans public NEXORA content, not only loaded feed items.
  useEffect(() => {
    const term = debouncedSearch.trim();
    if (!currentUserId || term.length < 2) { setUniversalResults(null); setUniversalLoading(false); setUniversalError(''); return; }
    let cancelled = false;
    setUniversalLoading(true); setUniversalResults(null); setUniversalError('');
    void searchNexora(term).then(result => { if (!cancelled) setUniversalResults(result); })
      .catch(error => { if (!cancelled) setUniversalError(error instanceof Error ? error.message : 'NEXORA-wide search is temporarily unavailable.'); })
      .finally(() => { if (!cancelled) setUniversalLoading(false); });
    return () => { cancelled = true; };
  }, [currentUserId, debouncedSearch]);

  const loadMoreUniversalResults = async () => {
    const cursor = universalResults?.nextCursor; const term = debouncedSearch.trim();
    const requestKey = universalRequestKey.current;
    if (!currentUserId || !cursor || universalLoadingMore || term.length < 2) return;
    setUniversalLoadingMore(true); setUniversalError('');
    try {
      const next = await searchNexora(term, cursor);
      if (universalRequestKey.current !== requestKey) return;
      setUniversalResults(current => current ? {
        results: [...new Map([...current.results, ...next.results].map(item => [item.id, item])).values()],
        nextCursor: next.nextCursor, query: next.query,
      } : next);
    } catch (error) { if (universalRequestKey.current === requestKey) setUniversalError(error instanceof Error ? error.message : 'More search results could not be loaded.'); }
    finally { if (universalRequestKey.current === requestKey) setUniversalLoadingMore(false); }
  };
  // Continue the server directory using its opaque, query-bound cursor. Results
  // are merged by stable document ID so overlapping prefix indexes never duplicate cards.
  const loadMoreDirectoryResults = async () => {
    const cursor = directoryResults?.nextCursor;
    const term = debouncedSearch.trim();
    const requestKey = directoryRequestKey.current;
    if (!currentUserId || !cursor || directoryLoadingMore || term.length < 2) return;
    setDirectoryLoadingMore(true);
    setDirectoryError('');
    try {
      const next = await searchPublicDirectory(term, cursor);
      if (directoryRequestKey.current !== requestKey) return;
      setDirectoryResults(current => {
        if (!current) return next;
        const mergeById = <T extends { id: string },>(previous: T[], incoming: T[]) =>
          [...new Map([...previous, ...incoming].map(item => [item.id, item])).values()];
        return {
          people: mergeById(current.people, next.people),
          pages: mergeById(current.pages, next.pages),
          circles: mergeById(current.circles, next.circles),
          nextCursor: next.nextCursor,
        };
      });
    } catch (error) {
      if (directoryRequestKey.current === requestKey) setDirectoryError(error instanceof Error ? error.message : 'More directory results could not be loaded.');
    } finally {
      if (directoryRequestKey.current === requestKey) setDirectoryLoadingMore(false);
    }
  };

    // Debounce search input for performance
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(localSearch);
    }, 150);
    return () => clearTimeout(timer);
  }, [localSearch]);

  // Recent topic momentum is based on real loaded posts from multiple creators.
  const localTrendingTags = useMemo(() => rankTrendingTopics(posts, { windowHours: 168, minPosts: 2, limit: 6 })
    .map(topic => [`#${topic.tag}`, topic.postCount] as [string, number]), [posts]);
  const trendingTags = serverTrendingTags.length ? serverTrendingTags.slice(0, 6) : localTrendingTags;

  // Personalize creator suggestions using the signed-in user's interest profile.
  const suggestedCreators = useMemo(() => recommendCreators(creators, {
    followingIds,
    blockedCreatorIds,
    mutedCreatorIds,
    interests: interestDNA,
    limit: 12,
  }).map(item => item.creator), [creators, followingIds, blockedCreatorIds, mutedCreatorIds, interestDNA]);
  const recentChats = chats.filter(chat => chat.requestStatus !== 'pending' && chat.requestStatus !== 'declined' && chat.requestStatus !== 'blocked').slice(0, 8);

  // Use the same quality, freshness, interest and safety ranking as the main feed,
  // then diversify creators so Explore introduces people beyond the accounts you own.
  const discoveryPosts = useMemo(() => rankPosts(posts, {
    followingIds,
    interestDNA,
    blockedCreatorIds,
    mutedCreatorIds,
    mode: 'forYou',
    maxPostsPerCreator: 2,
    maxConsecutivePostsPerCreator: 1,
  }).map(item => item.post).filter(post => post.userId !== currentUserId).slice(0, 18),
  [posts, followingIds, interestDNA, blockedCreatorIds, mutedCreatorIds, currentUserId]);

  // Filtered lists for search
  const filteredPosts = useMemo(() => {
    return universalResults?.results.length ? [] : searchPosts(posts, debouncedSearch);
  }, [posts, debouncedSearch, universalResults]);

  const filteredCreators = useMemo(() => searchCreators(creators, debouncedSearch, { limit: 50 }), [creators, debouncedSearch]);

  const filteredVideos = useMemo(() => {
    return universalResults?.results.length ? [] : searchPosts(posts, debouncedSearch, { videosOnly: true });
  }, [posts, debouncedSearch, universalResults]);

  const hasActiveSearch = debouncedSearch.trim().length > 0;
  const matchedChats = chats.filter(chat =>
    chat.requestStatus !== 'pending' && chat.requestStatus !== 'declined' && chat.requestStatus !== 'blocked' && (
      (chat.partnerName || '').toLocaleLowerCase().includes(debouncedSearch.trim().toLocaleLowerCase()) ||
      (chat.lastMessage || '').toLocaleLowerCase().includes(debouncedSearch.trim().toLocaleLowerCase()) ||
      (chat.groupCategory || '').toLocaleLowerCase().includes(debouncedSearch.trim().toLocaleLowerCase())
    )
  ).slice(0, 6);
  const hasUniversalHits = Boolean(universalResults?.results.length || universalResults?.nextCursor);
  const hasMoreSearchResults = Boolean(universalResults?.nextCursor || directoryResults?.nextCursor);
  const indexedPersonIds = new Set((universalResults?.results || []).filter(hit => hit.kind === 'person').map(hit => hit.targetId));
  const searchPeople = currentUserId && directoryResults
    ? directoryResults.people.filter(person => !indexedPersonIds.has(person.id))
    : filteredCreators.filter(person => !indexedPersonIds.has(person.id));
  const indexedPageIds = new Set((universalResults?.results || []).filter(hit => hit.kind === 'page').map(hit => hit.targetId));
  const indexedCircleIds = new Set((universalResults?.results || []).filter(hit => hit.kind === 'circle').map(hit => hit.targetId));
  const searchPages = (directoryResults?.pages || []).filter(page => !indexedPageIds.has(page.id));
  const searchCircles = (directoryResults?.circles || []).filter(circle => !indexedCircleIds.has(circle.id));
  const directoryEntryCount = searchPages.length + searchCircles.length;
  const serverHits = universalResults?.results || [];
  const filteredServerHits = serverHits.filter(hit => {
    if (searchFilterType === 'all') return true;
    if (searchFilterType === 'users') return hit.kind === 'person';
    if (searchFilterType === 'posts') return hit.kind === 'post';
    if (searchFilterType === 'videos') return hit.kind === 'video';
    if (searchFilterType === 'communities') return hit.kind === 'page' || hit.kind === 'circle' || hit.kind === 'poll' || hit.kind === 'announcement';
    if (searchFilterType === 'live') return hit.kind === 'live';
    if (searchFilterType === 'events') return hit.kind === 'event';
    if (searchFilterType === 'services') return hit.kind === 'service' || hit.kind === 'update';
    if (searchFilterType === 'hashtags') return hit.kind === 'hashtag';
    return false;
  });
  const visibleResultCount = filteredServerHits.length + searchPeople.length + matchedChats.length + (hasUniversalHits ? 0 : filteredPosts.length + filteredVideos.length) + directoryEntryCount;

  const openFeedPost = (postId: string) => {
    if (!postId) return;
    setSelectedTag(null);
    setActiveTab('feed');
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-post', { detail: { postId } })), 650);
  };

  return (
    <div id="explore-view-master-panel" className="nx-page-shell nx-explore-shell space-y-5 pb-12 max-w-5xl mx-auto px-4 sm:px-6">
      
      {/* Search Header & Input */}
      <div className="nx-page-header sticky top-0 z-30 pb-3 pt-3 px-3 sm:px-0 space-y-3 border-b">
        <div className="flex items-baseline gap-2 px-1">
          <span className="text-lg sm:text-xl font-extrabold tracking-tight nx-gradient-text leading-none">NEXORA</span>
          <span className="nx-eyebrow">Search</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-violet-400" />
            <input
              type="text"
              placeholder="Search people, posts, videos, chats, Pages and more"
              aria-label="Search people, posts, videos, hashtags and communities"
              autoComplete="off"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              className="nx-field w-full pl-11 pr-10 text-sm font-sans"
            />
            {localSearch && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setLocalSearch('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>


      </div>

      {/* SEARCH RESULTS VIEW */}
      {hasActiveSearch ? (
        <div id="explore-search-results" className="space-y-6 text-left">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-mono text-violet-400 uppercase tracking-widest font-extrabold">
              Found {visibleResultCount} {visibleResultCount === 1 ? 'result' : 'results'} for "{debouncedSearch}"
            </h2>
            <button
              onClick={() => { setLocalSearch(''); setSearchFilterType('all'); }}
              className="text-[11px] font-mono text-violet-300 hover:text-violet-200 font-bold uppercase cursor-pointer"
            >
              Clear Search ✖
            </button>
          </div>
          {directoryLoading && <p role="status" className="px-1 text-[10px] text-violet-300">Searching…</p>}
          {universalLoading && <p role="status" className="px-1 text-[10px] text-violet-300">Searching across NEXORA…</p>}
          {universalError && <p role="alert" className="px-1 text-[10px] text-amber-300">{universalError}</p>}
          {directoryError && <p role="alert" className="px-1 text-[10px] text-amber-300">Live directory search is unavailable: {directoryError} Showing locally loaded results where possible.</p>}

          {visibleResultCount === 0 && (directoryLoading || universalLoading) ? (
            <p role="status" className="py-8 text-center text-xs text-zinc-400">Searching NEXORA…</p>
          ) : visibleResultCount === 0 && hasMoreSearchResults ? (
            <div className="space-y-3 py-8 text-center">
              <p className="text-xs text-zinc-400">More matching results are available.</p>
              {universalResults?.nextCursor && <button type="button" onClick={() => void loadMoreUniversalResults()} disabled={universalLoadingMore} className="mx-2 text-xs font-semibold text-violet-300 hover:text-white disabled:opacity-50">{universalLoadingMore ? 'Loading…' : 'Load more NEXORA results'}</button>}
              {directoryResults?.nextCursor && <button type="button" onClick={() => void loadMoreDirectoryResults()} disabled={directoryLoadingMore} className="mx-2 text-xs font-semibold text-violet-300 hover:text-white disabled:opacity-50">{directoryLoadingMore ? 'Loading…' : 'Load more people and communities'}</button>}
            </div>
          ) : visibleResultCount === 0 ? (
            <div className="py-12 text-center space-y-2 my-8">
              <Search className="mx-auto h-7 w-7 text-zinc-600" />
              <h3 className="text-sm font-semibold text-white">No matches found</h3>
              <p className="text-xs text-zinc-400 max-w-sm mx-auto font-sans">We couldn't find anything matching “{debouncedSearch}”. Try another name, username or keyword.</p>
            </div>
          ) : (
            <div className="space-y-8">
              {hasUniversalHits && (
                <section aria-label="NEXORA-wide search results" className="space-y-3">
                  <div className="flex items-center justify-between border-b border-violet-400/20 pb-2">
                    <h3 className="text-[10px] font-mono font-bold uppercase tracking-widest text-violet-300">Across NEXORA ({filteredServerHits.length})</h3>
                    <span className="text-[9px] font-mono uppercase text-zinc-500">Ranked · privacy-filtered</span>
                  </div>
                  <div className="divide-y divide-white/5">
                    {filteredServerHits.map(hit => (
                      <button key={hit.id} type="button" onClick={() => {
                        if (hit.kind === 'person') onViewProfile?.(hit.targetId);
                        else if (hit.kind === 'hashtag') { setActiveTab('feed'); setSelectedTag(hit.targetId); }
                        else if (hit.kind === 'post' || hit.kind === 'video') openFeedPost(hit.targetId);
                        else if (hit.kind === 'live') {
                          setActiveTab('live');
                          window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-live', { detail: { sessionId: hit.targetId } })), 650);
                        }
                        else if (hit.kind === 'circle') setActiveTab('matrix');
                        else setActiveTab('communities');
                      }} className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-white/[0.025]">
                        <div className="flex items-start gap-3">
                          {hit.image ? <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(hit.image))} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-xs font-bold text-violet-200">{hit.kind === 'hashtag' ? '#' : hit.kind.slice(0,1).toUpperCase()}</span>}
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-xs font-bold text-white">{hit.title}</span>
                              <span className="shrink-0 rounded-md border border-violet-400/20 px-1.5 py-0.5 text-[8px] font-mono uppercase text-violet-300">{hit.kind}</span>
                            </span>
                            {hit.subtitle && <span className="mt-0.5 block truncate text-[10px] text-violet-300">{hit.subtitle}</span>}
                            {hit.excerpt && <span className="mt-1 block line-clamp-2 text-[10px] leading-relaxed text-zinc-400">{hit.excerpt}</span>}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                  {filteredServerHits.length === 0 && !universalLoading && <p className="rounded-2xl nx-surface p-5 text-center text-xs text-zinc-400">No indexed matches in this category. Try another filter or search term.</p>}
                  {universalResults.nextCursor && (
                    <div className="flex justify-center">
                      <button type="button" disabled={universalLoadingMore} onClick={() => void loadMoreUniversalResults()} className="min-h-11 rounded-xl border border-violet-400/30 bg-violet-500/10 px-5 py-2 text-xs font-mono font-bold uppercase text-violet-200 hover:bg-violet-500/20 disabled:opacity-60">
                        {universalLoadingMore ? 'Loading more…' : 'See more results'}
                      </button>
                    </div>
                  )}
                </section>
              )}
              
              {matchedChats.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-[10px] font-mono text-violet-400 uppercase tracking-wider font-bold">Chats ({matchedChats.length})</h3>
                  <div className="divide-y divide-white/5">
                    {matchedChats.map(chat => (
                      <button key={chat.id} type="button" onClick={() => {
                        setActiveTab('inbox');
                        window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: chat.id } })), 500);
                      }} className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-white/[0.025]">
                        <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(chat.partnerAvatar || ''))} alt="" className="h-10 w-10 shrink-0 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">{chat.partnerName || 'NEXORA member'}</span>
                          <span className="mt-0.5 block truncate text-xs text-zinc-500">{chat.lastMessage || chat.groupCategory || 'Conversation'}</span>
                        </span>
                        <span className="text-xs text-zinc-600">Open</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Users Section */}
              {(searchFilterType === 'all' || searchFilterType === 'users') && searchPeople.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-[10px] font-mono text-violet-400 uppercase tracking-wider font-bold">Users ({searchPeople.length})</h3>
                  <div className="divide-y divide-white/5">
                    {searchPeople.map(user => (
                      <div
                        key={user.id}
                        className="flex items-center justify-between gap-3 py-3 transition-colors group"
                      >
                        <button
                          type="button"
                          aria-label={`View ${user.name}'s profile`}
                          onClick={() => {
                            onViewProfile?.(user.id);
                          }}
                          className="min-w-0 flex flex-1 items-center gap-3 overflow-hidden rounded-lg text-left focus-visible:outline-2 focus-visible:outline-violet-300"
                        >
                          <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(user.avatar))} alt="" loading="lazy" decoding="async" className="w-11 h-11 rounded-full object-cover bg-white/5" />
                          <div className="overflow-hidden">
                            <div className="flex items-center gap-1.5">
                              <h4 className="text-xs font-bold text-white truncate">{user.name}</h4>
                              {user.isVerified && <PurpleVerifiedBadge />}
                            </div>
                            <span className="text-[10px] font-mono text-violet-400 truncate block">@{user.username}</span>
                            <p className="text-[10px] text-zinc-400 truncate mt-0.5">{user.bio || 'Nexora Creator'}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-pressed={followingIds.includes(user.id)}
                          aria-label={followingIds.includes(user.id) ? `Unfollow ${user.username}` : `Follow ${user.username}`}
                          onClick={() => {
                            onToggleFollow?.(user.id);
                          }}
                          className={`px-4 py-1.5 rounded-xl text-[10px] font-mono font-bold uppercase transition-all cursor-pointer shrink-0 ${
                            followingIds.includes(user.id)
                              ? 'bg-white/10 text-zinc-300 hover:bg-white/20'
                              : 'bg-violet-600 text-white hover:bg-violet-500'
                          }`}
                        >
                          {followingIds.includes(user.id) ? 'Following' : 'Follow'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Posts Section */}
              {(searchFilterType === 'all' || searchFilterType === 'posts') && filteredPosts.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-[10px] font-mono text-violet-400 uppercase tracking-wider font-bold">Posts & Discussions ({filteredPosts.length})</h3>
                  <div className="space-y-3">
                    {filteredPosts.map(post => (
                      <div key={post.id} className="py-3 border-b border-white/5 space-y-2">
                        <div className="flex items-center justify-between">
                          <button type="button" onClick={() => onViewProfile?.(post.userId || post.username)} aria-label={`View @${post.username}'s profile`} className="flex min-h-11 items-center gap-2.5 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-violet-300 focus-visible:outline-offset-2">
                            <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(post.avatar))} alt="" className="w-8 h-8 rounded-lg object-cover" />
                            <span>
                              <span className="flex items-center gap-1">
                                <span className="text-xs font-bold text-white">{post.name}</span>
                                {post.isVerified && <PurpleVerifiedBadge />}
                              </span>
                              <span className="block text-[9px] font-mono text-zinc-400">@{post.username}</span>
                            </span>
                          </button>
                          <span className="text-[9px] font-mono text-violet-400 bg-violet-600/10 px-2 py-0.5 rounded-full border border-white/10">Post</span>
                        </div>
                        <p className="text-xs text-zinc-200 leading-relaxed font-sans">{post.content}</p>
                        <button type="button" onClick={() => openFeedPost(post.id)} className="min-h-9 rounded-lg border border-violet-300/20 bg-violet-500/10 px-3 text-[10px] font-semibold text-violet-200 transition-colors hover:bg-violet-500/20">Open post</button>
                        {post.tags && post.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {post.tags.map(t => (
                              <button 
                                key={t} 
                                onClick={() => {
                                  setSelectedTag(t);
                                  setActiveTab('feed');
                                }}
                                className="text-[10px] font-mono text-violet-300 bg-violet-950/40 border border-white/10 px-2 py-0.5 rounded-lg hover:bg-violet-900/40 transition-colors"
                              >
                                #{t}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Videos Section */}
              {(searchFilterType === 'all' || searchFilterType === 'videos') && filteredVideos.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-[10px] font-mono text-violet-400 uppercase tracking-wider font-bold">Videos ({filteredVideos.length})</h3>
                  <div className="divide-y divide-white/5">
                    {filteredVideos.map(video => (
                      <div key={video.id} className="py-3 border-b border-white/5 space-y-2 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="relative w-12 h-14 rounded-xl overflow-hidden bg-black shrink-0 border border-white/10">
                            {video.videoUrl ? (
                              <video src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(video.videoUrl))} poster={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(video.image || '')) || undefined} className="w-full h-full object-cover" muted playsInline preload="none" aria-hidden="true" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs">🎥</div>
                            )}
                            <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                              <Play className="w-4 h-4 text-white fill-white drop-shadow" />
                            </div>
                          </div>
                          <div className="overflow-hidden">
                            <h4 className="text-xs font-bold text-white truncate">{video.content || 'Untitled Video'}</h4>
                            <span className="text-[10px] font-mono text-violet-400 truncate block">@{video.username}</span>
                            <span className="text-[9px] font-mono text-zinc-500 block mt-0.5">{video.likes || 0} sparks</span>
                          </div>
                        </div>
                        <button 
                          onClick={() => openFeedPost(video.id)}
                          className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-mono font-bold uppercase transition-all shrink-0 cursor-pointer shadow-md"
                        >
                          Watch
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(searchFilterType === 'all' || searchFilterType === 'communities') && directoryEntryCount > 0 && (
                <div className="space-y-3">
                  <h3 className="text-[10px] font-mono text-violet-300 uppercase tracking-wider font-bold">Pages & Circles ({directoryEntryCount})</h3>
                  <div className="divide-y divide-white/5">
                    {searchPages.map(page => (
                      <button key={'page-' + page.id} type="button" onClick={() => {
                        try { window.sessionStorage.setItem('nexora_community_search_handoff', debouncedSearch); } catch {}
                        setActiveTab('communities');
                      }} className="w-full py-3 text-left transition-colors hover:bg-white/[0.025]">
                        <span className="block text-xs font-bold text-white">{page.name}</span>
                        <span className="block text-[10px] text-violet-300">@{page.username} · {page.category}</span>
                        <span className="mt-1 block text-[10px] leading-relaxed text-zinc-400">{page.description || 'NEXORA Page'}</span>
                      </button>
                    ))}
                    {searchCircles.map(circle => (
                      <button key={'circle-' + circle.id} type="button" onClick={() => {
                        try { window.sessionStorage.setItem('nexora_community_search_handoff', debouncedSearch); } catch {}
                        setActiveTab('communities');
                      }} className="w-full py-3 text-left transition-colors hover:bg-white/[0.025]">
                        <span className="block text-xs font-bold text-white">{circle.name}</span>
                        <span className="block text-[10px] text-violet-300">Public Circle</span>
                        <span className="mt-1 block text-[10px] leading-relaxed text-zinc-400">{circle.description || 'Explore this public Circle'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(searchFilterType === 'all' || searchFilterType === 'communities') && (
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] py-3">
                  <p className="text-xs text-zinc-400">{directoryLoading ? 'Searching Nexora…' : directoryError ? directoryError : 'Explore and join communities.'}</p>
                  <button type="button" onClick={() => {
                    try { window.sessionStorage.setItem('nexora_community_search_handoff', debouncedSearch); } catch {}
                    setActiveTab('communities');
                  }} className="min-h-9 px-2 text-[10px] font-mono font-bold uppercase text-violet-300 hover:text-white shrink-0 transition-colors">Open hub</button>
                </div>
              )}

              {currentUserId && directoryResults?.nextCursor && (searchFilterType === 'all' || searchFilterType === 'users' || searchFilterType === 'communities') && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={directoryLoadingMore}
                    onClick={() => void loadMoreDirectoryResults()}
                    className="min-h-11 rounded-xl border border-violet-400/30 bg-violet-500/10 px-5 py-2 text-xs font-mono font-bold uppercase text-violet-200 transition-colors hover:bg-violet-500/20 disabled:cursor-wait disabled:opacity-60"
                  >
                    {directoryLoadingMore ? 'Loading more…' : 'See more results'}
                  </button>
                </div>
              )}

            </div>
          )}
        </div>
      ) : (
        /* SEARCH HOME: recent searches and suggested people only */
        <div className="space-y-8 text-left">
          {recentChats.length > 0 && (
            <section aria-labelledby="explore-recent-chats-heading" className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 id="explore-recent-chats-heading" className="text-sm font-semibold text-white">Recent chats</h3>
                <button type="button" onClick={() => setActiveTab('inbox')} className="text-xs text-zinc-500 hover:text-zinc-300">See all</button>
              </div>
              <div className="divide-y divide-white/5">
                {recentChats.map(chat => (
                  <button key={chat.id} type="button" onClick={() => {
                    setActiveTab('inbox');
                    window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: chat.id } })), 500);
                  }} className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-white/[0.025]">
                    <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(chat.partnerAvatar || ''))} alt="" className="h-11 w-11 shrink-0 rounded-full bg-white/5 object-cover" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{chat.partnerName || 'NEXORA member'}</span>
                      <span className="mt-0.5 block truncate text-xs text-zinc-500">{chat.lastMessage || (chat.isGroup ? 'Group conversation' : 'Start a conversation')}</span>
                    </span>
                    {chat.unreadCount > 0 && <span className="min-w-5 rounded-full bg-violet-600 px-1.5 py-0.5 text-center text-[10px] font-semibold text-white">{chat.unreadCount > 99 ? '99+' : chat.unreadCount}</span>}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="suggested-people-heading" className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h3 id="suggested-people-heading" className="text-sm font-semibold text-white">People you may know</h3>
            </div>
            {suggestedCreators.length === 0 ? (
              <p className="py-3 text-sm text-zinc-500">People will appear here as your network grows.</p>
            ) : (
              <div className="divide-y divide-white/5">
                {suggestedCreators.slice(0, 12).map(user => (
                  <div key={user.id} className="flex items-center gap-3 py-3">
                    <button type="button" onClick={() => onViewProfile?.(user.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(user.avatar))} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-full object-cover bg-white/5" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-white">{user.name}</span>
                          {user.isVerified && <PurpleVerifiedBadge />}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-zinc-500">@{user.username}</span>
                      </span>
                    </button>
                    <button type="button" onClick={() => onToggleFollow?.(user.id)} className={`min-h-9 rounded-full px-4 text-xs font-semibold transition-colors ${followingIds.includes(user.id) ? 'text-zinc-400 bg-white/5' : 'text-white bg-violet-600 hover:bg-violet-500'}`}>
                      {followingIds.includes(user.id) ? 'Following' : 'Follow'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

    </div>
  );
}
