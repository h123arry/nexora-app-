import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, Users, Wand2, Check, X, Send, FileText, Calendar, Shield, Megaphone, BarChart2 } from 'lucide-react';
import { Circle, User } from '../types';
import { recordRecommendationEvent } from '../utils/recommendations';
import { CommunityService, type CircleMessageCursor } from '../services/firebase/communityService';
import { mergeCircleMessagePages } from '../utils/circleMessagePagination';
import CircleEventsPanel from './CircleEventsPanel';
import CircleFeedPanel from './CircleFeedPanel';
import CircleInsightsPanel from './CircleInsightsPanel';
import CircleMembersPanel from './CircleMembersPanel';
import CircleAnnouncementsPanel from './CircleAnnouncementsPanel';
import CircleGovernancePanel from './CircleGovernancePanel';
import CircleReportsPanel from './CircleReportsPanel';
import SaveToCollectionButton from './SaveToCollectionButton';
import { getCreatorCommunityAsset, getCreatorCommunityAssets } from '../content/creatorCommunityAssets';


function safeCircleAvatar(value: string): string {
  return /^https:\/\//i.test(value) || value === '/nexora-mark.png' ? value : '/nexora-mark.png';
}

interface CirclesViewProps {
  currentUser: User;
}

export default function CirclesView({ currentUser }: CirclesViewProps) {
  const [circles, setCircles] = useState<Circle[]>([]);
  const [isLoadingCircles, setIsLoadingCircles] = useState(true);
  const [circlesError, setCirclesError] = useState<string | null>(null);
  const [circlesReloadKey, setCirclesReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingCircles(true);
    setCirclesError(null);
    CommunityService.listPublicCommunities(currentUser.id)
      .then(items => {
        if (!cancelled) {
          setCircles(items);
          setCirclesError(null);
        }
      })
      .catch(error => {
        console.error('Circle discovery load failed:', error);
        if (!cancelled) setCirclesError('Circles could not be loaded. Check your connection and try again.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCircles(false);
      });
    return () => { cancelled = true; };
  }, [currentUser.id, circlesReloadKey]);
  
  // Circle Builder States
  const [promptInput, setPromptInput] = useState('');
  const [isBuilding, setIsBuilding] = useState(false);
  const [selectedCoverId, setSelectedCoverId] = useState('circle-aurora');

  // Filter categories
  const [activeFilter, setActiveFilter] = useState<'all' | 'joined' | 'explore'>('all');

  // Community Portal Modal state
  const [selectedCircle, setSelectedCircle] = useState<Circle | null>(null);
  const [activePortalTab, setActivePortalTab] = useState<string>('chat');
  const [circlePeople, setCirclePeople] = useState<Array<{ userId: string; name: string; username: string; avatar: string; role: string }>>([]);
  const selectedCircleCanManage = Boolean(selectedCircle && (selectedCircle.ownerId === currentUser.id || selectedCircle.creatorId === currentUser.id || selectedCircle.admins?.includes(currentUser.id) || selectedCircle.moderators?.includes(currentUser.id)));
  useEffect(() => { setActivePortalTab('chat'); setCirclePeople([]); }, [selectedCircle?.id]);
  useEffect(() => {
    let active = true;
    if (!selectedCircle?.isJoinedByMe) { setCirclePeople([]); return; }
    CommunityService.listActiveMembers(selectedCircle.id)
      .then(members => { if (active) setCirclePeople(members); })
      .catch(() => { if (active) setCirclePeople([]); });
    return () => { active = false; };
  }, [selectedCircle?.id, selectedCircle?.isJoinedByMe]);

  // Interactive state helpers for sub-tabs in Community Portal
  const [circlePolls, setCirclePolls] = useState<Array<{ id: string; question: string; options: Array<{ id: string; text: string; votes: number }>; createdBy: string; status: string; myVote: string | null; createdAt: string }>>([]);
  const [pollError, setPollError] = useState<string | null>(null);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionInputs, setPollOptionInputs] = useState(['', '']);
  const [isCreatingPoll, setIsCreatingPoll] = useState(false);
  const [votingPollId, setVotingPollId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<Array<{ id: string; senderId: string; content: string; time: string; createdAtMs: number }>>([]);
  const [chatMessageCursor, setChatMessageCursor] = useState<CircleMessageCursor | null>(null);
  const [hasOlderChatMessages, setHasOlderChatMessages] = useState(false);
  const [isLoadingOlderChatMessages, setIsLoadingOlderChatMessages] = useState(false);
  const chatHistoryInitialized = useRef(false);
  const chatHistoryRequestGeneration = useRef(0);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isSendingMessage, setIsSendingMessage] = useState(false);

  useEffect(() => {
    const requestGeneration = ++chatHistoryRequestGeneration.current;
    setIsLoadingOlderChatMessages(false);
    if (!selectedCircle || !selectedCircle.isJoinedByMe) {
      setChatMessages([]);
      setChatMessageCursor(null);
      setHasOlderChatMessages(false);
      chatHistoryInitialized.current = false;
      setChatError('Join this Circle to view its messages.');
      return;
    }
    setChatMessages([]);
    setChatMessageCursor(null);
    setHasOlderChatMessages(false);
    chatHistoryInitialized.current = false;
    setChatError(null);
    const unsubscribe = CommunityService.watchMessages(
      selectedCircle.id,
      currentUser.id,
      (messages, oldestCursor, hasMore) => {
        if (chatHistoryRequestGeneration.current !== requestGeneration) return;
        setChatMessages(previous => mergeCircleMessagePages(messages, previous));
        if (!chatHistoryInitialized.current && messages.length > 0) {
          setChatMessageCursor(oldestCursor ?? null);
          setHasOlderChatMessages(Boolean(hasMore));
          chatHistoryInitialized.current = true;
        }
      },
      error => {
        if (chatHistoryRequestGeneration.current === requestGeneration) {
          setChatError(error.message || 'Circle messages could not be loaded.');
        }
      },
    );
    return () => {
      if (chatHistoryRequestGeneration.current === requestGeneration) {
        chatHistoryRequestGeneration.current += 1;
      }
      unsubscribe();
    };
  }, [selectedCircle?.id, selectedCircle?.isJoinedByMe, currentUser.id]);
  useEffect(() => {
    if (!selectedCircle || !selectedCircle.isJoinedByMe) {
      setCirclePolls([]);
      setPollError('Join this Circle to view and vote in polls.');
      return;
    }
    setPollError(null);
    return CommunityService.watchPolls(
      selectedCircle.id,
      currentUser.id,
      setCirclePolls,
      error => setPollError(error.message || 'Circle polls could not be loaded.'),
    );
  }, [selectedCircle?.id, selectedCircle?.isJoinedByMe, currentUser.id]);
  const [chatInput, setChatInput] = useState('');


  const handleJoinCircle = async (circleId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const target = circles.find(circle => circle.id === circleId);
    if (!target) return;
    try {
      if (target.isJoinedByMe) {
        await CommunityService.leaveCommunity(currentUser.id, circleId);
      } else {
        await CommunityService.joinCommunity(currentUser.id, circleId);
        recordRecommendationEvent('join_community', { communityName: target.name, tags: target.tags });
      }
      setCircles(prev => prev.map(circle => circle.id === circleId
        ? { ...circle, isJoinedByMe: !target.isJoinedByMe }
        : circle));
    } catch (error) {
      console.error('Circle membership update failed:', error);
      window.dispatchEvent(new CustomEvent('toast', {
        detail: error instanceof Error ? error.message : 'Your Circle membership could not be updated. Please retry.',
      }));
    }
  };

  // Circle creation is persisted to Firestore. The name and description are user-provided;
  // no AI generation is claimed until a real generation service is connected.
  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    const idea = promptInput.trim();
    if (!idea || isBuilding) return;
    setIsBuilding(true);
    setCirclesError(null);
    const circleName = idea.replace(/^(create|make) (a |an )?/i, '').trim().slice(0, 60);
    const banner = getCreatorCommunityAsset(selectedCoverId)?.path || '/creator-assets/circle-covers/circle-aurora.svg';
    try {
      const created = await CommunityService.createPublicCommunity({
        ownerId: currentUser.id,
        name: circleName,
        description: 'A public Circle for people interested in ' + circleName + '.',
        bannerImage: banner,
        rules: ['Be respectful and constructive', 'Do not spam or harass members', 'Respect the Circle rules and moderators'],
        tags: [idea.split(' ').slice(-1)[0].replace(/[^a-zA-Z0-9]/g, '').slice(0, 40) || 'Community', 'NEXORA'],
      });
      setCircles(prev => [created, ...prev]);
      setPromptInput('');
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Your Circle has been created.' }));
    } catch (error) {
      console.error('Circle creation failed:', error);
      window.dispatchEvent(new CustomEvent('toast', { detail: error instanceof Error ? error.message : 'Your Circle could not be created. Please retry.' }));
    } finally {
      setIsBuilding(false);
    }
  };
  const handleGroupChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCircle || !selectedCircle.isJoinedByMe || !chatInput.trim() || isSendingMessage) return;
    setIsSendingMessage(true);
    try {
      await CommunityService.sendMessage(selectedCircle.id, currentUser.id, chatInput);
      setChatInput('');
      setChatError(null);
    } catch (error) {
      console.error('Circle message send failed:', error);
      setChatError(error instanceof Error ? error.message : 'Your message could not be sent. Please retry.');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleLoadOlderChatMessages = async () => {
    if (!selectedCircle || !chatMessageCursor || !hasOlderChatMessages || isLoadingOlderChatMessages) return;
    const circleId = selectedCircle.id;
    const requestGeneration = chatHistoryRequestGeneration.current;
    setIsLoadingOlderChatMessages(true);
    setChatError(null);
    try {
      const page = await CommunityService.listOlderMessagesPage(
        circleId,
        currentUser.id,
        chatMessageCursor,
        50,
      );
      if (chatHistoryRequestGeneration.current !== requestGeneration) return;
      setChatMessages(previous => mergeCircleMessagePages(previous, page.messages));
      setChatMessageCursor(page.nextCursor ?? chatMessageCursor);
      setHasOlderChatMessages(page.hasMore);
    } catch (error) {
      if (chatHistoryRequestGeneration.current === requestGeneration) {
        setChatError(error instanceof Error ? error.message : 'Older Circle messages could not be loaded. Please retry.');
      }
    } finally {
      if (chatHistoryRequestGeneration.current === requestGeneration) {
        setIsLoadingOlderChatMessages(false);
      }
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCircle || !selectedCircle.isJoinedByMe || isCreatingPoll) return;
    const options = pollOptionInputs.map(option => option.trim()).filter(Boolean);
    setIsCreatingPoll(true);
    setPollError(null);
    try {
      await CommunityService.createPoll(selectedCircle.id, pollQuestion, options);
      setPollQuestion('');
      setPollOptionInputs(['', '']);
    } catch (error) {
      setPollError(error instanceof Error ? error.message : 'The poll could not be created. Please retry.');
    } finally {
      setIsCreatingPoll(false);
    }
  };

  const handleVote = async (pollId: string, optionId: string) => {
    if (!selectedCircle || !selectedCircle.isJoinedByMe || votingPollId) return;
    setVotingPollId(pollId);
    setPollError(null);
    try {
      await CommunityService.votePoll(selectedCircle.id, pollId, optionId);
    } catch (error) {
      setPollError(error instanceof Error ? error.message : 'Your vote could not be saved. Please retry.');
    } finally {
      setVotingPollId(null);
    }
  };

  const filteredCircles = circles.filter(c => {
    if (activeFilter === 'joined') return c.isJoinedByMe;
    if (activeFilter === 'explore') return !c.isJoinedByMe;
    return true;
  });

  return (
    <div id="circles-thematic-layout" className="space-y-6">
      
      {/* Tab Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Users className="w-5 h-5 text-emerald-400" />
            <h2 className="text-xl font-black font-sans tracking-tight text-white">
              Circles
            </h2>
          </div>
          <p className="text-xs text-violet-300/60 font-sans">
            A place for shared interests, smaller communities and ongoing conversations.
          </p>
        </div>
      </div>

      {/* Create a Circle Module */}
      <div className="bg-[#05030c] border border-white/10 rounded-3xl p-5 relative overflow-hidden">
        {/* Background micro gradient glow */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-violet-600/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-violet-400 animate-pulse" />
          <h3 className="text-xs font-black tracking-widest uppercase font-mono text-violet-400">
            Create a Circle
          </h3>
        </div>

        <p className="text-xs text-violet-200/80 mb-4 leading-normal font-sans text-left">
          Start a Circle around a topic, project, or group of people.
        </p>

        <form onSubmit={handleCreateCommunity} className="space-y-3 relative z-10">
          <div className="flex gap-2">
            <input
              type="text"
              required
              disabled={isBuilding}
              placeholder='Give your Circle a name or describe its purpose'
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              className="flex-1 px-4 py-2 bg-white/5 border border-white/10 focus:outline-hidden text-xs rounded-xl focus:border-white/10 text-white font-sans text-left"
            />
            <button
              type="submit"
              disabled={isBuilding || !promptInput.trim()}
              className="px-5 py-2 font-mono font-black text-xs bg-[#8b5cf6] text-white rounded-xl hover:brightness-110 active:scale-97 disabled:opacity-50 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{isBuilding ? 'BUILDING...' : 'Create Circle'}</span>
            </button>
          </div>
          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-violet-200/70">Choose your Circle cover</p>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {getCreatorCommunityAssets('circle-cover').map(asset => (
                <button key={asset.id} type="button" disabled={isBuilding} onClick={() => setSelectedCoverId(asset.id)} aria-label={`Use ${asset.title} Circle cover`} aria-pressed={selectedCoverId === asset.id} className={`overflow-hidden rounded-lg border-2 transition-colors ${selectedCoverId === asset.id ? 'border-violet-300 ring-2 ring-violet-500/30' : 'border-white/10 hover:border-white/30'}`}>
                  <img src={asset.path} alt="" className="aspect-video w-full object-cover"/>
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>

      {/* Tabs list to filter */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 border-b border-white/5 w-full md:w-auto">
          <button
            onClick={() => setActiveFilter('all')}
            className={`px-4 py-2 text-xs font-mono font-bold border-b-2 transition-all cursor-pointer ${
              activeFilter === 'all' 
                ? 'border-violet-400 text-white' 
                : 'border-transparent text-violet-300/60 hover:text-white'
            }`}
          >
            All Circles
          </button>
          <button
            onClick={() => setActiveFilter('joined')}
            className={`px-4 py-2 text-xs font-mono font-bold border-b-2 transition-all cursor-pointer ${
              activeFilter === 'joined' 
                ? 'border-violet-400 text-white' 
                : 'border-transparent text-violet-300/60 hover:text-white'
            }`}
          >
            My Circles
          </button>
          <button
            onClick={() => setActiveFilter('explore')}
            className={`px-4 py-2 text-xs font-mono font-bold border-b-2 transition-all cursor-pointer ${
              activeFilter === 'explore' 
                ? 'border-violet-400 text-white' 
                : 'border-transparent text-violet-300/60 hover:text-white'
            }`}
          >
            Explore
          </button>
        </div>

        <span className="hidden md:block text-[10px] font-mono text-violet-400/40 uppercase">
          {filteredCircles.length} CIRCLES
        </span>
      </div>

      {/* Circles/Communities Grid */}
      {circlesError ? (
        <div role="alert" className="rounded-2xl border border-rose-400/15 bg-rose-400/[0.035] px-5 py-8 text-center">
          <p className="text-sm font-semibold text-white">Circles couldn't load</p>
          <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-white/55">{circlesError}</p>
          <button type="button" onClick={() => setCirclesReloadKey(value => value + 1)} disabled={isLoadingCircles} className="mt-4 rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-violet-200 transition-colors hover:bg-white/[0.04] disabled:opacity-50">
            {isLoadingCircles ? 'Trying again…' : 'Try again'}
          </button>
        </div>
      ) : isLoadingCircles ? (
        <div role="status" aria-label="Loading Circles" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map(item => (
            <div key={item} className="overflow-hidden rounded-2xl border border-white/[0.06]">
              <div className="h-28 animate-pulse bg-white/[0.045]" />
              <div className="space-y-3 p-4">
                <div className="h-3 w-2/5 animate-pulse rounded bg-white/[0.06]" />
                <div className="h-4 w-3/4 animate-pulse rounded bg-white/[0.06]" />
                <div className="h-3 w-full animate-pulse rounded bg-white/[0.04]" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredCircles.length === 0 ? (
        <div className="p-8 rounded-3xl bg-[#0b0918] border border-white/10 text-center py-12 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-violet-600/20 border border-white/10 flex items-center justify-center mx-auto text-violet-400">
            <Users className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-sans font-extrabold text-white">No Circles yet</h4>
          <p className="text-xs text-violet-300/70 max-w-md mx-auto leading-relaxed">
            Use the Create a Circle above to instantly launch your custom community space on Nexora.
          </p>
        </div>
      ) : (
        <div id="circles-grid-wrapper" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCircles.map((circle) => {
            return (
            <div 
              key={circle.id} 
              onClick={() => {
                if (circle.isJoinedByMe) {
                  setSelectedCircle(circle);
                  setActivePortalTab('chat');
                } else {
                  alert(`Join "${circle.name}" first to access this community's posts and tools.`);
                }
              }}
              className="bg-[#0b0918] border border-white/10 rounded-3xl overflow-hidden hover:border-white/10 transition-all group flex flex-col justify-between cursor-pointer"
            >
              <div>
                {/* Banner illustration */}
                <div className="relative h-28 w-full bg-slate-900 border-b border-white/5 overflow-hidden">
                  <img 
                    src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(circle.bannerImage))} 
                    alt={circle.name} 
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-700 brightness-85" 
                  />
                  
                  {circle.isJoinedByMe && (
                    <div className="absolute top-3 right-3 flex items-center gap-1 px-2.5 py-1 text-[9px] font-mono font-black border border-white/10 bg-[#090515]/90 text-violet-400 rounded-md uppercase">
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Member</span>
                    </div>
                  )}
                </div>

                {/* Body Content */}
                <div className="p-4 space-y-2 text-left">
                  <div className="flex flex-wrap gap-1.5">
                    {circle.tags.map((tg, tgIdx) => (
                      <span 
                        key={tgIdx} 
                        className="bg-white/5 border border-white/5 px-2 py-0.5 rounded-md text-[9px] font-mono text-violet-300"
                      >
                        #{tg}
                      </span>
                    ))}
                  </div>

                  <h3 className="text-sm font-black font-sans tracking-tight text-white leading-tight">
                    {circle.name}
                  </h3>
                  
                  <p className="text-xs text-white/70 font-sans leading-normal line-clamp-2">
                    {circle.description}
                  </p>
                </div>
              </div>

              <div className="p-4 pt-0 border-t border-white/5 mt-auto bg-white/[0.01] flex items-center justify-between">
                {/* Creator/Members count */}
                <div className="flex items-center gap-2 text-violet-400">
                  <Users className="w-3.5 h-3.5" />
                  <span className="text-[10px] font-mono">Circle members</span>
                </div>

                {/* Toggle Button */}
                <button
                  onClick={(e) => handleJoinCircle(circle.id, e)}
                  className={`px-4 py-1.5 rounded-xl font-mono text-[10px] uppercase font-bold transition-all cursor-pointer ${
                    circle.isJoinedByMe
                      ? 'bg-transparent text-emerald-400 border border-emerald-500/25'
                      : 'bg-[#8b5cf6] text-white hover:brightness-110 shadow-md'
                  }`}
                >
                  {circle.isJoinedByMe ? 'MEMBER ✓' : 'JOIN'}
                </button>
              </div>

            </div>
          );
        })}
        </div>
      )}

      {/* FULL COMMUNITY PORTAL MODAL INTEGRATION WITH 12 TABS */}
      <AnimatePresence>
        {selectedCircle && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-fade-in text-left">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative w-full max-w-4xl bg-[#09071b] border border-white/10 rounded-3xl overflow-hidden flex flex-col h-[90vh] shadow-[0_0_60px_rgba(139,92,246,0.3)]"
            >
              {/* Header block with cover banner */}
              <div className="relative h-24 sm:h-32 bg-slate-900 overflow-hidden shrink-0 flex items-end p-4 border-b border-white/10">
                <img 
                  src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(selectedCircle.bannerImage))} 
                  alt={selectedCircle.name} 
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover brightness-50" 
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09071b] to-transparent" />
                <div className="relative z-10 flex items-center justify-between w-full">
                  <div>
                    <h2 className="text-base sm:text-2xl font-black font-sans text-white tracking-tight">
                      {selectedCircle.name}
                    </h2>
                    <p className="text-[10px] sm:text-xs text-violet-300/80 font-sans mt-0.5 max-w-md line-clamp-1">
                      {selectedCircle.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2"><SaveToCollectionButton userId={currentUser.id} itemType="circle" itemId={selectedCircle.id} disabled={selectedCircle.type !== 'public'} />
                  <button 
                    onClick={() => setSelectedCircle(null)}
                    className="p-1.5 sm:p-2 bg-black/40 hover:bg-black/60 text-white rounded-xl border border-white/5 transition-colors cursor-pointer shrink-0"
                    title="Close Circle"
                  >
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button></div>
                </div>
              </div>

              {/* 12 Category Core Tabs Selector - Horizontally Scrollable list */}
              <div className="bg-black/40 border-b border-white/10 overflow-x-auto scrollbar-none flex-shrink-0">
                <div className="flex gap-1.5 px-3 py-2.5 min-w-max">
                  {[
                    { id: 'chat', label: 'Chat', icon: Send },
                    { id: 'members', label: 'People', icon: Users },
                    { id: 'feed', label: 'Feed', icon: FileText },
                    { id: 'events', label: 'Events', icon: Calendar },
                    { id: 'files', label: 'Shared media', icon: FileText },
                    { id: 'polls', label: 'Polls', icon: BarChart2 },
                    { id: 'announcements', label: 'Announcements', icon: Megaphone },
                    { id: 'mods', label: 'Admins', icon: Shield },
                    { id: 'rules', label: 'Rules', icon: FileText },
                    ...(selectedCircleCanManage ? [{ id: 'insights', label: 'Circle insights', icon: BarChart2 }] : [])
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activePortalTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setActivePortalTab(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold font-mono uppercase tracking-wider transition-all duration-200 cursor-pointer flex items-center gap-1.5 shrink-0 ${
                          isActive 
                            ? 'bg-[#8b5cf6] text-white shadow-lg' 
                            : 'text-violet-300/60 hover:text-white hover:bg-white/5 border border-transparent'
                        }`}
                      >
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Main Tab Content dynamic viewport */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 font-sans text-xs sm:text-sm text-white/90">
                
                {activePortalTab === 'feed' && <CircleFeedPanel communityId={selectedCircle.id} currentUserId={currentUser.id} />}

                {activePortalTab === 'members' && <CircleMembersPanel
                  communityId={selectedCircle.id}
                  currentUserId={currentUser.id}
                  canManage={selectedCircle.ownerId === currentUser.id || Boolean(selectedCircle.admins?.includes(currentUser.id) || selectedCircle.moderators?.includes(currentUser.id))}
                />}

                {activePortalTab === 'events' && <CircleEventsPanel communityId={selectedCircle.id} currentUserId={currentUser.id} />}

                {activePortalTab === 'insights' && selectedCircleCanManage && <CircleInsightsPanel communityId={selectedCircle.id} />}

                {activePortalTab === 'files' && (
                  <div className="mx-auto max-w-2xl space-y-3 text-left">
                    <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-violet-400">Shared documents and media</h3>
                    {selectedCircle.mediaLibrary?.length ? selectedCircle.mediaLibrary.map(file => {
                      const safeUrl = /^https:\/\//i.test(file.url);
                      return <div key={file.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                        <div className="flex min-w-0 items-center gap-3"><FileText className="h-5 w-5 shrink-0 text-violet-300"/><div className="min-w-0"><p className="truncate text-xs font-bold text-white">{file.name}</p><p className="mt-1 text-[10px] text-white/40">{file.type.toUpperCase()} · {file.size || 'Size unavailable'} · {file.timestamp || 'Date unavailable'}</p></div></div>
                        {safeUrl ? <a href={file.url} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg border border-violet-400/20 px-3 py-2 text-[10px] font-bold text-violet-200">Open file</a> : <span className="shrink-0 text-[10px] text-white/30">Unavailable link</span>}
                      </div>;
                    }) : <div className="rounded-2xl border border-dashed border-white/10 p-8 text-center"><FileText className="mx-auto h-6 w-6 text-violet-300/60"/><h3 className="mt-3 text-sm font-bold text-white">No shared files yet</h3><p className="mt-1 text-xs leading-5 text-white/40">This Circle has no uploaded documents or media recorded in its shared library.</p></div>}
                  </div>
                )}

                {activePortalTab === 'polls' && (
                  <div className="space-y-4 text-left max-w-2xl">
                    <div>
                      <h3 className="text-xs font-mono uppercase tracking-wider text-violet-400 font-bold">Circle polls</h3>
                      <p className="mt-1 text-[11px] text-violet-200/50">Votes are saved securely. Each member gets one vote per poll.</p>
                    </div>
                    {pollError && <p role="status" className="rounded-xl border border-rose-400/20 bg-rose-950/20 p-3 text-xs text-rose-200">{pollError}</p>}
                    <form onSubmit={handleCreatePoll} className="rounded-2xl border border-white/10 bg-[#03010b]/50 p-4 space-y-3">
                      <label className="block text-xs font-bold text-white" htmlFor="circle-poll-question">Create a poll</label>
                      <input id="circle-poll-question" value={pollQuestion} onChange={e => setPollQuestion(e.target.value)} maxLength={240} required placeholder="Ask your Circle a question" className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white outline-none focus:border-violet-500" />
                      {pollOptionInputs.map((option, index) => (
                        <input key={index} value={option} onChange={e => setPollOptionInputs(prev => prev.map((item, i) => i === index ? e.target.value : item))} maxLength={80} required={index < 2} placeholder={`Option ${index + 1}`} className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs text-white outline-none focus:border-violet-500" />
                      ))}
                      <div className="flex flex-wrap gap-2">
                        {pollOptionInputs.length < 5 && <button type="button" onClick={() => setPollOptionInputs(prev => [...prev, ''])} className="rounded-lg border border-white/10 px-3 py-2 text-[11px] text-violet-200">Add option</button>}
                        {pollOptionInputs.length > 2 && <button type="button" onClick={() => setPollOptionInputs(prev => prev.slice(0, -1))} className="rounded-lg border border-white/10 px-3 py-2 text-[11px] text-violet-200">Remove last option</button>}
                        <button type="submit" disabled={isCreatingPoll || !pollQuestion.trim() || pollOptionInputs.slice(0, 2).some(option => !option.trim())} className="ml-auto rounded-lg bg-violet-600 px-4 py-2 text-[11px] font-bold text-white disabled:opacity-50">{isCreatingPoll ? 'Saving...' : 'Publish poll'}</button>
                      </div>
                    </form>
                    {circlePolls.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-violet-200/50">No polls yet. Start the first conversation.</div>
                    ) : circlePolls.map(poll => {
                      const total = poll.options.reduce((sum, option) => sum + option.votes, 0);
                      return (
                        <section key={poll.id} className="rounded-2xl border border-white/10 bg-[#03010b]/50 p-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <h4 className="text-sm font-bold text-white">{poll.question}</h4>
                            <span className="shrink-0 rounded-full border border-violet-400/20 px-2 py-1 text-[9px] uppercase text-violet-200/70">{poll.status}</span>
                          </div>
                          <div className="space-y-2">
                            {poll.options.map(option => {
                              const pct = total > 0 ? Math.round(option.votes / total * 100) : 0;
                              const selected = poll.myVote === option.id;
                              return (
                                <button key={option.id} type="button" disabled={Boolean(poll.myVote) || poll.status !== 'open' || votingPollId === poll.id} onClick={() => handleVote(poll.id, option.id)} className={`relative flex w-full items-center justify-between overflow-hidden rounded-xl border p-3 text-left text-xs ${selected ? 'border-violet-400 bg-violet-950/30' : 'border-white/10 bg-white/[0.02]'} disabled:cursor-default`}>
                                  <span style={{ width: `${pct}%` }} className="absolute inset-y-0 left-0 bg-violet-500/10" />
                                  <span className="relative z-10 font-semibold text-white">{option.text}</span>
                                  <span className="relative z-10 font-mono text-violet-200">{option.votes} · {pct}%</span>
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[10px] text-violet-200/45">{poll.myVote ? 'Your vote is recorded.' : poll.status === 'open' ? 'Select one option. Your vote cannot be changed.' : 'Voting is closed.'} {total} vote{total === 1 ? '' : 's'} · {poll.createdAt}</p>
                        </section>
                      );
                    })}
                  </div>
                )}
                {activePortalTab === 'chat' && (
                  <div className="grid grid-cols-1 gap-4 text-left lg:grid-cols-[minmax(0,1fr)_260px]">
                    <section className="flex min-h-[55vh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#080615]">
                      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                        <div>
                          <h3 className="text-sm font-bold text-white">Circle conversation</h3>
                          <p className="mt-0.5 text-[10px] text-violet-200/55">Shared with active Circle members</p>
                        </div>
                        <span className="rounded-full border border-violet-400/20 px-2.5 py-1 text-[10px] text-violet-200">{circlePeople.length} people</span>
                      </div>
                      <div className="flex-1 space-y-3 overflow-y-auto p-4">
                        <p className="text-center text-[10px] text-white/35">Circle messages are visible to members. They are not end-to-end encrypted.</p>
                        {chatError && <p role="alert" className="rounded-xl bg-rose-950/30 p-3 text-xs text-rose-200">{chatError}</p>}
                        {chatMessages.length === 0 && !chatError && <p className="py-12 text-center text-xs text-violet-200/55">No messages yet. Say hello and start the conversation.</p>}
                        {hasOlderChatMessages && (
                          <button
                            type="button"
                            onClick={handleLoadOlderChatMessages}
                            disabled={isLoadingOlderChatMessages}
                            className="mx-auto block rounded-full border border-white/10 px-3 py-2 text-[10px] font-semibold text-violet-200 transition hover:bg-white/[0.05] disabled:opacity-50"
                          >
                            {isLoadingOlderChatMessages ? 'Loading older messages…' : 'Load older messages'}
                          </button>
                        )}
                        {chatMessages.map(msg => {
                          const person = circlePeople.find(member => member.userId === msg.senderId);
                          const sender = msg.senderId === currentUser.id ? currentUser.name : (person?.name || 'Circle member');
                          const avatar = msg.senderId === currentUser.id ? currentUser.avatar : (person?.avatar || '/nexora-mark.png');
                          return (
                            <div key={msg.id} className="flex items-start gap-2.5">
                              <img src={safeCircleAvatar(avatar)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                              <div className="max-w-[85%] rounded-2xl rounded-tl-md border border-white/10 bg-white/[0.045] px-3 py-2.5">
                                <div className="mb-1 flex items-center gap-2"><span className="text-[11px] font-semibold text-violet-200">{sender}</span><span className="text-[9px] text-white/35">{msg.time}</span></div>
                                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-white/90">{msg.content}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <form onSubmit={handleGroupChatSubmit} className="flex gap-2 border-t border-white/10 p-3">
                        <input type="text" required maxLength={2000} disabled={!selectedCircle?.isJoinedByMe || isSendingMessage} placeholder="Message this Circle…" value={chatInput} onChange={e => setChatInput(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-xs text-white outline-none focus:border-violet-400/50" />
                        <button type="submit" disabled={!selectedCircle?.isJoinedByMe || isSendingMessage || !chatInput.trim()} aria-label="Send Circle message" className="rounded-xl bg-violet-600 px-4 text-white transition hover:bg-violet-500 disabled:opacity-40"><Send className="h-4 w-4" /></button>
                      </form>
                    </section>
                    <aside className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4">
                      <div className="flex items-center justify-between"><h3 className="text-xs font-bold text-white">People in this Circle</h3><button type="button" onClick={() => setActivePortalTab('members')} className="text-[10px] font-semibold text-violet-300 hover:text-white">See all</button></div>
                      <p className="text-[10px] text-white/40">{circlePeople.length} active members · owner and trusted admins are marked below.</p>
                      {circlePeople.slice(0, 8).map(person => (
                        <div key={person.userId} className="flex items-center gap-2.5">
                          <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full bg-violet-500/15">{person.avatar && <img src={safeCircleAvatar(person.avatar)} alt="" className="h-full w-full object-cover" />}</div>
                          <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-medium text-white">{person.name}</p><p className="truncate text-[9px] text-white/40">{person.username ? `@${person.username}` : 'NEXORA member'}</p></div>
                          {person.role === 'owner' && <span className="text-[9px] text-amber-300">Owner</span>}
                          {person.role === 'admin' && <span className="text-[9px] text-violet-300">Admin</span>}
                        </div>
                      ))}
                      {circlePeople.length > 8 && <button type="button" onClick={() => setActivePortalTab('members')} className="w-full rounded-lg border border-white/10 py-2 text-[10px] font-semibold text-violet-200">View all {circlePeople.length} members</button>}
                      {selectedCircle && <div className="mt-3 border-t border-white/10 pt-3"><p className="text-[10px] font-semibold text-white">About this Circle</p><p className="mt-1 text-[10px] leading-relaxed text-white/55">{selectedCircle.description}</p><p className="mt-2 text-[9px] text-white/35">Created by {selectedCircle.creatorId === currentUser.id ? 'you' : 'a Circle member'}</p></div>}
                    </aside>
                  </div>
                )}

                {activePortalTab === 'announcements' && (
                  selectedCircle.isJoinedByMe
                    ? <CircleAnnouncementsPanel
                      communityId={selectedCircle.id}
                      currentUserId={currentUser.id}
                      canManage={selectedCircle.ownerId === currentUser.id || Boolean(selectedCircle.admins?.includes(currentUser.id) || selectedCircle.moderators?.includes(currentUser.id))}
                    />
                    : <p className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-violet-200/50">Join this Circle to read its announcements.</p>
                )}

                {activePortalTab === 'mods' && (
                  <div className="space-y-6">
                    <CircleGovernancePanel
                      communityId={selectedCircle.id}
                      currentUserId={currentUser.id}
                      isOwner={selectedCircle.ownerId === currentUser.id}
                      canManage={selectedCircle.ownerId === currentUser.id || Boolean(selectedCircle.admins?.includes(currentUser.id) || selectedCircle.moderators?.includes(currentUser.id))}
                      onOwnershipTransferred={newOwnerId => {
                        setSelectedCircle(previous => previous ? {
                          ...previous,
                          ownerId: newOwnerId,
                          admins: [...new Set([...(previous.admins || []).filter(id => id !== newOwnerId), currentUser.id])],
                        } : previous);
                        setCircles(previous => previous.map(circle => circle.id === selectedCircle.id ? {
                          ...circle,
                          ownerId: newOwnerId,
                          admins: [...new Set([...(circle.admins || []).filter(id => id !== newOwnerId), currentUser.id])],
                        } : circle));
                      }}
                    />
                    <div className="border-t border-white/10 pt-5">
                      <CircleReportsPanel
                        communityId={selectedCircle.id}
                        canManage={selectedCircle.ownerId === currentUser.id || Boolean(selectedCircle.admins?.includes(currentUser.id) || selectedCircle.moderators?.includes(currentUser.id))}
                      />
                    </div>
                  </div>
                )}

                {activePortalTab === 'rules' && (
                  <div className="space-y-3 text-left">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-violet-400 font-bold">Official Conduct Guidelines</h3>
                    <div className="p-4 rounded-2xl bg-[#03010b]/50 border border-white/10 space-y-2 font-mono text-[10px] uppercase text-violet-300 leading-relaxed">
                      {selectedCircle.rules?.length ? selectedCircle.rules.map((rule, index) => <p key={index}>{index + 1}. {rule}</p>) : <p>No community rules have been published.</p>}
                    </div>
                  </div>
                )}


              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}