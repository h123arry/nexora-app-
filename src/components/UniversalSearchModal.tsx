import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Search, X, Users, MessageSquare, Briefcase, Bookmark, Cpu, Globe, ArrowRight, Sparkles, Hash, Clock, Trash2, Plus, Shield, Heart, Play, Radio, ChevronRight } from 'lucide-react';
import { User, Post, Chat } from '../types';
import { searchPublicDirectory, type PublicDirectoryResult } from '../services/firebase/directorySearchService';
import { searchNexora, type NexoraSearchResult } from '../services/firebase/universalSearchService';
import { clearRecentSearches, deleteRecentSearch, listRecentSearches, saveRecentSearch } from '../services/firebase/searchHistoryService';
import { trackClientObservation } from '../services/analyticsService';

interface UniversalSearchModalProps {
  isOpen: boolean;
  initialQuery?: string;
  onClose: () => void;
  currentUser: User;
  posts: Post[];
  users: User[];
  chats: Chat[];
  onSelectTab: (tab: string) => void;
  onOpenCreatePost: (mode?: string) => void;
  onViewProfile: (user: User) => void;
}

function searchText(value: unknown): string { return typeof value === 'string' ? value.normalize('NFKC').toLocaleLowerCase().trim() : ''; }
function readRecentSearches(userId: string): string[] { try { const saved = localStorage.getItem('nexora_recent_searches_' + userId); const parsed = saved ? JSON.parse(saved) : []; return Array.isArray(parsed) ? [...new Set(parsed.filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean))].slice(0, 10) : []; } catch { return []; } }

export default function UniversalSearchModal({
  isOpen,
  initialQuery = '',
  onClose,
  currentUser,
  posts,
  users,
  chats,
  onSelectTab,
  onOpenCreatePost,
  onViewProfile,
}: UniversalSearchModalProps) {
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (isOpen) setQuery(initialQuery.trim());
  }, [isOpen, initialQuery]);

  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches(currentUser.id));
  const [serverResults, setServerResults] = useState<PublicDirectoryResult | null>(null);
  const [serverSearchLoading, setServerSearchLoading] = useState(false);
  const [serverSearchError, setServerSearchError] = useState('');
  const [serverCursorLoading, setServerCursorLoading] = useState(false);
  const [universalSearchResults, setUniversalSearchResults] = useState<NexoraSearchResult | null>(null);
  const [universalSearchLoading, setUniversalSearchLoading] = useState(false);
  const [universalSearchError, setUniversalSearchError] = useState('');
  const [universalCursorLoading, setUniversalCursorLoading] = useState(false);
  const universalQueryRef = useRef('');
  universalQueryRef.current = query.trim();
  const activeDirectoryQueryRef = useRef('');
  activeDirectoryQueryRef.current = query.trim();
  useEffect(() => {
    setRecentSearches(readRecentSearches(currentUser.id));
    let active = true;
    listRecentSearches(currentUser.id).then(remoteTerms => {
      if (!active || remoteTerms.length === 0) return;
      setRecentSearches(remoteTerms);
      try { localStorage.setItem('nexora_recent_searches_' + currentUser.id, JSON.stringify(remoteTerms)); } catch {}
    }).catch(() => {
      // Local history remains available when the account history is temporarily offline.
    });
    return () => { active = false; };
  }, [currentUser.id]);

  useEffect(() => {
    const term = query.trim();
    if (!isOpen || term.length < 2) {
      setServerResults(null); setServerSearchError(''); setServerSearchLoading(false); setServerCursorLoading(false); return;
    }
    let active = true;
    setServerResults(null);
    setServerCursorLoading(false);
    const timer = window.setTimeout(async () => {
      setServerSearchLoading(true); setServerSearchError('');
      trackClientObservation({ eventType: 'search_started', properties: { surface: 'universal_directory' } });
      try {
        const result = await searchPublicDirectory(term);
        if (active) {
          setServerResults(result);
          trackClientObservation({
            eventType: 'search_completed',
            properties: {
              surface: 'universal_directory',
              success: true,
              people_count: result.people.length,
              pages_count: result.pages.length,
              circles_count: result.circles.length,
            },
          });
        }
      } catch {
        if (active) {
          setServerSearchError('Live directory search is temporarily unavailable. Loaded results are still available.');
          trackClientObservation({ eventType: 'search_completed', properties: { surface: 'universal_directory', success: false } });
        }
      } finally { if (active) setServerSearchLoading(false); }
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [isOpen, query, currentUser.id]);

  useEffect(() => {
    const term = query.trim();
    if (!isOpen || term.length < 2) { setUniversalSearchResults(null); setUniversalSearchLoading(false); setUniversalSearchError(''); return; }
    let active = true;
    setUniversalSearchResults(null); setUniversalSearchError('');
    const timer = window.setTimeout(async () => {
      setUniversalSearchLoading(true);
      try { const result = await searchNexora(term); if (active) setUniversalSearchResults(result); }
      catch (error) { if (active) setUniversalSearchError(error instanceof Error ? error.message : 'NEXORA-wide search is temporarily unavailable.'); }
      finally { if (active) setUniversalSearchLoading(false); }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [isOpen, query, currentUser.id]);

  const handleLoadMoreUniversalResults = async () => {
    if (!universalSearchResults?.nextCursor || universalCursorLoading) return;
    const requestedQuery = query.trim(); setUniversalCursorLoading(true);
    try {
      const next = await searchNexora(requestedQuery, universalSearchResults.nextCursor);
      if (universalQueryRef.current !== requestedQuery) return;
      setUniversalSearchResults(current => current ? { results: [...new Map([...current.results, ...next.results].map(item => [item.id, item])).values()], nextCursor: next.nextCursor, query: next.query } : next);
    } catch { setUniversalSearchError('More NEXORA search results could not be loaded. Please retry.'); }
    finally { setUniversalCursorLoading(false); }
  };
  const handleLoadMoreDirectoryResults = async () => {
    if (!serverResults?.nextCursor || serverCursorLoading) return;
    const requestedQuery = query.trim();
    setServerCursorLoading(true);
    try {
      const next = await searchPublicDirectory(requestedQuery, serverResults.nextCursor);
      if (activeDirectoryQueryRef.current !== requestedQuery) return;
      setServerResults(current => current ? {
        people: [...new Map([...current.people, ...next.people].map(item => [item.id, item])).values()],
        pages: [...new Map([...current.pages, ...next.pages].map(item => [item.id, item])).values()],
        circles: [...new Map([...current.circles, ...next.circles].map(item => [item.id, item])).values()],
        nextCursor: next.nextCursor,
      } : next);
    } catch {
      setServerSearchError('More directory results could not be loaded. Please retry.');
    } finally {
      setServerCursorLoading(false);
    }
  };

  const inputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const focusTimerRef = useRef<number | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    focusTimerRef.current = window.setTimeout(() => {
      inputRef.current?.focus();
      focusTimerRef.current = null;
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key !== 'Tab') return;
      const focusable = modalRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        e.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || !modalRef.current?.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !modalRef.current?.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    };

    const handleEscape = (e: Event) => {
      e.preventDefault();
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('nexora-escape', handleEscape);
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('nexora-escape', handleEscape);
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus();
      previousFocusRef.current = null;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSaveSearch = (searchKeyword: string) => {
    if (!searchKeyword.trim()) return;
    const trimmed = searchKeyword.trim();
    const updated = [trimmed, ...recentSearches.filter(s => s.toLowerCase() !== trimmed.toLowerCase())].slice(0, 10);
    setRecentSearches(updated);
    try {
      localStorage.setItem('nexora_recent_searches_' + currentUser.id, JSON.stringify(updated));
    } catch {}
    void saveRecentSearch(currentUser.id, trimmed).catch(() => {
      // Keep the device-local fallback; cloud history can retry on a later search.
    });
  };

  const handleRemoveRecent = (term: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = recentSearches.filter(s => s !== term);
    setRecentSearches(updated);
    try {
      localStorage.setItem('nexora_recent_searches_' + currentUser.id, JSON.stringify(updated));
    } catch {}
    void deleteRecentSearch(currentUser.id, term).catch(() => undefined);
  };

  const handleClearAllRecent = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem('nexora_recent_searches_' + currentUser.id);
    } catch {}
    void clearRecentSearches(currentUser.id).catch(() => undefined);
  };

  const trimmedQ = searchText(query);

  // 1. People
  const matchedUsers = users.filter(u => !u.isBanned && !u.isSuspended).filter(u => 
    searchText(u.name).includes(trimmedQ) || 
    searchText(u.username).includes(trimmedQ) || 
    searchText(u.bio).includes(trimmedQ)
  ).slice(0, 5);

  // 2. Posts
  const matchedPosts = posts.filter(p =>
    searchText(p.content).includes(trimmedQ) ||
    searchText(p.name).includes(trimmedQ) ||
    searchText(p.username).includes(trimmedQ) ||
    p.tags?.some(t => searchText(t).includes(trimmedQ)) ||
    searchText(p.communityName).includes(trimmedQ)
  ).slice(0, 5);

  // 3. Trending
  const matchedPulse = posts.filter(p =>
    (p.location || p.tags?.some(t => ['pulse', 'breaking', 'news', 'world'].includes(t.toLowerCase()))) &&
    (searchText(p.content).includes(trimmedQ) || p.tags?.some(t => searchText(t).includes(trimmedQ)) || searchText(p.location).includes(trimmedQ))
  ).slice(0, 4);

  // 4. Communities
  let storedCommunities: any[] = [];
  try {
    const saved = localStorage.getItem('nexora_communities_list');
    if (saved) storedCommunities = JSON.parse(saved);
  } catch {}
  const matchedCommunities = storedCommunities.filter(c =>
    searchText(c?.name).includes(trimmedQ) || searchText(c?.description).includes(trimmedQ) || searchText(c?.category).includes(trimmedQ)
  ).slice(0, 4);

  // 5. Circles
  let storedCircles: any[] = [];
  try {
    const saved = localStorage.getItem('nexora_user_circles');
    if (saved) storedCircles = JSON.parse(saved);
  } catch {}
  const matchedCircles = storedCircles.filter(cir =>
    searchText(cir?.name).includes(trimmedQ) || searchText(cir?.description).includes(trimmedQ)
  ).slice(0, 3);

  // 6. Messages / Chats
  const matchedChats = chats.filter(ch =>
    searchText(ch.partnerName).includes(trimmedQ) ||
    searchText(ch.lastMessage).includes(trimmedQ) ||
    searchText(ch.groupCategory).includes(trimmedQ)
  ).slice(0, 4);

  // 7. Opportunities (from real published posts with opportunity tag/type)
  const matchedOpportunities = posts.filter(p =>
    p.opportunityType && (
      searchText(p.content).includes(trimmedQ) ||
      searchText(p.opportunityType).includes(trimmedQ) ||
      p.tags?.some(t => searchText(t).includes(trimmedQ))
    )
  ).map(p => ({
    id: p.id,
    title: p.content.slice(0, 45) + (p.content.length > 45 ? '...' : ''),
    type: p.opportunityType || 'Opportunity',
    reward: p.tags?.find(t => t.includes('NEX') || t.includes('$')) || 'Verified',
    description: p.content
  })).slice(0, 3);

  // 8. Saved Content
  const savedPostIds = currentUser.savedCollections ? Object.values(currentUser.savedCollections).flat() : [];
  const matchedSaved = posts.filter(p => 
    savedPostIds.includes(p.id) && (searchText(p.content).includes(trimmedQ) || p.tags?.some(t => searchText(t).includes(trimmedQ)))
  ).slice(0, 3);

  // 9. VOH AI conversations
  let aiConversations: any[] = [];
  try {
    const aiSaved = localStorage.getItem(`nexora_ai_chats_${currentUser.id}`);
    if (aiSaved) aiConversations = JSON.parse(aiSaved);
  } catch {}
  const matchedAiChats = aiConversations.filter(chat =>
    searchText(chat?.title).includes(trimmedQ) || chat.messages?.some((m: any) => searchText(m?.content).includes(trimmedQ))
  ).slice(0, 3);

  const indexedPersonIds = new Set((universalSearchResults?.results || []).filter(hit => hit.kind === 'person').map(hit => hit.targetId));
  const indexedPageIds = new Set((universalSearchResults?.results || []).filter(hit => hit.kind === 'page').map(hit => hit.targetId));
  const indexedCircleIds = new Set((universalSearchResults?.results || []).filter(hit => hit.kind === 'circle').map(hit => hit.targetId));
  const indexedPostIds = new Set((universalSearchResults?.results || []).filter(hit => hit.kind === 'post' || hit.kind === 'video').map(hit => hit.targetId));
  const directoryPeople = (serverResults?.people || []).filter(person => !indexedPersonIds.has(person.id));
  const directoryPages = (serverResults?.pages || []).filter(page => !indexedPageIds.has(page.id));
  const directoryCircles = (serverResults?.circles || []).filter(circle => !indexedCircleIds.has(circle.id));
  const fallbackPeople = matchedUsers.filter(person => !indexedPersonIds.has(person.id) && !directoryPeople.some(item => item.id === person.id));
  const fallbackPosts = matchedPosts.filter(post => !indexedPostIds.has(post.id));
  const recommendedPeople = users
    .filter(user => user.id !== currentUser.id && !user.isBanned && !user.isSuspended && !user.isSeedProfile)
    .sort((a, b) => {
      const score = (user: User) => Object.keys(currentUser.interestDNA || {}).reduce((sum, key) => sum + ((user.interestDNA || {})[key] > 0 ? 1 : 0), 0);
      return score(b) - score(a) || (b.followers || 0) - (a.followers || 0);
    })
    .slice(0, 8);
  const recentChats = chats
    .filter(chat => chat.requestStatus !== 'pending' && chat.requestStatus !== 'declined' && chat.requestStatus !== 'blocked')
    .slice(0, 8);
  const hasAnyResults =
    (universalSearchResults !== null && (universalSearchResults.results.length > 0 || Boolean(universalSearchResults.nextCursor))) ||
    directoryPeople.length > 0 || directoryPages.length > 0 || directoryCircles.length > 0 ||
    fallbackPeople.length > 0 || fallbackPosts.length > 0 || matchedChats.length > 0 ||
    matchedCommunities.length > 0 || matchedCircles.length > 0 || matchedSaved.length > 0 ||
    matchedAiChats.length > 0 || serverSearchLoading || universalSearchLoading ||
    serverCursorLoading || universalCursorLoading || Boolean(serverSearchError) || Boolean(universalSearchError);

  return (
    <div ref={modalRef} id="universal-search-modal" role="dialog" aria-modal="true" aria-label="NEXORA universal search" className="fixed inset-0 z-100 bg-[#060412]/98 backdrop-blur-2xl flex flex-col overflow-hidden text-white animate-fade-in select-none">
      
      {/* Top Header & Search Input Bar */}
      <div className="shrink-0 border-b border-white/10 bg-[#0c091d]/90 px-4 sm:px-8 py-4 sm:py-5 flex flex-col gap-3">
        <div className="max-w-4xl mx-auto w-full flex items-center gap-4">
          <div className="relative flex-1 flex items-center">
            <Search className="absolute left-4 w-6 h-6 text-violet-400 stroke-[2]" />
            <input
              ref={inputRef}
              type="text"
              aria-label="Search NEXORA"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveSearch(query);
              }}
              placeholder="Search people, posts, videos, chats, Pages and more..."
              className="w-full bg-[#0B1424] border border-white/10 focus:border-violet-400/50 rounded-full pl-13 pr-12 py-3 text-sm sm:text-base text-white placeholder-zinc-500 outline-none transition-colors font-sans"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-4 p-1.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                title="Clear input"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-400 hover:bg-white/5 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
            <span className="sr-only">Close</span>
          </button>
        </div>


      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-4xl mx-auto space-y-8 pb-20">

          {!query.trim() ? (
            <div className="space-y-8 animate-fade-in" aria-live="polite">
              {recentChats.length > 0 && (
                <section aria-labelledby="recent-chats-heading" className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h3 id="recent-chats-heading" className="text-sm font-semibold text-white">Recent chats</h3>
                    <button type="button" onClick={() => { onClose(); onSelectTab('inbox'); }} className="text-xs text-zinc-500 hover:text-zinc-300">See all</button>
                  </div>
                  <div className="divide-y divide-white/5">
                    {recentChats.map(chat => (
                      <button key={chat.id} type="button" onClick={() => {
                        onClose();
                        onSelectTab('inbox');
                        window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: chat.id } })), 500);
                      }} className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-white/[0.025]">
                        <img src={chat.partnerAvatar || ''} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="h-11 w-11 shrink-0 rounded-full bg-white/5 object-cover" />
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
                <h3 id="suggested-people-heading" className="px-1 text-sm font-semibold text-white">People you may know</h3>
                {recommendedPeople.length > 0 ? (
                  <div className="divide-y divide-white/5">
                    {recommendedPeople.map(user => (
                      <button key={user.id} type="button" onClick={() => { onViewProfile(user); onClose(); }} className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-white/[0.025]">
                        <img src={user.avatar || ''} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="h-11 w-11 shrink-0 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">{user.name}</span>
                          <span className="mt-0.5 block truncate text-xs text-zinc-500">@{user.username}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="px-1 py-3 text-sm text-zinc-500">People will appear here as more members join Nexora.</p>
                )}
              </section>
            </div>
          ) : (
            <div className="space-y-7 animate-fade-in">
              {(universalSearchLoading || serverSearchLoading) && <p role="status" className="text-xs text-violet-200/70">Searching NEXORA…</p>}
              {universalSearchError && <p role="status" className="text-xs text-amber-200/80">{universalSearchError}</p>}
              {serverSearchError && <p role="status" className="text-xs text-amber-200/80">{serverSearchError}</p>}

              {!hasAnyResults && query.trim().length < 2 && (
                <p className="py-8 text-center text-sm text-zinc-500">Keep typing to search NEXORA.</p>
              )}
              {!hasAnyResults && query.trim().length >= 2 && (
                <div className="py-12 text-center">
                  <Search className="mx-auto h-7 w-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-white">No results for “{query}”</p>
                  <p className="mt-1 text-xs text-zinc-500">Try a different name, username or keyword.</p>
                </div>
              )}

              {(universalSearchResults?.results.length || universalSearchResults?.nextCursor) ? (
                <section aria-label="NEXORA-wide results" className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">Across NEXORA</h3>
                  <div className="divide-y divide-white/5">
                    {(universalSearchResults?.results || []).map(hit => (
                      <button key={hit.id} type="button" onClick={() => {
                        if (hit.kind === 'person') onViewProfile({
                          id: hit.targetId, username: hit.subtitle, name: hit.title, avatar: hit.image, bio: hit.excerpt,
                          location: '', website: '', followers: 0, following: 0, isVerified: hit.verified, coverImage: '', joinedDate: '',
                          reputationPoints: 0, reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
                          interestDNA: {}, skills: [],
                        });
                        else if (hit.kind === 'hashtag') onSelectTab('explore');
                        else if (hit.kind === 'live') onSelectTab('live');
                        else if (hit.kind === 'event' || hit.kind === 'page' || hit.kind === 'circle' || hit.kind === 'poll' || hit.kind === 'announcement' || hit.kind === 'service' || hit.kind === 'update') onSelectTab('communities');
                        else onSelectTab('feed');
                        handleSaveSearch(query);
                        onClose();
                      }} className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-white/[0.025]">
                        {hit.image ? <img src={hit.image} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover bg-white/5" referrerPolicy="no-referrer" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-xs font-semibold text-violet-200">{hit.kind === 'hashtag' ? '#' : hit.kind.slice(0, 1).toUpperCase()}</span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">{hit.title}</span>
                          <span className="mt-0.5 block truncate text-xs text-zinc-500">{hit.subtitle || hit.kind}</span>
                          {hit.excerpt && <span className="mt-1 block truncate text-xs text-zinc-500">{hit.excerpt}</span>}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                  {universalSearchResults?.nextCursor && <button type="button" onClick={() => void handleLoadMoreUniversalResults()} disabled={universalCursorLoading} className="mt-2 min-h-10 w-full text-xs font-semibold text-violet-300 hover:text-white disabled:opacity-50">{universalCursorLoading ? 'Loading…' : 'See more results'}</button>}
                </section>
              ) : null}

              {directoryPeople.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">People</h3>
                  <div className="divide-y divide-white/5">
                    {directoryPeople.map(person => (
                      <button key={person.id} type="button" onClick={() => {
                        onViewProfile({
                          id: person.id, username: person.username, name: person.name, avatar: person.avatar, bio: person.bio,
                          location: '', website: '', followers: 0, following: 0, isVerified: person.isVerified, coverImage: '', joinedDate: '',
                          reputationPoints: 0, reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
                          interestDNA: {}, skills: [],
                        });
                        handleSaveSearch(query);
                        onClose();
                      }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <img src={person.avatar || ''} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="h-10 w-10 shrink-0 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">{person.name}</span>
                          <span className="mt-0.5 block truncate text-xs text-zinc-500">@{person.username}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {(directoryPages.length > 0 || directoryCircles.length > 0) && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">Pages and Circles</h3>
                  <div className="divide-y divide-white/5">
                    {directoryPages.map(page => (
                      <button key={page.id} type="button" onClick={() => { handleSaveSearch(query); onClose(); onSelectTab('communities'); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <img src={page.avatar || ''} alt="" className="h-10 w-10 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{page.name}</span><span className="block truncate text-xs text-zinc-500">@{page.username} · {page.category}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                    {directoryCircles.map(circle => (
                      <button key={circle.id} type="button" onClick={() => { handleSaveSearch(query); onClose(); onSelectTab('matrix'); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <img src={circle.bannerImage || ''} alt="" className="h-10 w-10 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{circle.name}</span><span className="block truncate text-xs text-zinc-500">{circle.description}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {fallbackPeople.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">People</h3>
                  <div className="divide-y divide-white/5">
                    {fallbackPeople.map(user => (
                      <button key={user.id} type="button" onClick={() => { onViewProfile(user); handleSaveSearch(query); onClose(); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <img src={user.avatar || ''} alt="" className="h-10 w-10 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{user.name}</span><span className="block truncate text-xs text-zinc-500">@{user.username}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {fallbackPosts.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">Posts</h3>
                  <div className="divide-y divide-white/5">
                    {fallbackPosts.map(post => (
                      <button key={post.id} type="button" onClick={() => { handleSaveSearch(query); onClose(); onSelectTab('feed'); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <img src={post.avatar || ''} alt="" className="h-10 w-10 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{post.name}</span><span className="block truncate text-xs text-zinc-500">{post.content}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {matchedChats.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">Chats</h3>
                  <div className="divide-y divide-white/5">
                    {matchedChats.map(chat => (
                      <button key={chat.id} type="button" onClick={() => {
                        handleSaveSearch(query);
                        onClose();
                        onSelectTab('inbox');
                        window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: chat.id } })), 500);
                      }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <img src={chat.partnerAvatar || ''} alt="" className="h-10 w-10 rounded-full bg-white/5 object-cover" />
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{chat.partnerName}</span><span className="block truncate text-xs text-zinc-500">{chat.lastMessage}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {matchedCommunities.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">Communities</h3>
                  <div className="divide-y divide-white/5">
                    {matchedCommunities.map(item => (
                      <button key={item.id} type="button" onClick={() => { handleSaveSearch(query); onClose(); onSelectTab('communities'); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <span className="h-10 w-10 rounded-full bg-white/5 flex items-center justify-center text-violet-200"><Users className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{item.name}</span><span className="block truncate text-xs text-zinc-500">{item.description}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {matchedCircles.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">Circles</h3>
                  <div className="divide-y divide-white/5">
                    {matchedCircles.map(item => (
                      <button key={item.id} type="button" onClick={() => { handleSaveSearch(query); onClose(); onSelectTab('matrix'); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <span className="h-10 w-10 rounded-full bg-white/5 flex items-center justify-center text-violet-200"><Users className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{item.name}</span><span className="block truncate text-xs text-zinc-500">{item.description}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {matchedSaved.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">Saved posts</h3>
                  <div className="divide-y divide-white/5">
                    {matchedSaved.map(post => (
                      <button key={post.id} type="button" onClick={() => { handleSaveSearch(query); onClose(); onSelectTab('saved'); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <span className="h-10 w-10 rounded-full bg-white/5 flex items-center justify-center text-violet-200"><Bookmark className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{post.name}</span><span className="block truncate text-xs text-zinc-500">{post.content}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {matchedAiChats.length > 0 && (
                <section className="space-y-2">
                  <h3 className="px-1 text-sm font-semibold text-white">VOH AI chats</h3>
                  <div className="divide-y divide-white/5">
                    {matchedAiChats.map(chat => (
                      <button key={chat.id} type="button" onClick={() => { handleSaveSearch(query); onClose(); onSelectTab('ai'); }} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.025]">
                        <span className="h-10 w-10 rounded-full bg-white/5 flex items-center justify-center text-violet-200"><Sparkles className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{chat.title || 'Untitled conversation'}</span></span>
                        <ChevronRight className="h-4 w-4 text-zinc-600" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {serverResults?.nextCursor && <button type="button" onClick={() => void handleLoadMoreDirectoryResults()} disabled={serverCursorLoading} className="min-h-10 w-full text-xs font-semibold text-violet-300 hover:text-white disabled:opacity-50">{serverCursorLoading ? 'Loading…' : 'See more directory results'}</button>}
            </div>
          )}

        </div>
      </div>

    </div>
  );
}
