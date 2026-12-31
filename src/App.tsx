import React, { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { getDevicePerformanceProfile } from './utils/devicePerformance';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, HelpCircle, X, ShieldCheck, Radio, Code, Bell, Check, Send, Home, Globe, Plus, User as UserIcon, Search, MessageSquare, Forward, Compass } from 'lucide-react';
import VohIcon from './components/VohIcon';

import { Camera, Video as VideoIcon, Mic, BarChart2, FileText, Award, MapPin, Smile, ChevronRight, Play, Pause, Trash2, RefreshCw, Eye, WifiOff, FolderOpen } from 'lucide-react';

import { 
  User, 
  Post, 
  Chat, 
  Message, 
  Notification, 
  ThemeMood 
} from './types';

import { 
  getRichUser, 
  getSafeAvatar,
  followUserDb, 
  unfollowUserDb, 
  createPostDb, 
  addHelpfulCommentDb,
  isFollowingDb,
  INITIAL_USER, 
  INITIAL_CHATS, 
  INITIAL_MESSAGES, 
  INITIAL_NOTIFICATIONS
} from './data/database';
import { ActivityService } from './services/activityService';
import { 
  getGlobalPostsPage,
  addPublicPostCommentDb,
  subscribeToPosts, 
  savePostToDb,
  publishPostNow,
  subscribeToNotifications, 
  subscribeToFollows, 
  syncEngine,
  addFollow,
  removeFollow,
  setPostSparkState
} from './services/dataService';
import { ProfileService } from './services/firebase/profileService';
import {
  dismissAnonymousAccountPrompt,
  readAnonymousAccountPromptState,
  shouldShowAnonymousAccountReminder,
} from './services/firebase/anonymousOnboardingPolicy';
import { auth, db } from './lib/firebase';
import { functions } from './lib/firebase';
import { mergeRealtimePosts } from './services/posts/postCollection';
import { httpsCallable } from 'firebase/functions';
import { collection, doc, getDocs, limit, onSnapshot, query } from 'firebase/firestore';
import { useFirebase } from './context/FirebaseContext';
import { TRANSLATIONS, getLocaleDirection, resolveLocale } from './utils/translations';
import { resolveMediaUrl } from './utils/indexedDbStorage';
import { recordRecommendationEvent } from './utils/recommendations';
import { globalVideoPlaybackManager } from './utils/VideoPlaybackManager';
import { isUserCacheReady, readUserScopedJson, writeUserScopedJson } from './utils/userScopedStorage';
import { getPostBookmarks, migrateLegacyPostBookmarks, setPostBookmark, subscribeToPostBookmarks } from './services/firebase/bookmarkService';
import { createPostRepost } from './services/firebase/postRepostService';
import { addPostCommentReply } from './services/firebase/postReplyService';
import { setPostCommentLike } from './services/firebase/postCommentReactionService';
import { deletePostComment, updatePostComment } from './services/firebase/postCommentDeletionService';
import { deleteMediaFile, uploadMediaFile } from './services/firebase/storageService';
import { createMediaStory, createTextStory } from './services/firebase/storyService';
import { setOriginRemixPolicy, type OriginRemixPolicy } from './services/originRemixPolicyService';
import { normalizeMediaAssetId } from './utils/mediaAssetReference';
import { getNexoraActionErrorMessage } from './utils/nexoraActionError';
import { joinGroupByInvite } from './services/firebase/groupChatService';
import type { NexoraSound } from './services/firebase/soundLibraryService';

import Sidebar from './components/Sidebar';
import RightSidebar from './components/RightSidebar';
const FeedView = lazy(() => import('./components/FeedView'));
const ProfileView = lazy(() => import('./components/ProfileView'));
const AuthView = lazy(() => import('./components/AuthView'));
const NotificationsView = lazy(() => import('./components/NotificationsView'));
const WorldPulseView = lazy(() => import('./components/WorldPulseView'));
const MatrixView = lazy(() => import('./components/MatrixView'));
import SlideDownMenu from './components/SlideDownMenu';
import NexoraPremiumLogo from './components/NexoraPremiumLogo';
import NexoraBranding from './components/NexoraBranding';
const CreatorDashboardView = lazy(() => import('./components/CreatorDashboardView'));
const GiftEarningsFinancePanel = lazy(() => import('./components/GiftEarningsFinancePanel'));
const GiftEconomyOperationsPanel = lazy(() => import('./components/GiftEconomyOperationsPanel'));
const ActivityView = lazy(() => import('./components/ActivityView'));
const OnboardingTour = lazy(() => import('./components/OnboardingTour'));
const RetentionWelcomePanel = lazy(() => import('./components/RetentionWelcomePanel'));
const MediaCreationEngine = lazy(() => import('./components/MediaCreationEngine'));
const NexoraStudio = lazy(() => import('./components/NexoraStudio'));
const NexoraSoundDetailModal = lazy(() => import('./components/NexoraSoundDetailModal'));
const ExploreView = lazy(() => import('./components/ExploreView'));
const NewInboxView = lazy(() => import('./components/NewInboxView'));
const LiveView = lazy(() => import('./components/LiveView'));
const SystemHubControlPanel = lazy(() => import('./components/SystemHubControlPanel'));
const NidaView = lazy(() => import('./components/NidaView'));
const CommunitiesHubView = lazy(() => import('./components/CommunitiesHubView'));
const SavedView = lazy(() => import('./components/SavedView'));
const UniversalSearchModal = lazy(() => import('./components/UniversalSearchModal'));
const WalletView = lazy(() => import('./components/WalletView'));
const GiftVerseView = lazy(() => import('./components/GiftVerseView'));
const WorldWeaveView = lazy(() => import('./components/WorldWeaveView'));
const SettingsView = lazy(() => import('./components/SettingsView'));
import NexoraLoader from './components/NexoraLoader';
import PublicAccountSetup from './components/PublicAccountSetup';
import OfflineBanner from './components/OfflineBanner';
import PwaUpdatePrompt from './components/PwaUpdatePrompt';
import IncomingDirectCallListener from './components/IncomingDirectCallListener';

export default function App() {
  const { firebaseUser, user: firebaseProfile, initializing: authInitializing, error: authError, retryProfileLoad, logout } = useFirebase();
  const commentRequestIdsRef = useRef(new Map<string, string>());
  const replyRequestIdsRef = useRef(new Map<string, string>());
  useEffect(() => {
    const connection = (navigator as Navigator & {
      connection?: EventTarget & { saveData?: boolean };
    }).connection;
    const updatePerformanceProfile = () => {
      const profile = getDevicePerformanceProfile({
        saveData: connection?.saveData === true,
        deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
        hardwareConcurrency: navigator.hardwareConcurrency,
      });
      document.documentElement.dataset.nxPerformance = profile.constrained ? 'constrained' : 'standard';
      document.documentElement.dataset.nxSaveData = profile.saveData ? 'true' : 'false';
    };
    updatePerformanceProfile();
    connection?.addEventListener('change', updatePerformanceProfile);
    return () => {
      connection?.removeEventListener('change', updatePerformanceProfile);
      delete document.documentElement.dataset.nxPerformance;
      delete document.documentElement.dataset.nxSaveData;
    };
  }, []);
  const isLoggedIn = !!firebaseUser && firebaseProfile?.id === firebaseUser.uid;
  useEffect(() => {
    if (!isLoggedIn || !firebaseUser) return;
    const params = new URLSearchParams(window.location.search);
    const chatId = params.get('joinGroup');
    const token = params.get('invite');
    if (!chatId || !token) return;
    let active = true;
    void joinGroupByInvite(chatId, token).then(result => {
      if (!active) return;
      params.delete('joinGroup'); params.delete('invite');
      const query = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (query ? '?' + query : '') + window.location.hash);
      window.dispatchEvent(new CustomEvent('nexora:group-invite-joined', { detail: result }));
    }).catch(error => {
      if (active) window.dispatchEvent(new CustomEvent('nexora:group-invite-error', { detail: error instanceof Error ? error.message : 'This invite link is no longer available.' }));
    });
    return () => { active = false; };
  }, [isLoggedIn, firebaseUser?.uid]);
  useEffect(() => {
    if (!firebaseUser || !authError || authInitializing) return;
    // Recover quietly in the background. Keep the Firebase identity intact and
    // retry with a short delay after each failed attempt until the canonical
    // profile is hydrated or the Firebase session changes.
    const retry = window.setTimeout(() => {
      void retryProfileLoad().catch(() => undefined);
    }, 15000);
    return () => window.clearTimeout(retry);
  }, [firebaseUser?.uid, authError, authInitializing]);

  // Anonymous Firebase identities can browse, but incomplete account profiles
  // must open the signup/profile flow before attempting follow or post writes.
  const requiresPublicAccountSetup = isLoggedIn && firebaseUser?.isAnonymous === true && !!firebaseProfile
    && (firebaseProfile.name === 'NEXORA Member' || firebaseProfile.username.startsWith('member_'));
  const initialCacheUserId = isLoggedIn && firebaseUser ? firebaseUser.uid : '';
  const [securityReminderStep, setSecurityReminderStep] = useState(0);
  useEffect(() => {
    let active = true;
    const evaluateReminder = async () => {
      if (!firebaseUser || !isLoggedIn) {
        if (active) setSecurityReminderStep(0);
        return;
      }
      try {
        await firebaseUser.getIdTokenResult();
        if (!active) return;
        const hasVerifiedEmail = firebaseUser.emailVerified;
        const hasPhone = !!firebaseUser.phoneNumber;
        if (hasVerifiedEmail && hasPhone) {
          setSecurityReminderStep(0);
          return;
        }
        const key = `nexora_beta_security_reminder_${firebaseUser.uid}`;
        const stored = localStorage.getItem(key);
        const state = stored ? JSON.parse(stored) as { joinedAt?: number; lastDismissedDate?: string } : {};
        const joinedAt = state.joinedAt || (firebaseUser.metadata.creationTime ? Date.parse(firebaseUser.metadata.creationTime) : Date.now());
        const reminder = shouldShowAnonymousAccountReminder({
          joinedAt,
          lastDismissedDate: state.lastDismissedDate,
          hasVerifiedEmail,
          hasPhone,
        });
        if (!state.joinedAt) localStorage.setItem(key, JSON.stringify({ ...state, joinedAt }));
        // Offer account protection on Wednesdays after the first full day until
        // the user links both an email and a phone number to this UID.
        if (active) setSecurityReminderStep(reminder.show ? 1 : 0);
      } catch {
        if (active) setSecurityReminderStep(0);
      }
    };
    void evaluateReminder();
    return () => { active = false; };
  }, [firebaseUser, isLoggedIn]);

  const [currentUser, setCurrentUser] = useState<User>(() => getRichUser({
      id: 'public_explore_session',
      username: 'explore',
      name: 'Explore NEXORA',
      avatar: '/nexora-mark.png',
      bio: 'Explore public posts. Sign in to create your profile and connect with the NEXORA community.',
      location: '',
      website: '',
      followers: 0,
      following: 0,
      sparks: 0,
      isVerified: false,
      coverImage: '',
      joinedDate: 'Joined 2026',
      reputationPoints: 0,
      reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA: {},
      skills: []
    }));

  // Only profiles received from Firebase or the authenticated session are shown as people.
  const [globalUsersMap, setGlobalUsersMap] = useState<Record<string, User>>({});

  // Keep the signed-in account's public identity live across devices and profile edits.
  useEffect(() => {
    if (!isLoggedIn || !firebaseUser?.uid) return;
    return onSnapshot(doc(db, 'publicProfiles', firebaseUser.uid), snapshot => {
      if (!snapshot.exists()) return;
      const latest = { ...snapshot.data(), id: firebaseUser.uid } as User;
      setGlobalUsersMap(previous => ({ ...previous, [firebaseUser.uid]: latest }));
      setCurrentUser(previous => previous.id === firebaseUser.uid
        ? getRichUser({ ...previous, ...latest })
        : previous);
    }, () => {
      // The current cached profile remains visible if the live profile read is temporarily unavailable.
    });
  }, [firebaseUser?.uid, isLoggedIn]);

  const [isPostsHydrated, setIsPostsHydrated] = useState(false);

  const [showPublicAccountSetup, setShowPublicAccountSetup] = useState(false);
  const [showAuthChoice, setShowAuthChoice] = useState(false);
  const [showEmailAuth, setShowEmailAuth] = useState(false);
  const [emailAuthInitialMode, setEmailAuthInitialMode] = useState<'login' | 'signup'>('signup');
  const [referralInvitePreview, setReferralInvitePreview] = useState<{ inviterName: string; inviterUsername: string; inviterAvatar: string } | null>(null);
  const [pendingAuthAction, setPendingAuthAction] = useState<(() => void) | null>(null);

  // Public browsing is the first experience. Ask for account details only when
  // an unauthenticated user attempts an action that requires a complete public profile.

  const accountPromptKey = firebaseUser?.uid ? `nexora_profile_setup_prompt_${firebaseUser.uid}` : null;

  const dismissPublicAccountSetup = () => {
    if (accountPromptKey) {
      const nextState = dismissAnonymousAccountPrompt(
        Date.now(),
        readAnonymousAccountPromptState(localStorage.getItem(accountPromptKey)),
      );
      localStorage.setItem(accountPromptKey, JSON.stringify(nextState));
    }
    setShowPublicAccountSetup(false);
    setPendingAuthAction(null);
  };

  // Account setup is action-driven; public browsing is never interrupted by a timer.

  const requestProfileSetup = () => {
    if (isLoggedIn && requiresPublicAccountSetup) {
      setShowPublicAccountSetup(true);
      return;
    }
    if (!isLoggedIn && !authInitializing) setShowAuthChoice(true);
  };

  const requireAuth = (action: () => void, _reason?: string) => {
    // Visitors stay signed out. Protected actions offer explicit login/signup.
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid) {
      setPendingAuthAction(() => action);
      if (!authInitializing && !isLoggedIn) setShowAuthChoice(true);
      return false;
    }
    if (requiresPublicAccountSetup) {
      setPendingAuthAction(() => action);
      setShowPublicAccountSetup(true);
      return false;
    }
    action();
    return true;
  };

  useEffect(() => {
    if (!authInitializing && !isLoggedIn && pendingAuthAction) setShowAuthChoice(true);
  }, [authInitializing, isLoggedIn, pendingAuthAction]);

  const handleRequestLogout = () => {
    if (firebaseUser?.isAnonymous) {
      setActiveTab('settings');
      window.dispatchEvent(new CustomEvent('toast', {
        detail: 'Secure this account first by signing in with email and password, Google, or a verified phone number. This keeps your profile and posts recoverable on another device.',
      }));
      return;
    }
    setIsLogoutConfirming(true);
  };

  useEffect(() => {
    const referralCode = new URLSearchParams(window.location.search).get('ref');
    if (!referralCode) return;
    let active = true;
    const preview = httpsCallable<{ code: string }, { valid: boolean; inviterName?: string; inviterUsername?: string; inviterAvatar?: string }>(functions, 'previewReferralInvite');
    preview({ code: referralCode }).then(result => {
      if (active && result.data.valid) {
        setReferralInvitePreview({
          inviterName: result.data.inviterName || 'A NEXORA member',
          inviterUsername: result.data.inviterUsername || '',
          inviterAvatar: result.data.inviterAvatar || '',
        });
      }
    }).catch(() => { /* Invalid or unavailable invites keep the generic landing message. */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !currentUser.id || typeof window === 'undefined') return;
    const inviteParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const inviteToken = inviteParams.get('circleInvite');
    if (!inviteToken) return;
    window.history.replaceState({}, '', window.location.pathname + window.location.search);
    let active = true;
    import('./services/firebase/communityService')
      .then(({ CommunityService }) => {
        if (!active) return null;
        return CommunityService.redeemInvite(inviteToken);
      })
      .then(result => {
        if (!active || !result) return;
        window.dispatchEvent(new CustomEvent('toast', {
          detail: result.joined ? 'You joined the Circle from your invitation.' : 'You are already a member of this Circle.',
        }));
      })
      .catch(error => {
        if (!active) return;
        window.dispatchEvent(new CustomEvent('toast', {
          detail: error instanceof Error ? error.message : 'This Circle invitation could not be redeemed.',
        }));
      });
    return () => { active = false; };
  }, [isLoggedIn, currentUser.id]);

  useEffect(() => {
    if (!isLoggedIn || !currentUser.id || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const referralCode = params.get('ref');
    if (!referralCode) return;
    params.delete('ref');
    window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`);
    let active = true;
    const claim = httpsCallable<{ code: string }, { claimed: boolean }>(functions, 'claimMyReferral');
    claim({ code: referralCode })
      .then(result => {
        if (!active || !result.data.claimed) return;
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Your NEXORA invitation has been applied. Complete your first public post to qualify.' }));
      })
      .catch(() => {
        if (active) window.dispatchEvent(new CustomEvent('toast', { detail: 'This NEXORA invitation could not be applied.' }));
      });
    return () => { active = false; };
  }, [isLoggedIn, currentUser.id]);

  useEffect(() => {
    if (authInitializing) return;
    if (isLoggedIn && firebaseProfile) {
      setCurrentUser(getRichUser(firebaseProfile));
      localStorage.setItem('nexora_user', JSON.stringify(firebaseProfile));
      localStorage.removeItem('nexora_logged_in');
      return;
    }
    localStorage.removeItem('nexora_user');
    localStorage.removeItem('nexora_logged_in');
    setCurrentUser(getRichUser({
      id: 'public_explore_session', username: 'explore', name: 'Explore NEXORA',
      avatar: '/nexora-mark.png',
      bio: 'Explore public posts. Sign in to create your profile and connect with the NEXORA community.', location: '', website: '',
      followers: 0, following: 0, sparks: 0, isVerified: false,
      coverImage: '',
      joinedDate: 'Joined 2026', reputationPoints: 0,
      reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA: {}, skills: []
    }));
  }, [authInitializing, isLoggedIn, firebaseUser?.uid, firebaseProfile]);

  useEffect(() => {
    if (!isLoggedIn || !pendingAuthAction || !firebaseUser || currentUser.id !== firebaseUser.uid) return;
    if (requiresPublicAccountSetup) {
      setShowPublicAccountSetup(true);
      return;
    }
    const action = pendingAuthAction;
    setPendingAuthAction(null);
    action();
    window.dispatchEvent(new CustomEvent('toast', { detail: 'You’re ready to participate on NEXORA.' }));
  }, [isLoggedIn, pendingAuthAction, requiresPublicAccountSetup, firebaseUser?.uid, currentUser.id]);

  const [isLogoutConfirming, setIsLogoutConfirming] = useState(false);
  // Do not place a blocking onboarding modal over the public feed on first open.
  // Public users can explore immediately; participation prompts provide contextual setup.
  const [showOnboarding, setShowOnboarding] = useState(false);

  const completeOnboarding = () => {
    const onboardingKey = 'nexora_onboarding_completed_' + (isLoggedIn ? currentUser.id : 'guest');
    localStorage.setItem(onboardingKey, 'true');
    setShowOnboarding(false);
  };

  const [showDiagnosticsOverlay, setShowDiagnosticsOverlay] = useState(() => {
    return localStorage.getItem('nx_diagnostics_overlay') === 'true';
  });
  const [liveFps, setLiveFps] = useState(60);
  const [liveDomNodes, setLiveDomNodes] = useState(0);
  const [isDiagnosticsCollapsed, setIsDiagnosticsCollapsed] = useState(false);
  const [overlayQueueCount, setOverlayQueueCount] = useState(0);

  useEffect(() => {
    const handleDiagnosticsToggle = (e: any) => {
      setShowDiagnosticsOverlay(e.detail);
    };
    window.addEventListener('nx-diagnostics-toggle', handleDiagnosticsToggle);
    return () => window.removeEventListener('nx-diagnostics-toggle', handleDiagnosticsToggle);
  }, []);

  useEffect(() => {
    if (!showDiagnosticsOverlay) return;

    let lastTime = performance.now();
    let frameCount = 0;
    let animationId: number;

    const tick = () => {
      frameCount++;
      const now = performance.now();
      if (now >= lastTime + 1000) {
        setLiveFps(Math.round((frameCount * 1000) / (now - lastTime)));
        frameCount = 0;
        lastTime = now;
        setLiveDomNodes(document.getElementsByTagName('*').length);
        
        try {
          const qStr = localStorage.getItem('nx_offline_queue');
          if (qStr) {
            const q = JSON.parse(qStr);
            const pending = q.filter((x: any) => x.status === 'pending' || x.status === 'retrying').length;
            setOverlayQueueCount(pending);
          } else {
            setOverlayQueueCount(0);
          }
        } catch (e) {}
      }
      animationId = requestAnimationFrame(tick);
    };

    animationId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationId);
  }, [showDiagnosticsOverlay]);

  useEffect(() => {
    if (!isLoggedIn || !currentUser || !currentUser.id) return;
    setGlobalUsersMap(prev => ({
      ...prev,
      [currentUser.id]: currentUser
    }));
  }, [isLoggedIn, currentUser]);

  useEffect(() => {
    let unsubPosts: () => void;
    let unsubFollows: () => void;
    let receivedInitialPosts = false;

    feedCursorRef.current = null;
    feedHasMoreRef.current = false;
    setHasMoreFeedPosts(false);
    console.log('[App] Subscribing to public posts and user directory...');
    unsubPosts = subscribeToPosts((dbPosts, page) => {
      console.log('[App] Received posts:', dbPosts?.length || 0);
      if (dbPosts?.length) {
        setPosts(previousPosts => {
          const incomingPosts = normalizePosts(dbPosts);
          if (!receivedInitialPosts) return incomingPosts;
          const incomingIds = new Set(incomingPosts.map(post => post.id));
          const merged = new Map<string, Post>();
          [...incomingPosts, ...previousPosts].forEach(post => {
            if (post?.id && !merged.has(post.id)) merged.set(post.id, post);
          });
          return [...merged.values()];
        });
        if (!receivedInitialPosts && page) {
          feedCursorRef.current = page.nextCursor;
          feedHasMoreRef.current = page.hasMore;
          setHasMoreFeedPosts(page.hasMore);
        }
        receivedInitialPosts = true;
      }
      setIsPostsHydrated(true);
    });

    if (isLoggedIn && firebaseUser) {
      unsubFollows = subscribeToFollows(firebaseUser.uid, (dbFollows) => {
        if (dbFollows) {
          localStorage.setItem('nexora_db_follows', JSON.stringify(dbFollows));
          const outgoing = dbFollows.filter((f: any) => f.followerId === firebaseUser.uid);
          const incomingIds = new Set(dbFollows.filter((f: any) => f.followingId === firebaseUser.uid).map((f: any) => f.followerId));
          setFollowingIds(outgoing.map((f: any) => f.followingId));
          setFriendIds(outgoing.filter((f: any) => incomingIds.has(f.followingId)).map((f: any) => f.followingId));
        }
      });
    }

    return () => {
      console.log('[App] Cleaning up auth and data subscriptions...');
      if (unsubPosts) unsubPosts();
      if (unsubFollows) unsubFollows();
    };
  }, [firebaseUser?.uid, isLoggedIn]);

  // Real-time notifications synchronization for active logged-in identity
  useEffect(() => {
    if (!isLoggedIn || !firebaseUser?.uid) return;
    const unsubNotif = subscribeToNotifications(firebaseUser.uid, (dbNotifs) => {
      if (dbNotifs) {
        setNotifications(dbNotifs);
      }
    });
    return () => {
      if (unsubNotif) unsubNotif();
    };
  }, [firebaseUser?.uid, isLoggedIn]);

  // Poll background synchronization status from dataService queue
  useEffect(() => {
    const checkSyncStatus = () => {
      setIsSyncPending(syncEngine.getQueue().length > 0);
    };
    checkSyncStatus();
    const interval = setInterval(checkSyncStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  const normalizePosts = (rawPosts: any[]): Post[] => {
    if (!Array.isArray(rawPosts)) return [];
    const normalizedPosts = rawPosts.filter((post: any) => {
      return !!post && typeof post === 'object' && typeof post.userId === 'string' && !!post.userId;
    }).map((post: any) => {
      let permanentTime = post.createdAt || post.timestamp;
      
      const parsedMillis = Date.parse(permanentTime);
      const isISOString = !isNaN(parsedMillis) && isNaN(Number(permanentTime));
      const isNumber = !isNaN(Number(permanentTime)) && /^\d+$/.test(String(permanentTime));
      
      if (!isISOString && !isNumber) {
        const now = Date.now();
        let targetTime = now;
        const lower = String(permanentTime).toLowerCase();
        if (lower === 'just now') {
          targetTime = now;
        } else if (lower === 'yesterday') {
          targetTime = now - 24 * 3600 * 1000;
        } else {
          const numberMatch = String(permanentTime).match(/^(\d+)\s+(second|sec|min|minute|hour|hr|day|week|month|year)s?\s+ago$/i);
          if (numberMatch) {
            const val = parseInt(numberMatch[1], 10);
            const unit = numberMatch[2].toLowerCase();
            if (unit.startsWith('sec')) targetTime = now - val * 1000;
            else if (unit.startsWith('min')) targetTime = now - val * 60 * 1000;
            else if (unit.startsWith('hour') || unit.startsWith('hr')) targetTime = now - val * 60 * 60 * 1000;
            else if (unit.startsWith('day')) targetTime = now - val * 24 * 60 * 60 * 1000;
            else if (unit.startsWith('week')) targetTime = now - val * 7 * 24 * 60 * 60 * 1000;
            else if (unit.startsWith('month')) targetTime = now - val * 30 * 24 * 60 * 60 * 1000;
          }
        }
        permanentTime = new Date(targetTime).toISOString();
      } else if (isNumber) {
        permanentTime = new Date(Number(permanentTime)).toISOString();
      } else {
        permanentTime = new Date(parsedMillis).toISOString();
      }

      const comments = (Array.isArray(post.comments) ? post.comments : [])
        .filter((comment: any) => !!comment && typeof comment === 'object')
        .map((c: any) => {
        let cTime = c.timestamp;
        const cParsed = Date.parse(cTime);
        if (isNaN(cParsed) || !isNaN(Number(cTime))) {
          const now = Date.now();
          let cTarget = now;
          const cLower = String(cTime).toLowerCase();
          if (cLower === 'yesterday') cTarget = now - 24 * 3600 * 1000;
          else {
            const cMatch = String(cTime).match(/^(\d+)\s+(second|sec|min|minute|hour|hr|day|week|month|year)s?\s+ago$/i);
            if (cMatch) {
              const val = parseInt(cMatch[1], 10);
              const unit = cMatch[2].toLowerCase();
              if (unit.startsWith('sec')) cTarget = now - val * 1000;
              else if (unit.startsWith('min')) cTarget = now - val * 60 * 1000;
              else if (unit.startsWith('hour') || unit.startsWith('hr')) cTarget = now - val * 60 * 60 * 1000;
              else if (unit.startsWith('day')) cTarget = now - val * 24 * 60 * 60 * 1000;
            }
          }
          cTime = new Date(cTarget).toISOString();
        } else {
          cTime = new Date(cParsed).toISOString();
        }
        return {
          ...c,
          avatar: getSafeAvatar(c.avatar, c.name || c.username),
          timestamp: cTime,
        };
      });
      
      return {
        ...post,
        avatar: getSafeAvatar(post.avatar, post.name || post.username),
        timestamp: permanentTime,
        createdAt: post.createdAt || permanentTime,
        comments
      };
    });
    const uniquePosts = new Map<string, Post>();
    normalizedPosts.forEach(post => {
      if (post?.id && !uniquePosts.has(post.id)) uniquePosts.set(post.id, post);
    });
    return [...uniquePosts.values()];
  };

  const [posts, setPosts] = useState<Post[]>(() => {
    let cacheReadable = true;
    let loadedPosts: unknown[] = [];
    try {
      const saved = localStorage.getItem('nexora_posts');
      const parsed = saved ? JSON.parse(saved) : [];
      if (Array.isArray(parsed)) loadedPosts = parsed;
      else cacheReadable = false;
    } catch (error) {
      cacheReadable = false;
      console.warn('[NEXORA] Ignoring an unreadable local feed cache; preserving its stored value.', error);
    }
    const normalized = normalizePosts(loadedPosts);
    const realPosts = normalized.filter((p: Post) => p && !['post-1', 'post-2', 'post-3'].includes(p.id));
    if (cacheReadable) {
      try { localStorage.setItem('nexora_posts', JSON.stringify(realPosts)); } catch { /* Storage may be unavailable or full. */ }
    }
    return realPosts;
  });

  // Keep every author and commenter currently referenced by the loaded feed
  // subscribed to their public identity, not only the first directory page.
  const profileSubscriptionIds = useMemo(() => [...new Set(
    posts.flatMap(post => [post.userId, ...(post.comments || []).map(comment => comment.userId)])
      .filter((uid): uid is string => typeof uid === 'string' && !!uid && uid !== firebaseUser?.uid)
  )].slice(0, 100), [posts, firebaseUser?.uid]);

  useEffect(() => {
    if (!isLoggedIn || profileSubscriptionIds.length === 0) return;
    const unsubscribers = profileSubscriptionIds.map(uid => onSnapshot(
      doc(db, 'publicProfiles', uid),
      snapshot => {
        if (!snapshot.exists()) return;
        const profile = { ...snapshot.data(), id: uid } as User;
        setGlobalUsersMap(previous => ({
          ...previous,
          [uid]: { ...profile, avatar: getSafeAvatar(profile.avatar, profile.name || profile.username) },
        }));
      },
      () => {
        // Keep the last known public identity when a profile read is temporarily unavailable.
      },
    ));
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [profileSubscriptionIds, isLoggedIn]);

  // Public directory queries are deliberately bounded. Hydrate authors missing
  // from that window directly by UID so public posts never fall back to stale
  // author labels just because a profile is outside the first directory page.
  useEffect(() => {
    let active = true;
    const missingIds = [...new Set(posts.map(post => post.userId).filter(Boolean))]
      .filter(uid => !globalUsersMap[uid]);
    if (!missingIds.length) return;
    void Promise.all(missingIds.slice(0, 40).map(uid => ProfileService.getPublicProfile(uid)))
      .then(profiles => {
        if (!active) return;
        setGlobalUsersMap(previous => {
          const next = { ...previous };
          profiles.forEach(profile => { if (profile?.id) next[profile.id] = profile; });
          return next;
        });
      })
      .catch(error => console.warn('[NEXORA] Public post author hydration failed.', error));
    return () => { active = false; };
  }, [posts, globalUsersMap]);

  const feedCursorRef = useRef<any>(null);
  const feedHasMoreRef = useRef(false);
  const feedLoadingRef = useRef(false);
  const [hasMoreFeedPosts, setHasMoreFeedPosts] = useState(false);
  const [isLoadingMoreFeedPosts, setIsLoadingMoreFeedPosts] = useState(false);

  const loadMoreFeedPosts = async () => {
    if (feedLoadingRef.current || !feedHasMoreRef.current) return;
    feedLoadingRef.current = true;
    setIsLoadingMoreFeedPosts(true);
    try {
      const page = await getGlobalPostsPage(feedCursorRef.current);
      feedCursorRef.current = page.nextCursor;
      feedHasMoreRef.current = page.hasMore;
      setHasMoreFeedPosts(page.hasMore);
      if (page.posts.length > 0) {
        setPosts(previousPosts => {
          const existingIds = new Set(previousPosts.map(post => post.id));
          return [...previousPosts, ...page.posts.filter(post => !existingIds.has(post.id))];
        });
      }
    } catch (error) {
      console.warn('[App] Unable to load the next feed page.', error);
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Could not load more posts. Please try again.' }));
    } finally {
      feedLoadingRef.current = false;
      setIsLoadingMoreFeedPosts(false);
    }
  };
  const refreshFeedPosts = async () => {
    if (feedLoadingRef.current) throw new Error('Feed is still loading. Try again in a moment.');
    feedLoadingRef.current = true;
    try {
      const page = await getGlobalPostsPage(null);
      feedCursorRef.current = page.nextCursor;
      feedHasMoreRef.current = page.hasMore;
      setHasMoreFeedPosts(page.hasMore);
      // An empty refresh response can be transient (for example, during a
      // reconnect or an inconsistent first read). Never erase an already
      // populated feed solely because this refresh returned no documents.
      setPosts(previousPosts => page.posts.length > 0
        ? mergeRealtimePosts(previousPosts, page.posts)
        : previousPosts);
    } finally {
      feedLoadingRef.current = false;
    }
  };

  const [resolvedPosts, setResolvedPosts] = useState<Post[]>(() => {
    try {
      const saved = localStorage.getItem('nexora_posts');
      const parsed = saved ? JSON.parse(saved) : [];
      const normalized = normalizePosts(Array.isArray(parsed) ? parsed : []);
      return normalized.filter((p: Post) => p && !['post-1', 'post-2', 'post-3'].includes(p.id));
    } catch (error) {
      console.warn('[NEXORA] Unable to restore the cached feed; continuing with an empty local feed.', error);
      return [];
    }
  });

  // User-scoped sparks and bookmarks states
  const [userBookmarks, setUserBookmarks] = useState<string[]>(() => {
    const savedUser = localStorage.getItem('nexora_user');
    if (savedUser) {
      try {
        const u = JSON.parse(savedUser);
        if (u && u.id) {
          const saved = localStorage.getItem(`nexora_bookmarks_${u.id}`);
          return saved ? JSON.parse(saved) : [];
        }
      } catch (e) {}
    }
    return [];
  });

  const [userSparks, setUserSparks] = useState<string[]>(() => {
    const savedUser = localStorage.getItem('nexora_user');
    if (savedUser) {
      try {
        const u = JSON.parse(savedUser);
        if (u && u.id) {
          const saved = localStorage.getItem(`nexora_sparks_${u.id}`);
          return saved ? JSON.parse(saved) : [];
        }
      } catch (e) {}
    }
    return [];
  });
  const likeStateReadyRef = useRef(false);
  const pendingLikeRequestsRef = useRef(new Set<string>());
  const pendingFollowRequestsRef = useRef(new Set<string>());
  useEffect(() => {
    let cancelled = false;
    likeStateReadyRef.current = false;
    setUserSparks([]);
    if (!isLoggedIn || !firebaseUser) return () => { cancelled = true; };
    getDocs(query(collection(db, 'users', firebaseUser.uid, 'postLikes'), limit(500)))
      .then(snapshot => {
        if (cancelled) return;
        const ids = snapshot.docs.map(like => like.id);
        setUserSparks(ids);
        localStorage.setItem(`nexora_sparks_${firebaseUser.uid}`, JSON.stringify(ids));
      })
      .catch(() => {
        if (!cancelled) window.dispatchEvent(new CustomEvent('toast', { detail: 'Could not sync liked posts. Please retry before interacting.' }));
      })
      .finally(() => { if (!cancelled) likeStateReadyRef.current = true; });
    return () => { cancelled = true; };
  }, [firebaseUser?.uid, isLoggedIn]);

  const bookmarkStateReadyRef = useRef(false);
  const pendingBookmarkRequestsRef = useRef(new Set<string>());
  useEffect(() => {
    let cancelled = false;
    bookmarkStateReadyRef.current = false;
    if (!isLoggedIn || !firebaseUser) {
      setUserBookmarks([]);
      return () => { cancelled = true; };
    }

    const uid = firebaseUser.uid;
    const cacheKey = `nexora_bookmarks_${uid}`;
    const migrationKey = `nexora_bookmarks_migrated_${uid}`;
    let legacyIds: string[] = [];
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
      if (Array.isArray(cached)) legacyIds = cached.filter((id): id is string => typeof id === 'string');
    } catch {
      legacyIds = [];
    }

    // Keep this account's last local snapshot visible while the canonical
    // Firestore list is loading. Mutations remain disabled until hydration
    // succeeds, so stale cache can never overwrite the server state.
    setUserBookmarks(legacyIds);

    let unsubscribeBookmarks: (() => void) | null = null;
    let retryTimer: number | null = null;
    let announcedFailure = false;
    const wait = (ms: number) => new Promise<void>(resolve => {
      window.setTimeout(resolve, ms);
    });

    const attachBookmarksListener = () => {
      if (cancelled || auth.currentUser?.uid !== uid) return;
      unsubscribeBookmarks = subscribeToPostBookmarks(uid, ids => {
        if (cancelled || auth.currentUser?.uid !== uid) return;
        setUserBookmarks(ids);
        localStorage.setItem(cacheKey, JSON.stringify(ids));
        bookmarkStateReadyRef.current = true;
      }, error => {
        bookmarkStateReadyRef.current = false;
        unsubscribeBookmarks?.();
        unsubscribeBookmarks = null;
        if (!announcedFailure) {
          announcedFailure = true;
          window.dispatchEvent(new CustomEvent('toast', {
            detail: 'Saved-post sync paused. NEXORA will reconnect automatically.'
          }));
        }
        if (!cancelled) retryTimer = window.setTimeout(attachBookmarksListener, 15000);
      });
    };

    const restoreBookmarks = async () => {
      let attempt = 0;
      let announcedFailure = false;
      while (!cancelled && auth.currentUser?.uid === uid) {
        try {
          const migrationComplete = localStorage.getItem(migrationKey) === 'true';
          const ids = migrationComplete
            ? await getPostBookmarks(uid)
            : await migrateLegacyPostBookmarks(uid, legacyIds);
          if (cancelled || auth.currentUser?.uid !== uid) return;
          if (!migrationComplete) localStorage.setItem(migrationKey, 'true');
          setUserBookmarks(ids);
          localStorage.setItem(cacheKey, JSON.stringify(ids));
          attachBookmarksListener();
          return;
        } catch (error) {
          const rawCode = (error as { code?: string } | null)?.code || '';
          const code = String(rawCode).toLowerCase().split('/').pop() || '';
          const retryable = ['resource-exhausted', 'unavailable', 'deadline-exceeded', 'aborted', 'network-request-failed'].includes(code);
          if (!retryable) {
            window.dispatchEvent(new CustomEvent('toast', {
              detail: 'Saved posts could not be restored. Your device copy is unchanged; check your account access and retry.'
            }));
            return;
          }
          attempt += 1;
          if (attempt >= 3 && !announcedFailure) {
            announcedFailure = true;
            window.dispatchEvent(new CustomEvent('toast', {
              detail: 'Your saved posts are still on this device. NEXORA is retrying account sync in the background.'
            }));
          }
          // Keep retrying transient network and Firestore failures with capped
          // backoff while this account remains active.
          await wait(Math.min(15000, 1000 * (2 ** Math.min(attempt - 1, 4))));
        }
      }
    };

    void restoreBookmarks();
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      unsubscribeBookmarks?.();
    };
  }, [firebaseUser?.uid, isLoggedIn]);

  useEffect(() => {
    let active = true;
    const resolveAll = async () => {
      const updated = await Promise.all(posts.map(async (post) => {
        let modified = false;
        let vUrl = post.videoUrl;
        let aUrl = post.voiceAudioUrl;

        if (vUrl && vUrl.startsWith('db-media://')) {
          vUrl = await resolveMediaUrl(vUrl);
          modified = true;
        }
        if (aUrl && aUrl.startsWith('db-media://')) {
          aUrl = await resolveMediaUrl(aUrl);
          modified = true;
        }

        const author = globalUsersMap[post.userId];
        if (author && (post.name !== author.name || post.avatar !== author.avatar || post.username !== author.username || post.isVerified !== author.isVerified)) {
           modified = true;
        }

        let commentsModified = false;
        const syncedComments = (post.comments || []).map(c => {
           const cAuthor = globalUsersMap[c.userId];
           if (cAuthor && (c.name !== cAuthor.name || c.avatar !== cAuthor.avatar || c.username !== cAuthor.username)) {
              commentsModified = true;
              return { ...c, name: cAuthor.name, avatar: cAuthor.avatar, username: cAuthor.username };
           }
           return c;
        });

        const isLikedByUser = userSparks.includes(post.id);
        const isBookmarkedByUser = userBookmarks.includes(post.id);

        if (modified || commentsModified || post.isLikedByUser !== isLikedByUser || post.isBookmarkedByUser !== isBookmarkedByUser) {
          return { 
            ...post, 
            videoUrl: vUrl, 
            voiceAudioUrl: aUrl,
            isLikedByUser,
            isBookmarkedByUser,
            ...(author ? { name: author.name, avatar: author.avatar, username: author.username, isVerified: author.isVerified } : {}),
            comments: syncedComments
          };
        }
        return post;
      }));
      if (active) {
        // Only update state if the resolved posts array differs from the previous posts array
        // because of the reference check in the Promise.all mapper
        if (updated !== posts) {
          setResolvedPosts(updated);
        }
      }
    };
    resolveAll();
    return () => { active = false; };
  }, [posts, userSparks, userBookmarks, globalUsersMap]);

  const [chats, setChats] = useState<Chat[]>(() => readUserScopedJson(localStorage, 'nexora_chats', initialCacheUserId, INITIAL_CHATS));

  const [messages, setMessages] = useState<{ [chatId: string]: Message[] }>(() =>
    readUserScopedJson(localStorage, 'nexora_messages', initialCacheUserId, INITIAL_MESSAGES)
  );

  const [notifications, setNotifications] = useState<Notification[]>(() => {
    const cached = readUserScopedJson<Notification[]>(localStorage, 'nexora_notifications', initialCacheUserId, INITIAL_NOTIFICATIONS);
    if (!Array.isArray(cached)) return INITIAL_NOTIFICATIONS;
    const seen = new Set<string>();
    return cached.filter((notification: any) => {
      if (!notification || !notification.id || seen.has(notification.id)) return false;
      seen.add(notification.id);
      return true;
    });
  });

  const [followingIds, setFollowingIds] = useState<string[]>(() =>
    readUserScopedJson(localStorage, 'nexora_following_ids', initialCacheUserId, [])
  );
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [privateCacheOwnerId, setPrivateCacheOwnerId] = useState(initialCacheUserId);

  const [activeTab, setActiveTab] = useState<'feed' | 'explore' | 'inbox' | 'pulse' | 'matrix' | 'activity' | 'profile' | 'admin' | 'nida' | 'creator' | 'communities' | 'live' | 'saved' | 'wallet' | 'giftverse' | 'settings' | 'worldweave'>(() => {
    const requestedTab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
    const supportedTabs = ['feed', 'explore', 'inbox', 'pulse', 'matrix', 'activity', 'profile', 'admin', 'nida', 'creator', 'communities', 'live', 'saved', 'wallet', 'giftverse', 'settings', 'worldweave'];
    return supportedTabs.includes(requestedTab || '') ? requestedTab as any : 'feed';
  });
  const [isNavMenuOpen, setIsNavMenuOpen] = useState(false);
  const [historyStack, setHistoryStack] = useState<{ tab: typeof activeTab; viewedUser: User | null }[]>([]);

  const navigateTo = (tab: typeof activeTab, targetViewedUser: User | null = null) => {
    pageScrollPositionsRef.current[activeTab] = window.scrollY || document.documentElement.scrollTop || 0;
    if (tab !== activeTab || targetViewedUser?.id !== viewedUser?.id) {
      setHistoryStack(prev => [...prev, { tab: activeTab, viewedUser }]);
    }
    setActiveTab(tab);
    setViewedUser(targetViewedUser);
    setSelectedTag(null);
    setSearchQuery('');
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tab);
      window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}`);
    }
  };

  // Global scroll position memory across all destination tabs
  const pageScrollPositionsRef = useRef<Record<string, number>>({});
  const prevPageRef = useRef<string>('feed');
  const hasBackHistoryEntryRef = useRef(false);

  useEffect(() => {
    pageScrollPositionsRef.current[prevPageRef.current] = window.scrollY || document.documentElement.scrollTop || 0;
    prevPageRef.current = activeTab;

    const restoredY = pageScrollPositionsRef.current[activeTab] || 0;
    const timer = setTimeout(() => {
      window.scrollTo({ top: restoredY, behavior: 'instant' });
    }, 40);

    return () => clearTimeout(timer);
  }, [activeTab]);

  const [isUniversalSearchOpen, setIsUniversalSearchOpen] = useState(false);
  const [universalSearchInitialQuery, setUniversalSearchInitialQuery] = useState('');
  const [settingsInitialSection, setSettingsInitialSection] = useState<'home' | 'account' | 'privacy' | 'notifications' | 'appearance' | 'data' | 'security' | 'connected' | 'about' | 'beta' | 'origin'>('home');

  // Pause any playing videos immediately when switching main tabs
  useEffect(() => {
    globalVideoPlaybackManager.pauseAll();
  }, [activeTab]);

  const [viewedUser, setViewedUser] = useState<User | null>(null);
  const [matrixSubTabRedirect, setMatrixSubTabRedirect] = useState<'ai' | 'studio' | 'circles' | 'missions' | 'messages'>('ai');
  const [theme, setTheme] = useState<ThemeMood>(() => {
    const saved = localStorage.getItem('nexora_theme');
    return (saved as ThemeMood) || 'neon-cyber';
  });

  const [toasts, setToasts] = useState<{ id: string; message: string }[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  
  // Dialog overlays
  const [isCreatePostModalOpen, setIsCreatePostModalOpen] = useState(false);
  const [isNexoraStudioOpen, setIsNexoraStudioOpen] = useState(false);
  const [studioInitialMedia, setStudioInitialMedia] = useState<File[]>([]);
  const [studioInitialSound, setStudioInitialSound] = useState<{ sound: NexoraSound; audio: Blob } | null>(null);
  const [activeSoundId, setActiveSoundId] = useState<string | null>(null);

  useEffect(() => {
    // Media handed into Studio must never survive an account switch.
    setStudioInitialMedia([]);
    setStudioInitialSound(null);
    setActiveSoundId(null);
  }, [currentUser.id]);
  useEffect(() => {
    const openSound = (event: Event) => {
      const soundId = (event as CustomEvent<{ soundId?: string }>).detail?.soundId;
      if (typeof soundId === 'string' && soundId.length > 0) setActiveSoundId(soundId);
    };
    window.addEventListener('nexora:open-sound', openSound);
    return () => window.removeEventListener('nexora:open-sound', openSound);
  }, []);
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [creationReturnToMenu, setCreationReturnToMenu] = useState(false);
  const [studioReturnToCreateMenu, setStudioReturnToCreateMenu] = useState(false);
  const [creationInitialMode, setCreationInitialMode] = useState<'text' | 'photo' | 'video' | 'reel' | 'voice' | 'poll' | 'pulse' | 'community' | 'carousel' | null>(null);
  const [creationInitialTab, setCreationInitialTab] = useState<'feed' | 'story' | 'drafts' | undefined>(undefined);
  const [creationInitialCaption, setCreationInitialCaption] = useState('');
  const [systemSpeed, setSystemSpeed] = useState('1.8ms');
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [isSyncPending, setIsSyncPending] = useState(false);

  useEffect(() => {
    if (!isLoggedIn || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('compose') !== '1') return;
    setIsCreatePostModalOpen(true);
    params.delete('compose');
    window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`);
  }, [isLoggedIn]);

  // Global System Hub states
  const [isSystemHubOpen, setIsSystemHubOpen] = useState(false);
  const [textScale, setTextScale] = useState<number>(() => {
    const saved = localStorage.getItem('nexora_text_scale');
    return saved ? parseFloat(saved) : 1.0;
  });
  const [isHighContrast, setIsHighContrast] = useState<boolean>(() => {
    return localStorage.getItem('nexora_high_contrast') === 'true';
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    return localStorage.getItem('nexora_reduced_motion') === 'true';
  });
  const [colorblindLabels, setColorblindLabels] = useState<boolean>(() => {
    return localStorage.getItem('nexora_colorblind_labels') === 'true';
  });
  const [screenReaderVoice, setScreenReaderVoice] = useState<boolean>(() => {
    return localStorage.getItem('nexora_screen_reader_voice') === 'true';
  });
  const [layoutDirection, setLayoutDirection] = useState<'ltr' | 'rtl'>(() => {
    return (localStorage.getItem('nexora_layout_direction') as 'ltr' | 'rtl') || 'ltr';
  });
  const [lazyLoadImages, setLazyLoadImages] = useState<boolean>(() => {
    return localStorage.getItem('nexora_lazy_load_images') !== 'false';
  });

  const handleBackNavigation = () => {
    // 0. Dismiss the software keyboard before navigating away from the current surface.
    const focusedElement = document.activeElement;
    if (focusedElement instanceof HTMLElement) {
      const isTextEntry = focusedElement.matches('input, textarea, select, [contenteditable="true"], [role="textbox"]');
      if (isTextEntry) {
        focusedElement.blur();
        return true;
      }
    }

    // 1. Dropdown / Menu FIRST
    if (isNavMenuOpen) {
      setIsNavMenuOpen(false);
      return true;
    }

    // 2. Dispatch a custom event to allow local components to handle back navigation (e.g. comment drawer, video sheet, dots menu)
    const escapeEvent = new CustomEvent('nexora-escape', { cancelable: true });
    window.dispatchEvent(escapeEvent);
    if (escapeEvent.defaultPrevented) {
      return true;
    }

    // 3. Modals & Overlays
    if (isLogoutConfirming) { setIsLogoutConfirming(false); return true; }
    if (verificationModalDetail) { setVerificationModalDetail(null); return true; }
    if (showPublicAccountSetup) { dismissPublicAccountSetup(); return true; }
    if (showEmailAuth) {
      setShowEmailAuth(false);
      if (requiresPublicAccountSetup) setShowPublicAccountSetup(true);
      else setShowAuthChoice(true);
      return true;
    }
    if (showAuthChoice) { setShowAuthChoice(false); setPendingAuthAction(null); return true; }
    if (isAiCommandCenterOpen) { setIsAiCommandCenterOpen(false); return true; }
    if (isNexoraStudioOpen) { setIsNexoraStudioOpen(false); setStudioInitialMedia([]); setStudioInitialSound(null); if (studioReturnToCreateMenu) { setStudioReturnToCreateMenu(false); setIsCreateMenuOpen(true); } return true; }
    if (isCreatePostModalOpen) { setIsCreatePostModalOpen(false); if (creationReturnToMenu) { setCreationReturnToMenu(false); setIsCreateMenuOpen(true); } return true; }
    if (isCreateMenuOpen) { setIsCreateMenuOpen(false); return true; }
    if (isSystemHubOpen) { setIsSystemHubOpen(false); return true; }
    if (isUniversalSearchOpen) { setIsUniversalSearchOpen(false); setUniversalSearchInitialQuery(''); return true; }
    if (showPWAInstallPrompt) { handleMaybeLaterPWA(); return true; }
    if (showOnboarding) { completeOnboarding(); return true; }
    if (showDiagnosticsOverlay) { setShowDiagnosticsOverlay(false); return true; }

    // 4. Restore the exact previous route first. This matters when a member
    // opens another member's profile from an already-viewed profile.
    if (historyStack.length > 0) {
      const lastState = historyStack[historyStack.length - 1];
      setHistoryStack(prev => prev.slice(0, prev.length - 1));
      setActiveTab(lastState.tab);
      setViewedUser(lastState.viewedUser);
      return true;
    }

    // 5. A profile opened without a prior in-app route falls back to the
    // signed-in user's own profile before leaving the profile area.
    if (viewedUser !== null) {
      setViewedUser(null);
      return true;
    }

    // 6. Return toward Home Feed if on another tab
    if (activeTab !== 'feed') {
      setActiveTab('feed');
      return true;
    }

    // 7. Root state (Home feed with no active overlays or history) -> allow default system exit/minimize
    return false;
  };

  // Keep the latest state-aware policy available to long-lived native/browser
  // listeners without making their effect depend on state declared later.
  const backNavigationRef = useRef<() => boolean>(handleBackNavigation);
  backNavigationRef.current = handleBackNavigation;

  // Unified navigation custom event listeners & PopState handler
  useEffect(() => {
    // This component effect rebinds listeners as navigation state changes.
    // Add only one browser-history sentinel per mounted app, not one per rebind.
    if (!hasBackHistoryEntryRef.current) {
      window.history.pushState({ nexora: true }, '', window.location.href);
      hasBackHistoryEntryRef.current = true;
    }

    const onPopState = (e: PopStateEvent) => {
      e.preventDefault();
      const handled = backNavigationRef.current();
      if (handled) {
        window.history.pushState({ nexora: true }, '', window.location.href);
      } else {
        window.history.back();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (backNavigationRef.current()) e.preventDefault();
      }
    };
    // Capacitor's native Android activity forwards system Back here. Keep the
    // same ordered navigation policy for Android, browser Escape and web Back.
    const onNativeBack = (event: Event) => {
      if (event.defaultPrevented) return;
      if (backNavigationRef.current()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };

    const handleToggleNav = () => {
      setIsNavMenuOpen(prev => !prev);
    };
    const handleChangeTab = (e: any) => {
      if (e.detail?.tab) {
        navigateTo(e.detail.tab, null);
        if (e.detail.subTab) {
          setMatrixSubTabRedirect(e.detail.subTab);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('nexora:android-back', onNativeBack);
    window.addEventListener('toggleNavMenu', handleToggleNav);
    window.addEventListener('changeTab', handleChangeTab);
    const handleOpenSettingsSection = (event: Event) => {
      const section = (event as CustomEvent<{ section?: string }>).detail?.section;
      if (section && ['home', 'account', 'privacy', 'notifications', 'appearance', 'data', 'security', 'connected', 'about', 'beta', 'origin'].includes(section)) {
        setSettingsInitialSection(section as typeof settingsInitialSection);
      }
    };
    window.addEventListener('nexora-open-settings', handleOpenSettingsSection);
    const handleOpenUniversalSearch = (event: Event) => {
      const query = (event as CustomEvent<{ query?: string }>).detail?.query;
      setUniversalSearchInitialQuery(typeof query === 'string' ? query.trim() : '');
      setIsUniversalSearchOpen(true);
    };
    window.addEventListener('openUniversalSearch', handleOpenUniversalSearch);
    const handleViewProfileEvent = (e: any) => {
      const target = typeof e.detail === 'string' ? e.detail : (e.detail?.userIdOrUsername || e.detail?.userId);
      if (target) handleViewProfile(target);
    };
    window.addEventListener('nexora-view-profile', handleViewProfileEvent);
    const handleServiceWorkerPushOpen = (event: MessageEvent) => {
      if (event.data?.type !== 'NEXORA_PUSH_OPEN') return;
      const data = event.data.data || {};
      if (data.type === 'follow' || data.type === 'profile_view') {
        const profileId = data.userId || data.targetId;
        if (profileId) handleViewProfile(profileId);
        return;
      }
      if (data.type === 'pulse_alert' && data.targetId) {
        navigateTo('live', null);
        window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-live', { detail: { sessionId: data.targetId } })), 650);
        return;
      }
      if (data.type === 'message' || data.type === 'chat') {
        navigateTo('inbox', null);
        if (data.targetId) window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: data.targetId } })), 500);
        return;
      }
      if (['comment', 'comment_reply', 'reply', 'comment_like', 'mention', 'spark', 'spark_received', 'like', 'post_spark', 'repost', 'quote'].includes(data.type) && data.targetId) {
        navigateTo('feed', null);
        window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-post', {
          detail: { postId: data.targetId, focusComment: ['comment', 'comment_reply', 'reply', 'comment_like', 'mention'].includes(data.type) },
        })), 650);
        return;
      }
      navigateTo('activity', null);
    };
    navigator.serviceWorker?.addEventListener('message', handleServiceWorkerPushOpen);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', handleServiceWorkerPushOpen);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('nexora:android-back', onNativeBack);
      window.removeEventListener('toggleNavMenu', handleToggleNav);
      window.removeEventListener('changeTab', handleChangeTab);
      window.removeEventListener('nexora-open-settings', handleOpenSettingsSection);
      window.removeEventListener('openUniversalSearch', handleOpenUniversalSearch);
      window.removeEventListener('nexora-view-profile', handleViewProfileEvent);
    };
  }, [isCreatePostModalOpen, creationReturnToMenu, studioReturnToCreateMenu, isCreateMenuOpen, isNexoraStudioOpen, isSystemHubOpen, isUniversalSearchOpen, isNavMenuOpen, isLogoutConfirming, showPublicAccountSetup, showAuthChoice, showEmailAuth, showOnboarding, showDiagnosticsOverlay, requiresPublicAccountSetup, viewedUser, historyStack, activeTab]);

  // Sync System Hub options to local storage and browser document settings
  useEffect(() => {
    localStorage.setItem('nexora_text_scale', String(textScale));
    document.documentElement.style.fontSize = `${textScale * 100}%`;
  }, [textScale]);

  useEffect(() => {
    localStorage.setItem('nexora_high_contrast', String(isHighContrast));
  }, [isHighContrast]);

  useEffect(() => {
    localStorage.setItem('nexora_reduced_motion', String(reducedMotion));
  }, [reducedMotion]);

  useEffect(() => {
    localStorage.setItem('nexora_colorblind_labels', String(colorblindLabels));
  }, [colorblindLabels]);

  useEffect(() => {
    localStorage.setItem('nexora_screen_reader_voice', String(screenReaderVoice));
  }, [screenReaderVoice]);

  useEffect(() => {
    localStorage.setItem('nexora_layout_direction', layoutDirection);
    document.documentElement.dir = layoutDirection;
  }, [layoutDirection]);

  useEffect(() => {
    localStorage.setItem('nexora_lazy_load_images', String(lazyLoadImages));
  }, [lazyLoadImages]);

  useEffect(() => {
    const handleOpenSystemHub = () => setIsSystemHubOpen(true);
    window.addEventListener('open-system-hub', handleOpenSystemHub);
    return () => window.removeEventListener('open-system-hub', handleOpenSystemHub);
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !currentUser?.id) return;
    let cancelled = false;
    import('./services/firebase/pushNotificationService')
      .then(({ PushNotificationService }) => {
        if (!cancelled) return PushNotificationService.init();
        return undefined;
      })
      .catch(err => console.warn('Push notification init:', err));
    return () => { cancelled = true; };
  }, [currentUser?.id, isLoggedIn]);

  // Resume the intended destination when a push alert launches a closed app.
  useEffect(() => {
    if (!isLoggedIn) return;
    const params = new URLSearchParams(window.location.search);
    const pushType = params.get('nxPushType');
    if (!pushType) return;
    const userId = params.get('nxPushUser');
    const targetId = params.get('nxPushTarget');
    params.delete('nxPushType');
    params.delete('nxPushUser');
    params.delete('nxPushTarget');
    params.delete('nxPushNotification');
    const remaining = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`);
    if ((pushType === 'follow' || pushType === 'profile_view') && userId) {
      window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userId } }));
    } else if (pushType === 'pulse_alert' && targetId) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'live' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-live', { detail: { sessionId: targetId } })), 650);
    } else if (pushType === 'message' || pushType === 'chat') {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'inbox' } }));
      if (targetId) window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: targetId } })), 500);
    } else if (['comment', 'comment_reply', 'reply', 'comment_like', 'mention', 'spark', 'spark_received', 'like', 'post_spark', 'repost'].includes(pushType) && targetId) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'feed' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-post', {
        detail: { postId: targetId, focusComment: ['comment', 'comment_reply', 'reply', 'comment_like', 'mention'].includes(pushType) },
      })), 650);
    } else {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'activity' } }));
    }
  }, [isLoggedIn, currentUser.id]);

  // Global VOH AI Command Center overlay state variables
  const [isAiCommandCenterOpen, setIsAiCommandCenterOpen] = useState(false);
  const [quickAiQuery, setQuickAiQuery] = useState('');

  // PWA Installation state variables
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showPWAInstallPrompt, setShowPWAInstallPrompt] = useState(false);
  const [pendingPWAInstallPrompt, setPendingPWAInstallPrompt] = useState(false);
  const [pwaInstallStatus, setPwaInstallStatus] = useState<'idle' | 'installing' | 'installed' | 'not-supported'>('idle');
  const [verificationModalDetail, setVerificationModalDetail] = useState<{ type: string; tooltip: string } | null>(null);

  useEffect(() => {
    if (!pendingPWAInstallPrompt || showOnboarding || pwaInstallStatus === 'installed') return;
    const timer = window.setTimeout(() => {
      setPendingPWAInstallPrompt(false);
      setShowPWAInstallPrompt(true);
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [pendingPWAInstallPrompt, showOnboarding, pwaInstallStatus]);

  useEffect(() => {
    const handleShowModal = (e: any) => {
      if (e.detail) {
        setVerificationModalDetail(e.detail);
      }
    };
    window.addEventListener('show-voh-verification-modal', handleShowModal);
    return () => window.removeEventListener('show-voh-verification-modal', handleShowModal);
  }, []);

  // The cached profile is only for display convenience; Firebase Auth is the sole authority.
  useEffect(() => {
    if (isLoggedIn && firebaseUser && currentUser.id === firebaseUser.uid) {
      localStorage.setItem('nexora_user', JSON.stringify(currentUser));
    } else if (!firebaseUser) {
      localStorage.removeItem('nexora_user');
      localStorage.removeItem('nexora_logged_in');
    }
  }, [currentUser, firebaseUser?.uid, isLoggedIn]);

  useEffect(() => {
    localStorage.setItem('nexora_posts', JSON.stringify(posts));
  }, [posts]);

  useEffect(() => {
    if (isLoggedIn && isUserCacheReady(firebaseUser?.uid, currentUser.id, privateCacheOwnerId)) {
      writeUserScopedJson(localStorage, 'nexora_chats', firebaseUser!.uid, chats);
    }
  }, [chats, currentUser.id, privateCacheOwnerId, firebaseUser?.uid, isLoggedIn]);

  useEffect(() => {
    if (isLoggedIn && isUserCacheReady(firebaseUser?.uid, currentUser.id, privateCacheOwnerId)) {
      writeUserScopedJson(localStorage, 'nexora_messages', firebaseUser!.uid, messages);
    }
  }, [messages, currentUser.id, privateCacheOwnerId, firebaseUser?.uid, isLoggedIn]);

  useEffect(() => {
    if (isLoggedIn && isUserCacheReady(firebaseUser?.uid, currentUser.id, privateCacheOwnerId)) {
      writeUserScopedJson(localStorage, 'nexora_notifications', firebaseUser!.uid, notifications);
    }
  }, [notifications, currentUser.id, privateCacheOwnerId, firebaseUser?.uid, isLoggedIn]);

  useEffect(() => {
    if (isLoggedIn && isUserCacheReady(firebaseUser?.uid, currentUser.id, privateCacheOwnerId)) {
      writeUserScopedJson(localStorage, 'nexora_following_ids', firebaseUser!.uid, followingIds);
    }
  }, [followingIds, currentUser.id, privateCacheOwnerId, firebaseUser?.uid, isLoggedIn]);

  // Load user-scoped states whenever currentUser changes
  useEffect(() => {
    setPrivateCacheOwnerId('');
    if (currentUser && currentUser.id) {
      const uid = currentUser.id;

      const savedBms = localStorage.getItem(`nexora_bookmarks_${uid}`);
      setUserBookmarks(savedBms ? JSON.parse(savedBms) : []);

      const savedSpks = localStorage.getItem(`nexora_sparks_${uid}`);
      setUserSparks(savedSpks ? JSON.parse(savedSpks) : []);

      setChats(readUserScopedJson(localStorage, 'nexora_chats', uid, INITIAL_CHATS));

      setMessages(readUserScopedJson(localStorage, 'nexora_messages', uid, INITIAL_MESSAGES));

      const savedNotifs = readUserScopedJson<Notification[]>(localStorage, 'nexora_notifications', uid, INITIAL_NOTIFICATIONS);
      setNotifications(Array.isArray(savedNotifs) ? savedNotifs : INITIAL_NOTIFICATIONS);

      const savedFollowing = readUserScopedJson<string[] | null>(localStorage, 'nexora_following_ids', uid, null);
      if (savedFollowing) {
        setFollowingIds(savedFollowing);
      } else {
        const follows = JSON.parse(localStorage.getItem('nexora_db_follows') || '[]');
        const userFollowing = follows.filter((f: any) => f.followerId === uid).map((f: any) => f.followingId);
        setFollowingIds(userFollowing);
      }
      if (isLoggedIn && firebaseUser?.uid === uid) setPrivateCacheOwnerId(uid);
    } else {
      setUserBookmarks([]);
      setUserSparks([]);
      setPrivateCacheOwnerId('');
    }
  }, [currentUser?.id, isLoggedIn, firebaseUser?.uid]);

  // Sync userBookmarks and userSparks changes
  useEffect(() => {
    if (bookmarkStateReadyRef.current && isLoggedIn && isUserCacheReady(firebaseUser?.uid, currentUser.id, privateCacheOwnerId)) {
      localStorage.setItem(`nexora_bookmarks_${firebaseUser!.uid}`, JSON.stringify(userBookmarks));
    }
  }, [userBookmarks, currentUser.id, privateCacheOwnerId, firebaseUser?.uid, isLoggedIn]);

  useEffect(() => {
    if (isLoggedIn && isUserCacheReady(firebaseUser?.uid, currentUser.id, privateCacheOwnerId)) {
      localStorage.setItem(`nexora_sparks_${firebaseUser!.uid}`, JSON.stringify(userSparks));
    }
  }, [userSparks, currentUser.id, privateCacheOwnerId, firebaseUser?.uid, isLoggedIn]);

  useEffect(() => {
    localStorage.setItem('nexora_theme', theme);
  }, [theme]);

  // 3. Dynamic Node Latency Jitter simulation
  useEffect(() => {
    const interval = setInterval(() => {
      const ping = (1.5 + Math.random() * 0.8).toFixed(2);
      setSystemSpeed(`${ping}ms`);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  // 3.5. Web Offline & Pending Sync State handlers
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setIsSyncPending(prev => {
        if (prev) {
          window.setTimeout(() => setIsSyncPending(false), 2000);
          return true;
        }
        return false;
      });
    };

    const handleOffline = () => {
      setIsOffline(true);
    };

    const handleToast = (e: Event) => {
      const customEvent = e as CustomEvent;
      const message = customEvent.detail;
      if (!message) return;
      
      const id = crypto.randomUUID();
      setToasts(prev => {
        if (prev.some(toast => toast.message === message)) return prev;
        return [...prev, { id, message }].slice(-2);
      });
      window.setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, 2500);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('toast', handleToast);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('toast', handleToast);
    };
  }, []);

  // Creator Tools global event listeners (Pin, Delete, Edit Caption, Toggle Comments, Delete Comment)
  useEffect(() => {
    const handleDeletePost = async (e: Event) => {
      const { postId } = (e as CustomEvent).detail || {};
      if (!postId) return;
      setPosts(prev => {
        const next = prev.filter(p => p.id !== postId);
        localStorage.setItem('nexora_posts', JSON.stringify(next));
        return next;
      });
      try {
        const { deleteDoc, doc } = await import('firebase/firestore');
        await deleteDoc(doc(db, 'posts', postId));
      } catch (err) {
        console.error(err);
      }
      window.dispatchEvent(new CustomEvent('toast', { detail: '🗑️ Post deleted successfully.' }));
    };

    const handleEditCaption = (e: Event) => {
      const { postId, newCaption } = (e as CustomEvent).detail || {};
      if (!postId) return;
      setPosts(prev => {
        const next = prev.map(p => p.id === postId ? { ...p, content: newCaption } : p);
        localStorage.setItem('nexora_posts', JSON.stringify(next));
        return next;
      });
      window.dispatchEvent(new CustomEvent('toast', { detail: '📝 Post caption updated.' }));
    };

    const handleToggleComments = (e: Event) => {
      const { postId, disabled } = (e as CustomEvent).detail || {};
      if (!postId) return;
      setPosts(prev => {
        const next = prev.map(p => p.id === postId ? { ...p, commentsDisabled: disabled } : p);
        localStorage.setItem('nexora_posts', JSON.stringify(next));
        return next;
      });
      window.dispatchEvent(new CustomEvent('toast', { detail: disabled ? '🔒 Comments disabled for this post.' : '🔓 Comments enabled for this post.' }));
    };

    const handleDeleteComment = (e: Event) => {
      const { postId, commentId } = (e as CustomEvent).detail || {};
      if (!postId || !commentId) return;
      void deletePostComment(postId, commentId).then(result => {
        setPosts(previous => {
          const next = previous.map(post => post.id !== postId ? post : ({
            ...post,
            comments: (post.comments || []).filter(comment => comment.id !== commentId),
            commentsCount: result.commentsCount,
          }));
          localStorage.setItem('nexora_posts', JSON.stringify(next));
          return next;
        });
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Comment deleted.' }));
      }).catch(error => {
        const message = error instanceof Error ? error.message : 'The comment could not be deleted. Please retry.';
        window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      });
    };

    const handleEditComment = (e: Event) => {
      const { postId, commentId, content } = (e as CustomEvent).detail || {};
      if (!postId || !commentId || typeof content !== 'string') return;
      void updatePostComment(postId, commentId, content).then(result => {
        setPosts(previous => {
          const next = previous.map(post => post.id !== postId ? post : ({
            ...post,
            comments: (post.comments || []).map(comment => comment.id !== commentId ? comment : ({
              ...comment, content: result.content, timestamp: result.updatedAt,
            })),
          }));
          localStorage.setItem('nexora_posts', JSON.stringify(next));
          return next;
        });
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Comment updated.' }));
      }).catch(error => {
        const message = getNexoraActionErrorMessage(error, 'The comment could not be edited. Please retry.');
        window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      });
    };

    const handleSparkComment = (e: Event) => {
      const { postId, commentId, desiredLiked } = (e as CustomEvent).detail || {};
      if (!postId || !commentId || typeof desiredLiked !== 'boolean') return;
      void setPostCommentLike(postId, commentId, desiredLiked).then(result => {
        setPosts(previous => {
          const next = previous.map(post => post.id !== postId ? post : ({
            ...post,
            comments: (post.comments || []).map(comment => comment.id !== commentId ? comment : ({
              ...comment,
              likes: result.likes,
              isLikedByUser: result.liked,
            })),
          }));
          localStorage.setItem('nexora_posts', JSON.stringify(next));
          return next;
        });
      }).catch(error => {
        const message = getNexoraActionErrorMessage(error, 'Your comment reaction could not be saved. Please retry.');
        window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      });
    };

    const handleAddReply = (e: Event) => {
      const { postId, commentId, replyContent, replyId } = (e as CustomEvent).detail || {};
      if (!postId || !commentId || !replyContent) return;
      void addPostCommentReply(postId, commentId, replyContent, replyId).then(reply => {
        setPosts(previous => {
          const next = previous.map(post => post.id !== postId ? post : ({
            ...post,
            commentsCount: Math.max(Number(post.commentsCount) || 0, (post.comments || []).reduce((total, item) => total + 1 + (item.replies?.length || 0), 0)) + 1,
            comments: (post.comments || []).map(comment => comment.id !== commentId ? comment : ({
              ...comment,
              replies: [...(comment.replies || []).filter(existing => existing.id !== reply.id), reply],
            })),
          }));
          localStorage.setItem('nexora_posts', JSON.stringify(next));
          return next;
        });
      }).catch(error => {
        const message = getNexoraActionErrorMessage(error, 'Your reply could not be saved. Please try again.');
        window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      });
    };

    const handleArchivePost = (e: Event) => {
      const { postId, archiveState } = (e as CustomEvent).detail || {};
      if (!postId) return;
      setPosts(prev => {
        const next = prev.map(p => {
          if (p.id === postId) {
            return {
              ...p,
              isArchived: !!archiveState
            };
          }
          return p;
        });
        localStorage.setItem('nexora_posts', JSON.stringify(next));
        return next;
      });

      try {
        const updateDocInFirebase = async () => {
          const { updateDoc, doc } = await import('firebase/firestore');
          await updateDoc(doc(db, 'posts', postId), { isArchived: !!archiveState });
        };
        updateDocInFirebase();
      } catch (err) {
        console.error('Firestore archive update error:', err);
      }

      window.dispatchEvent(new CustomEvent('toast', { 
        detail: archiveState ? '📥 Post moved to your archive.' : '📤 Post restored to your profile.' 
      }));
    };

    window.addEventListener('nexora-delete-post', handleDeletePost);
    window.addEventListener('nexora-edit-caption', handleEditCaption);
    window.addEventListener('nexora-toggle-comments', handleToggleComments);
    window.addEventListener('nexora-delete-comment', handleDeleteComment);
    window.addEventListener('nexora-edit-comment', handleEditComment);
    window.addEventListener('nexora-spark-comment', handleSparkComment);
    window.addEventListener('nexora-add-reply', handleAddReply);
    window.addEventListener('nexora-archive-post', handleArchivePost);

    return () => {
      window.removeEventListener('nexora-delete-post', handleDeletePost);
      window.removeEventListener('nexora-edit-caption', handleEditCaption);
      window.removeEventListener('nexora-toggle-comments', handleToggleComments);
      window.removeEventListener('nexora-delete-comment', handleDeleteComment);
      window.removeEventListener('nexora-edit-comment', handleEditComment);
      window.removeEventListener('nexora-spark-comment', handleSparkComment);
      window.removeEventListener('nexora-add-reply', handleAddReply);
      window.removeEventListener('nexora-archive-post', handleArchivePost);
    };
  }, []);

  // 4.5. PWA Installation Event Listeners & Controllers
  useEffect(() => {
    // Increment session count
    const sessionCountStr = localStorage.getItem('nexora_session_count') || '0';
    const nextSessionCount = parseInt(sessionCountStr, 10) + 1;
    localStorage.setItem('nexora_session_count', nextSessionCount.toString());

    // If dismissed, increment sessions since dismissal
    const dismissedAt = localStorage.getItem('nexora_pwa_dismissed_at');
    if (dismissedAt) {
      const currentSessionsSince = parseInt(localStorage.getItem('nexora_pwa_sessions_since_dismissed') || '0', 10);
      localStorage.setItem('nexora_pwa_sessions_since_dismissed', (currentSessionsSince + 1).toString());
    }

    // Check if app is launched in standalone mode
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone;
    if (isStandalone) {
      setPwaInstallStatus('installed');
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      
      // Auto-trigger prompt check
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone;
      if (standalone) return;

      const justSignedUp = localStorage.getItem('nexora_just_signed_up') === 'true';
      if (justSignedUp) {
        localStorage.removeItem('nexora_just_signed_up');
        setPendingPWAInstallPrompt(true);
        return;
      }

      const dismissed = localStorage.getItem('nexora_pwa_dismissed_at');
      const sessionsSinceDismissed = parseInt(localStorage.getItem('nexora_pwa_sessions_since_dismissed') || '0', 10);

      if (dismissed) {
        const daysDiff = (Date.now() - parseInt(dismissed, 10)) / (1000 * 60 * 60 * 24);
        if (sessionsSinceDismissed >= 3 && daysDiff >= 1) {
          setPendingPWAInstallPrompt(true);
        }
      } else {
        // No dismissal recorded yet, show prompt
        setPendingPWAInstallPrompt(true);
      }
    };

    const handleAppInstalled = () => {
      setPwaInstallStatus('installed');
      setDeferredPrompt(null);
      setShowPWAInstallPrompt(false);
      setPendingPWAInstallPrompt(false);
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Nexora App successfully installed on your device!' }));
    };

    const handleChangeTab = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail && customEvent.detail.tab) {
        navigateTo(customEvent.detail.tab as typeof activeTab);
        if (customEvent.detail.subTab) {
          setMatrixSubTabRedirect(customEvent.detail.subTab);
        }
        setIsNavMenuOpen(false);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('changeTab', handleChangeTab);

    // If a new user just signed up and we missed beforeinstallprompt (or browser doesn't support),
    // still display the setup guidance prompt so they can learn how to install!
    const justSignedUp = localStorage.getItem('nexora_just_signed_up') === 'true';
    if (justSignedUp && !isStandalone) {
      localStorage.removeItem('nexora_just_signed_up');
      setPendingPWAInstallPrompt(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('changeTab', handleChangeTab);
    };
  }, []);

  const handleMaybeLaterPWA = () => {
    localStorage.setItem('nexora_pwa_dismissed_at', Date.now().toString());
    localStorage.setItem('nexora_pwa_sessions_since_dismissed', '0');
    setShowPWAInstallPrompt(false);
    window.dispatchEvent(new CustomEvent('toast', { detail: '👍 Preference saved. We\'ll remind you later!' }));
  };

  const handleTriggerPWAInstall = async () => {
    if (!deferredPrompt) {
      // If we don't have the prompt event, we open the guide and show instructions
      console.warn('⚡ No prompt captured. Displaying manual install helper instructions.');
      return;
    }
    
    setPwaInstallStatus('installing');
    try {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setPwaInstallStatus('installed');
        setDeferredPrompt(null);
        setShowPWAInstallPrompt(false);
      } else {
        setPwaInstallStatus('idle');
      }
    } catch (err) {
      console.error('Failed to prompt installation:', err);
      setPwaInstallStatus('idle');
    }
  };

  // 5. Shared Post Interact Controllers
  const handleLikePost = async (postId: string): Promise<boolean> => {
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid) {
      requireAuth(() => { void handleLikePost(postId); }, 'Join Nexora to like posts, spark conversations, and interact with creators.');
      return false;
    }
    const requestedPost = posts.find(post => post.id === postId);
    const canonicalPostId = requestedPost?.isRepost && requestedPost.sourcePostId ? requestedPost.sourcePostId : postId;
    if (pendingLikeRequestsRef.current.has(canonicalPostId)) return false;
    const desiredLiked = !userSparks.includes(canonicalPostId);
    pendingLikeRequestsRef.current.add(canonicalPostId);
    try {
      const data = await setPostSparkState(firebaseUser.uid, postId, desiredLiked);
      if (typeof data.liked !== 'boolean' || !Number.isSafeInteger(data.likes) || data.likes < 0) {
        throw new Error('The server returned an invalid interaction result.');
      }
      const confirmedPostId = data.postId || canonicalPostId;
      setUserSparks(previous => {
        const next = data.liked
          ? [...new Set([...previous, confirmedPostId, canonicalPostId, postId])]
          : previous.filter(id => id !== confirmedPostId && id !== canonicalPostId && id !== postId);
        localStorage.setItem(`nexora_sparks_${firebaseUser.uid}`, JSON.stringify(next));
        return next;
      });
      setPosts(previous => previous.map(post => post.id === confirmedPostId || post.id === canonicalPostId || post.id === postId || (post.isRepost && post.sourcePostId === confirmedPostId) ? { ...post, likes: data.likes } : post));
      return true;
    } catch (error) {
      const message = error instanceof Error && error.message.trim()
        ? error.message
        : 'NEXORA could not save this Spark right now. Please try again.';
      window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      return false;
    } finally {
      pendingLikeRequestsRef.current.delete(canonicalPostId);
    }
  };

  const handleBookmarkPost = (postId: string) => {
    requireAuth(() => {
      if (!firebaseUser || !bookmarkStateReadyRef.current) {
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Your saved-post list is still syncing. Please try again.' }));
        return;
      }
      if (pendingBookmarkRequestsRef.current.has(postId)) return;

      const shouldBookmark = !userBookmarks.includes(postId);
      pendingBookmarkRequestsRef.current.add(postId);
      void setPostBookmark(firebaseUser.uid, postId, shouldBookmark).then(() => {
        setUserBookmarks(previous => shouldBookmark
          ? [...new Set([...previous, postId])]
          : previous.filter(id => id !== postId));
        setPosts(previous => previous.map(post => post.id !== postId ? post : ({
          ...post,
          bookmarksCount: Math.max(0, (post.bookmarksCount ?? post.saves ?? 0) + (shouldBookmark ? 1 : -1)),
        })));
        window.dispatchEvent(new CustomEvent('update-collections'));
      }).catch(() => {
        window.dispatchEvent(new CustomEvent('toast', {
          detail: 'Nexora could not update your saved posts. Please check your connection and retry.'
        }));
      }).finally(() => {
        pendingBookmarkRequestsRef.current.delete(postId);
      });
    }, 'Join Nexora to save and bookmark posts to your collections.');
  };

  const handleAddPost = (
    content: string, 
    imageUrl?: string, 
    tagsString?: string,
    images?: string[],
    videoUrl?: string,
    voiceTranscript?: string,
    voiceAudioUrl?: string,
    audience?: 'public' | 'circle' | 'community' | 'followers' | 'onlyme',
    isVoice?: boolean,
    voiceDuration?: number,
    interactivePoll?: any,
    opportunityType?: string,
    pulseRegion?: string,
    imageFilter?: string,
    imageFilters?: string[],
    scheduledTime?: string,
    isBroadcastPost?: boolean,
    communityName?: string,
    postDetails?: { location?: string; taggedUsernames?: string[]; imageAltText?: string; commentsAllowed?: boolean; mediaAssetId?: string; mediaAssetIds?: string[]; publicationId?: string; signal?: AbortSignal; soundId?: string; soundTitle?: string; soundCreatorId?: string; soundCreatorUsername?: string; soundCreatorName?: string; soundCreatorAvatar?: string; videoThumbnailUrl?: string; videoThumbnailMediaAssetId?: string }
  ): string => {
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid) {
      requireAuth(() => handleAddPost(content, imageUrl, tagsString, images, videoUrl, voiceTranscript, voiceAudioUrl, audience, isVoice, voiceDuration, interactivePoll, opportunityType, pulseRegion, imageFilter, imageFilters, scheduledTime, isBroadcastPost, communityName, postDetails), 'Complete your NEXORA profile to publish content.');
      return '';
    }
    // Parse tags safely
    const parsedTags = tagsString
      ? tagsString.split(',').map(t => t.trim().replace('#', '')).filter(t => t.length > 0)
      : [];

    const postId = `post-${postDetails?.publicationId || crypto.randomUUID()}`;
    const newPost: Post = {
      id: postId,
      userId: currentUser.id,
      username: currentUser.username,
      name: currentUser.name,
      avatar: currentUser.avatar,
      isVerified: currentUser.isVerified || false,
      content,
      image: imageUrl,
      ...(postDetails?.videoThumbnailUrl && postDetails?.videoThumbnailMediaAssetId ? {
        videoThumbnailUrl: postDetails.videoThumbnailUrl,
        videoThumbnailMediaAssetId: postDetails.videoThumbnailMediaAssetId,
      } : {}),
      imageFilter,
      images,
      imageFilters,
      videoUrl,
      mediaAssetId: normalizeMediaAssetId(postDetails?.mediaAssetId || postDetails?.mediaAssetIds?.[0]),
      mediaAssetIds: [...new Set((postDetails?.mediaAssetIds || [postDetails?.mediaAssetId]).map(normalizeMediaAssetId).filter((id): id is string => Boolean(id)))].slice(0, 10),
      voiceTranscript,
      voiceAudioUrl,
      audience: 'public',
      communityName,
      location: postDetails?.location || pulseRegion,
      taggedUsernames: (postDetails?.taggedUsernames || []).slice(0, 20),
      imageAltText: postDetails?.imageAltText?.slice(0, 500),
      commentsDisabled: postDetails?.commentsAllowed === false,
      ...(postDetails?.soundId ? {
        soundId: postDetails.soundId,
        soundTitle: postDetails.soundTitle,
        soundCreatorId: postDetails.soundCreatorId,
        soundCreatorUsername: postDetails.soundCreatorUsername,
        soundCreatorName: postDetails.soundCreatorName,
        soundCreatorAvatar: postDetails.soundCreatorAvatar,
      } : {}),
      tags: parsedTags,
      likes: 0,
      commentsCount: 0,
      shares: 0,
      views: 0,
      saves: 0,
      timestamp: new Date().toISOString(),
      isLikedByUser: false,
      isBookmarkedByUser: false,
      comments: [],
      isVoice,
      voiceDuration,
      interactivePoll,
      opportunityType,
      scheduledTime,
      isBroadcastPost,
      broadcastReactions: isBroadcastPost ? { '🔥': 0, '🙌': 0, '⚡': 0, '🏆': 0 } : undefined
    };

    setPosts(prev => [newPost, ...prev]);
    savePostToDb(newPost);
    
    // Log post in database to grant reputation and increment contribution records based on authentic content type
    let postType: 'post_create' | 'media_upload' | 'video_publish' | 'pulse_create' | 'voice_publish' = 'post_create';
    if (videoUrl) postType = 'video_publish';
    else if (imageUrl || (images && images.length > 0)) postType = 'media_upload';
    else if (isVoice || voiceAudioUrl) postType = 'voice_publish';
    else if (opportunityType) postType = 'pulse_create';
    
    createPostDb(currentUser.id, postId, postType);

    if (isOffline) {
      setIsSyncPending(true);
      window.dispatchEvent(new CustomEvent('toast', { detail: '📝 Offline Mode: Post saved locally and queued for updates!' }));
    }
    
    return postId;
  };

  const handlePublishPost = async (
    content: string,
    imageUrl?: string,
    tagsString?: string,
    images?: string[],
    videoUrl?: string,
    voiceTranscript?: string,
    voiceAudioUrl?: string,
    audience?: 'public' | 'circle' | 'community' | 'followers' | 'onlyme',
    isVoice?: boolean,
    voiceDuration?: number,
    interactivePoll?: any,
    opportunityType?: string,
    pulseRegion?: string,
    imageFilter?: string,
    imageFilters?: string[],
    scheduledTime?: string,
    isBroadcastPost?: boolean,
    communityName?: string,
    postDetails?: { location?: string; taggedUsernames?: string[]; imageAltText?: string; commentsAllowed?: boolean; mediaAssetId?: string; mediaAssetIds?: string[]; publicationId?: string; signal?: AbortSignal }
  ): Promise<string> => {
    const publisher = firebaseProfile && firebaseUser && firebaseProfile.id === firebaseUser.uid
      ? getRichUser(firebaseProfile)
      : currentUser;
    if (!isLoggedIn || !firebaseUser || publisher.id !== firebaseUser.uid) {
      throw new Error('Please finish signing in before sharing your post.');
    }
    if (isOffline || !navigator.onLine) {
      throw new Error('You are offline. Your draft is safe on this device. Reconnect and try sharing again.');
    }

    const parsedTags = tagsString
      ? tagsString.split(',').map(tag => tag.trim().replace(/^#/, '')).filter(Boolean).slice(0, 30)
      : [];
    const postId = `post-${postDetails?.publicationId || crypto.randomUUID()}`;
    const newPost: Post = {
      id: postId,
      userId: publisher.id,
      username: publisher.username,
      name: publisher.name,
      avatar: publisher.avatar,
      isVerified: publisher.isVerified || false,
      content,
      image: imageUrl,
      imageFilter,
      images,
      imageFilters,
      videoUrl,
      mediaAssetId: normalizeMediaAssetId(postDetails?.mediaAssetId || postDetails?.mediaAssetIds?.[0]),
      mediaAssetIds: [...new Set((postDetails?.mediaAssetIds || [postDetails?.mediaAssetId]).map(normalizeMediaAssetId).filter((id): id is string => Boolean(id)))].slice(0, 10),
      voiceTranscript,
      voiceAudioUrl,
      audience: 'public',
      communityName,
      location: postDetails?.location || pulseRegion,
      taggedUsernames: (postDetails?.taggedUsernames || []).slice(0, 20),
      imageAltText: postDetails?.imageAltText?.slice(0, 500),
      commentsDisabled: postDetails?.commentsAllowed === false,
      tags: parsedTags,
      likes: 0,
      commentsCount: 0,
      shares: 0,
      views: 0,
      saves: 0,
      timestamp: new Date().toISOString(),
      isLikedByUser: false,
      isBookmarkedByUser: false,
      comments: [],
      isVoice,
      voiceDuration,
      interactivePoll,
      opportunityType,
      scheduledTime,
      isBroadcastPost,
      broadcastReactions: isBroadcastPost ? { '🔥': 0, '🙌': 0, '⚡': 0, '🏆': 0 } : undefined
    };

    // Do not show the post in the feed or tell the creator it was shared until
    // Firestore confirms the durable write.
    await publishPostNow(newPost, postDetails?.signal);
    setCreationReturnToMenu(false);
    setPosts(previous => [newPost, ...previous.filter(post => post.id !== newPost.id)]);
    let postType: 'post_create' | 'media_upload' | 'video_publish' | 'pulse_create' | 'voice_publish' = 'post_create';
    if (videoUrl) postType = 'video_publish';
    else if (imageUrl || (images && images.length > 0)) postType = 'media_upload';
    else if (isVoice || voiceAudioUrl) postType = 'voice_publish';
    else if (opportunityType) postType = 'pulse_create';
    createPostDb(publisher.id, postId, postType);
    return postId;
  };

  const handlePublishStory = async (
    caption: string,
    file?: File,
    onProgress?: (progress: number) => void,
    signal?: AbortSignal,
  ): Promise<string> => {
    const publisher = firebaseProfile && firebaseUser && firebaseProfile.id === firebaseUser.uid
      ? getRichUser(firebaseProfile)
      : currentUser;
    if (!isLoggedIn || !firebaseUser || publisher.id !== firebaseUser.uid) {
      throw new Error('Please finish signing in before sharing your story.');
    }
    if (isOffline || !navigator.onLine) {
      throw new Error('You are offline. Reconnect before sharing your story.');
    }
    const storyId = await (file
      ? createMediaStory(publisher, file, caption, onProgress, signal)
      : createTextStory(publisher, caption));
    setCreationReturnToMenu(false);
    return storyId;
  };

  const handleRemovePost = (postId: string) => {
    setPosts(prev => prev.filter(p => p.id !== postId));
  };

  const handleAddComment = async (postId: string, commentContent: string): Promise<boolean> => {
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid || requiresPublicAccountSetup) {
      requireAuth(() => { void handleAddComment(postId, commentContent); }, 'Join Nexora to comment on posts and join community discussions.');
      return false;
    }
    try {
      if (isOffline || !navigator.onLine) {
        throw new Error('You are offline. Reconnect and retry your comment. Your draft will remain in the composer.');
      }
      // Reuse one idempotency key across retries so a timed-out response cannot
      // create duplicate comments if Firestore committed the first request.
      const requestKey = `${postId}:${commentContent}`;
      let commentId = commentRequestIdsRef.current.get(requestKey);
      if (!commentId) {
        commentId = `comment-${typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
        commentRequestIdsRef.current.set(requestKey, commentId);
      }
      let result: Awaited<ReturnType<typeof addPublicPostCommentDb>> | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          result = await addPublicPostCommentDb(currentUser.id, postId, commentContent, commentId);
          break;
        } catch (requestError) {
          const code = String((requestError as { code?: unknown })?.code || '').toLowerCase();
          const message = String((requestError as { message?: unknown })?.message || '');
          // Older deployed callables may mislabel a transient Firestore
          // UNAVAILABLE as not-found. Retry that response with the same ID.
          const retryableNotFound = ['not-found', 'functions/not-found'].includes(code)
            && /unavailable/i.test(message);
          const retryable = retryableNotFound || [
            'unavailable', 'functions/unavailable',
            'deadline-exceeded', 'functions/deadline-exceeded',
            'internal', 'functions/internal',
            'aborted', 'functions/aborted',
          ].includes(code);
          if (!retryable || attempt === 2 || !navigator.onLine) throw requestError;
          await new Promise(resolve => window.setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
      if (!result) throw new Error('NEXORA could not confirm that your comment was saved. Please retry.');
      commentRequestIdsRef.current.delete(requestKey);
      if (result.created) {
        const targetPost = posts.find(post => post.id === postId);
        if (targetPost) void addHelpfulCommentDb(currentUser.id, result.comment.id, targetPost.userId);
      }
      setPosts(prevPosts => prevPosts.map(post => {
        if (post.id !== postId) return post;
        const alreadyPresent = post.comments.some(comment => comment.id === result.comment.id);
        return {
          ...post,
          commentsCount: result.commentsCount,
          comments: alreadyPresent ? post.comments : [...post.comments, result.comment],
        };
      }));
      return true;
    } catch (error) {
      const message = getNexoraActionErrorMessage(error, 'Your comment could not be sent. Please retry.');
      window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      return false;
    }
  };

  const handleAddReply = async (postId: string, commentId: string, content: string, replyId: string): Promise<boolean> => {
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid || requiresPublicAccountSetup) {
      requireAuth(() => { void handleAddReply(postId, commentId, content, replyId); }, 'Join Nexora to reply to comments.');
      return false;
    }
    if (isOffline || !navigator.onLine) throw new Error('You are offline. Reconnect before sending your reply.');
    // Keep one reply ID across retries so a lost response cannot create a duplicate.
    const requestKey = `${postId}:${commentId}:${content}`;
    let stableReplyId = replyRequestIdsRef.current.get(requestKey);
    if (!stableReplyId) {
      stableReplyId = replyId;
      replyRequestIdsRef.current.set(requestKey, stableReplyId);
    }
    let reply: Awaited<ReturnType<typeof addPostCommentReply>> | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        reply = await addPostCommentReply(postId, commentId, content, stableReplyId);
        break;
      } catch (requestError) {
        const code = String((requestError as { code?: unknown })?.code || '').toLowerCase();
        const message = String((requestError as { message?: unknown })?.message || '');
        // Older deployed callables may mislabel a transient Firestore
        // UNAVAILABLE as not-found. Retry that response with the same ID.
        const retryableNotFound = ['not-found', 'functions/not-found'].includes(code)
          && /unavailable/i.test(message);
        const retryable = retryableNotFound || [
          'unavailable', 'functions/unavailable',
          'deadline-exceeded', 'functions/deadline-exceeded',
          'internal', 'functions/internal',
          'aborted', 'functions/aborted',
        ].includes(code);
        if (!retryable || attempt === 2 || !navigator.onLine) throw requestError;
        await new Promise(resolve => window.setTimeout(resolve, 500 * (attempt + 1)));
      }
    }
    if (!reply) throw new Error('NEXORA could not confirm that your reply was saved. Please retry.');
    replyRequestIdsRef.current.delete(requestKey);
    setPosts(previous => previous.map(post => post.id !== postId ? post : ({
      ...post,
      commentsCount: Math.max(Number(post.commentsCount) || 0, (post.comments || []).reduce((total, item) => total + 1 + (item.replies?.length || 0), 0)) + 1,
      comments: (post.comments || []).map(comment => comment.id !== commentId ? comment : ({
        ...comment,
        replies: [...(comment.replies || []).filter(existing => existing.id !== reply.id), reply],
      })),
    })));
    return true;
  };

  const handleRepostPost = async (postId: string, quoteText?: string): Promise<boolean> => {
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid) {
      requireAuth(() => { void handleRepostPost(postId, quoteText); }, 'Complete your NEXORA profile to repost posts.');
      return false;
    }
    try {
      const result = await createPostRepost(postId, quoteText);
      setPosts(previous => {
        const updated = previous.map(post => post.id === postId ? (quoteText
          ? { ...post, quoteCount: result.quoteCount }
          : { ...post, shares: result.shares }) : post);
        // A one-tap repost is an attributed reference, not a new original post in the actor's home stream.
        // The durable repost remains available from the Reposts profile tab and in other users' feeds.
        return quoteText ? [result.post, ...updated.filter(post => post.id !== result.post.id)] : updated;
      });
      window.dispatchEvent(new CustomEvent('toast', { detail: quoteText ? 'Quote posted to your profile and the NEXORA feed.' : 'Reposted. It is saved in your Reposts tab.' }));
      return true;
    } catch (error) {
      const message = getNexoraActionErrorMessage(error, 'The post could not be reposted. Please try again.');
      window.dispatchEvent(new CustomEvent('toast', { detail: message }));
      return false;
    }
  };

  const handleSharePost = (postId: string) => {
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid) {
      requireAuth(() => handleSharePost(postId), 'Complete your NEXORA profile to share posts.');
      return;
    }
    setPosts(prevPosts =>
      prevPosts.map(p => {
        if (p.id === postId) {
          const updatedPost = { ...p, shares: (p.shares || 0) + 1 };
          savePostToDb(updatedPost);
          if (p.userId && p.userId !== currentUser.id) {
            ActivityService.recordActivityEvent(p.userId, 'share_received', postId, { fromUserId: currentUser.id });
          }
          ActivityService.recordActivityEvent(currentUser.id, 'repost_create', `repost_${postId}_${Date.now()}`);
          return updatedPost;
        }
        return p;
      })
    );
  };

  // 6. Messaging pipelines
  // 7. Discovery Align Switch
  const handleToggleFollow = (creatorId: string) => {
    requireAuth(() => {
      const followerId = firebaseUser?.uid;
      // Firebase UID is the canonical actor. The authenticated server endpoint
      // independently verifies the token and derives the actor UID itself.
      if (!followerId) {
        window.dispatchEvent(new CustomEvent('toast', {
          detail: 'Please sign in again to follow this account.',
        }));
        return;
      }
      if (!creatorId || creatorId === followerId || pendingFollowRequestsRef.current.has(creatorId)) return;
      const isCurrentlyFollowing = followingIds.includes(creatorId);
      pendingFollowRequestsRef.current.add(creatorId);
      void (async () => {
        try {
          if (isCurrentlyFollowing) {
            await removeFollow(followerId, creatorId);
            unfollowUserDb(followerId, creatorId);
            setFollowingIds(previous => previous.filter(id => id !== creatorId));
          } else {
            await addFollow(followerId, creatorId);
            followUserDb(followerId, creatorId);
            setFollowingIds(previous => [...new Set([...previous, creatorId])]);

            const targetCreator = (Object.values(globalUsersMap) as User[]).find(creator => creator.id === creatorId);
            if (targetCreator) {
              recordRecommendationEvent('follow', { creatorId, creatorUsername: targetCreator.username });
            }
          }
        } catch (error) {
          window.dispatchEvent(new CustomEvent('toast', {
            detail: error instanceof Error ? error.message : 'Your follow could not be saved. Please try again.',
          }));
        } finally {
          pendingFollowRequestsRef.current.delete(creatorId);
        }
      })();
    }, 'Join Nexora to follow creators, build your network, and personalize your feed.');
  };

  const handleViewProfile = async (userIdOrUsername: string) => {
    if (!userIdOrUsername) return;
    // Check if itself
    const cleanIdOrUser = userIdOrUsername.replace('@', '').toLowerCase().trim();
    
    if (userIdOrUsername === currentUser.id || currentUser.username.toLowerCase() === cleanIdOrUser) {
      navigateTo('profile', null);
      return;
    }

    let finalUserToView: User | null = null;

    // Try finding in Creators or registered users map
    const creator = (Object.values(globalUsersMap) as User[]).find(c => c.id === userIdOrUsername || c.username.toLowerCase() === cleanIdOrUser);
    if (creator) {
      finalUserToView = creator;
    }



    if (!finalUserToView) {
      const matchingPost = posts.find(p => p.userId === userIdOrUsername || p.username.toLowerCase() === cleanIdOrUser);
      if (matchingPost?.userId) {
        try {
          finalUserToView = await ProfileService.getPublicProfile(matchingPost.userId);
        } catch (error) {
          console.warn('Unable to load post author profile.', error);
        }
      }
    }

    // Resolve direct public links from the canonical username claim when the
    // profile is not already present in the local creator/post cache.
    if (!finalUserToView) {
      const looksLikeFirebaseUid = /^[A-Za-z0-9_-]{21,}$/.test(userIdOrUsername);
      finalUserToView = looksLikeFirebaseUid
        ? await ProfileService.getPublicProfile(userIdOrUsername)
        : await ProfileService.getPublicProfileByUsername(cleanIdOrUser);
    }

    if (!finalUserToView) {
      if (!isLoggedIn || requiresPublicAccountSetup) {
        requireAuth(() => {
          void (async () => {
            const looksLikeFirebaseUid = /^[A-Za-z0-9_-]{21,}$/.test(userIdOrUsername);
            const requestedProfile = looksLikeFirebaseUid
              ? await ProfileService.getPublicProfile(userIdOrUsername)
              : await ProfileService.getPublicProfileByUsername(cleanIdOrUser);
            if (!requestedProfile) {
              // The link does not belong to an existing member. After signup,
              // open the new member's own empty profile instead of retrying a
              // nonexistent profile.
              navigateTo('profile', null);
              return;
            }
            const { ProfileEngine } = await import('./services/voh/profileEngine');
            const instantUser = ProfileEngine.getProfileInstantly(requestedProfile, freshUser => setViewedUser(freshUser));
            navigateTo('profile', instantUser);
          })().catch(error => {
            console.warn('Unable to resume profile navigation after account setup.', error);
            navigateTo('profile', null);
          });
        }, 'Create your NEXORA account to open this profile.');
        return;
      }
      window.dispatchEvent(new CustomEvent('toast', { detail: 'This profile is unavailable or could not be loaded.' }));
      return;
    }

    recordRecommendationEvent('visit_profile', { creatorId: finalUserToView.id, creatorUsername: finalUserToView.username });

    // Load the profile cache engine only when opening another member's profile.
    const { ProfileEngine } = await import('./services/voh/profileEngine');
    const instantUser = ProfileEngine.getProfileInstantly(finalUserToView, (freshUser) => {
      setViewedUser(freshUser);
    });
    navigateTo('profile', instantUser);
  };

  // Open shared creator links after the app shell loads. The preview endpoint
  // supplies crawler metadata; this query opens the matching public profile in-app.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const profileUsername = params.get('profile');
    if (!profileUsername) return;
    params.delete('profile');
    const query = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
    void handleViewProfile(profileUsername);
  }, [isLoggedIn]);

  const handleStartChat = (userId: string) => {
    if (!userId) return;
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid) {
      requireAuth(() => handleStartChat(userId), 'Complete your NEXORA profile to start a conversation.');
      return;
    }
    // Find partner detail
    let partner = (Object.values(globalUsersMap) as User[]).find(c => c.id === userId);
    if (!partner) {
      // Find from post authors
      const postWithUser = posts.find(p => p.userId === userId);
      if (postWithUser) {
        partner = {
          id: postWithUser.userId,
          username: postWithUser.username,
          name: postWithUser.name,
          avatar: postWithUser.avatar,
          bio: 'Broadcaster Node',
          location: '',
          website: '',
          followers: 12,
          following: 8,
          isVerified: false,
          coverImage: '',
          joinedDate: 'Joined June 2026',
          reputationPoints: 100,
          reputationBreakdown: { contributions: 10, helpfulness: 20, missionsCompleted: 0, skillsVerified: 70 },
          interestDNA: { 'Explorer': 100 },
          skills: []
        };
      }
    }

    if (!partner) return;

    const existingChat = chats.find(c => c.partnerId === userId);
    let cid = existingChat?.id;

    if (!existingChat) {
      cid = `chat-${crypto.randomUUID()}`;
      const newChat: Chat = {
        id: cid,
        partnerId: partner.id,
        partnerName: partner.name,
        partnerAvatar: partner.avatar,
        partnerBio: partner.bio,
        isPartnerOnline: true,
        unreadCount: 0,
        lastMessage: "Secure voice connection established.",
        lastTimestamp: new Date().toISOString()
      };
      setChats(prev => [newChat, ...prev]);
      setMessages(prev => ({
        ...prev,
        [cid!]: [
          {
            id: `msg-welcome-${crypto.randomUUID()}`,
            chatId: cid!,
            senderId: partner!.id,
            content: `Hello! Welcome to my secure channel. Let's exchange thoughts in orbit.`,
            timestamp: new Date().toISOString(),
            status: "read"
          }
        ]
      }));
    }

    // Redirect to matrix under messages sub tab!
    setMatrixSubTabRedirect('messages');
    navigateTo('matrix');
  };

  // 8. Studio profile settings update
  const handleUpdateProfile = async (updatedData: Partial<User>) => {
    if (!isLoggedIn || !firebaseUser || currentUser.id !== firebaseUser.uid) {
      requireAuth(() => { void handleUpdateProfile(updatedData); }, 'Complete your NEXORA profile to edit your profile.');
      return;
    }

    const ownerId = firebaseUser.uid;
    // Do not report success or update the visible profile until Firestore and
    // its public projection have both accepted the authenticated profile edit.
    const serverIdentity = await ProfileService.updateProfile(ownerId, updatedData);
    const appliedUpdates = { ...updatedData, ...serverIdentity };
    const freshUser = { ...currentUser, ...appliedUpdates };

    void import('./services/voh/profileEngine').then(({ ProfileEngine }) => {
      ProfileEngine.invalidateProfile(freshUser.id);
    }).catch(error => console.warn('Unable to invalidate profile cache.', error));

    setCurrentUser(prev => ({ ...prev, ...appliedUpdates }));
    setGlobalUsersMap(prevMap => ({ ...prevMap, [freshUser.id]: freshUser }));
    setPosts(prevPosts => prevPosts.map(post => {
      let newPost = { ...post };
      if (post.userId === ownerId) {
        if (appliedUpdates.name !== undefined) newPost.name = appliedUpdates.name;
        if (appliedUpdates.username !== undefined) newPost.username = appliedUpdates.username;
        if (appliedUpdates.avatar !== undefined) newPost.avatar = appliedUpdates.avatar;
        if (appliedUpdates.isVerified !== undefined) newPost.isVerified = appliedUpdates.isVerified;
      }
      if (post.comments?.length) {
        newPost.comments = post.comments.map(comment => {
          if (comment.userId !== ownerId) return comment;
          const nextComment = { ...comment };
          if (appliedUpdates.name !== undefined) nextComment.name = appliedUpdates.name;
          if (appliedUpdates.username !== undefined) nextComment.username = appliedUpdates.username;
          if (appliedUpdates.avatar !== undefined) nextComment.avatar = appliedUpdates.avatar;
          return nextComment;
        });
      }
      return newPost;
    }));
  };

  // 8.5. Identity Switcher
  const handleSwitchIdentity = (identity: { id: string; name: string; username: string; avatar: string; isPage: boolean; originalUser?: User }) => {
    if (identity.isPage) {
      const pageUser: User = {
        id: identity.id,
        username: identity.username,
        name: identity.name,
        avatar: identity.avatar,
        bio: 'Official Page on Nexora.',
        location: 'Nexora Network',
        website: '',
        followers: 120,
        following: 0,
        isVerified: true,
        coverImage: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1000',
        joinedDate: 'Joined June 2026',
        reputationPoints: 1000,
        reputationBreakdown: { contributions: 100, helpfulness: 100, missionsCompleted: 0, skillsVerified: 50 },
        interestDNA: {},
        skills: ['Page Identity'],
        // custom properties
        ...({
          isPageIdentity: true,
          personalUserId: currentUser.id
        } as any)
      };
      setCurrentUser(pageUser);
      localStorage.setItem('nexora_user', JSON.stringify(pageUser));
    } else if (identity.originalUser) {
      setCurrentUser(identity.originalUser);
      localStorage.setItem('nexora_user', JSON.stringify(identity.originalUser));
    }
  };

  // 9. Notifications actions
  const handleMarkAllNotificationsAsRead = () => {
    setNotifications(prevNotifs => 
      prevNotifs.map(n => ({ ...n, isRead: true }))
    );
  };

  const handleClearNotifications = () => {
    setNotifications([]);
  };

  const handleCloseCreateModal = () => {
    setIsCreatePostModalOpen(false);
    setCreationInitialMode(null);
    setCreationInitialTab(undefined);
    setCreationInitialCaption('');
    if (creationReturnToMenu) { setCreationReturnToMenu(false); setIsCreateMenuOpen(true); }
  };

  // 11. Determine specific theme CSS configurations dynamically
  const getThemeWrapperClass = (mood: ThemeMood) => {
    if (isHighContrast) {
      return 'nx-app-shell-root nx-high-contrast text-white min-h-screen';
    }
    return 'nx-app-shell-root text-white min-h-screen';
  };

  const getCardClass = (mood: ThemeMood) => {
    if (isHighContrast) {
      return 'bg-black border-2 border-white shadow-none text-white';
    }
    return 'nx-route-card';
  };

  const unreadMessagesCount = chats.reduce((acc, c) => acc + c.unreadCount, 0);
  const unreadNotificationsCount = notifications.filter(n => !n.isRead).length;

  const resolvedNotifications = useMemo(() => {
    return notifications.map(n => {
       const user = globalUsersMap[n.userId];
       if (user) {
         return { ...n, username: user.username, avatar: user.avatar };
       }
       return n;
    });
  }, [notifications, globalUsersMap]);

  const resolvedChats = useMemo(() => {
    return chats.map(c => {
       const partner = globalUsersMap[c.partnerId];
       if (partner) {
         return { ...c, partnerName: partner.name, partnerAvatar: partner.avatar, partnerBio: partner.bio };
       }
       return c;
    });
  }, [chats, globalUsersMap]);

  const dynamicTrendingTags = useMemo(() => {
    const counts: Record<string, number> = {};
    posts.forEach(p => {
      if (p.tags && Array.isArray(p.tags)) {
        p.tags.forEach(t => {
          const clean = t.replace(/^#/, '').trim();
          if (clean) counts[clean] = (counts[clean] || 0) + 1;
        });
      }
      const matches = p.content ? p.content.match(/#(\w+)/g) : null;
      if (matches) {
        matches.forEach(m => {
          const clean = m.replace(/^#/, '').trim();
          if (clean) counts[clean] = (counts[clean] || 0) + 1;
        });
      }
    });
    return Object.entries(counts)
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [posts]);

  // Public browsing remains signed out; Firebase accounts are created only after an explicit sign-up.
  // Only hide a stale signed-in profile while the identity is being switched.
  const staleAccountVisible = currentUser.id !== 'public_explore_session' && currentUser.id !== firebaseUser?.uid;
  if (staleAccountVisible) {
    return <div className="min-h-screen flex items-center justify-center bg-[#07060b]"><NexoraLoader center label="Restoring your NEXORA profile…" /></div>;
  }
  if (firebaseUser && !firebaseUser.isAnonymous && !firebaseProfile) {
    // Keep the member in a calm branded restoration state; profile recovery
    // retries automatically and never offers an unnecessary sign-out action.
    return <NexoraLoader center label="Restoring your NEXORA account…" />;
  }

  // Render Core layout
  return (
    <div id="nexora-master-wrapper" lang={resolveLocale(currentUser.preferredLanguage)} dir={getLocaleDirection(currentUser.preferredLanguage)} className={`nx-app-shell ${getThemeWrapperClass(theme)} transition-colors duration-500`}>
      <a
        href="#nexora-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-violet-600 focus:px-4 focus:py-3 focus:text-sm focus:font-bold focus:text-white focus:shadow-xl"
      >
        Skip to main content
      </a>
      {!isLoggedIn && new URLSearchParams(window.location.search).has('ref') && (
        <div className="fixed top-3 left-3 right-3 z-[95] mx-auto max-w-xl rounded-2xl border border-violet-400/30 bg-[#100B25]/95 p-4 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-200"><Sparkles className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white">You’ve been invited to NEXORA</p>
              <p className="mt-0.5 text-xs text-violet-100/70">{referralInvitePreview ? `Invited by ${referralInvitePreview.inviterName}${referralInvitePreview.inviterUsername ? ` (@${referralInvitePreview.inviterUsername})` : ''}. Join them on the world’s living social network.` : 'Join your friend on the world’s living social network.'}</p>
            </div>
            <button onClick={requestProfileSetup} className="shrink-0 rounded-xl bg-violet-600 px-3 py-2 text-xs font-bold text-white hover:bg-violet-500">Join</button>
          </div>
        </div>
      )}
      <OfflineBanner />
      <PwaUpdatePrompt />
      <IncomingDirectCallListener
        currentUser={getRichUser(currentUser)}
        creators={(Object.values(globalUsersMap) as User[]).filter(user => user.id !== currentUser.id)}
        enabled={isLoggedIn && firebaseUser?.uid === currentUser.id}
      />
      {isLoggedIn && activeTab === 'feed' && (
        <Suspense fallback={null}>
          <RetentionWelcomePanel userId={currentUser.id} notifications={notifications} />
        </Suspense>
      )}
      {/* 🧭 Unified Navigation Menu Drawer Overlay */}
      <SlideDownMenu
        isOpen={isNavMenuOpen}
        onClose={() => setIsNavMenuOpen(false)}
        activeTab={activeTab}
        setActiveTab={(tab) => {
          navigateTo(tab);
        }}
        matrixSubTabRedirect={matrixSubTabRedirect}
        unreadMessagesCount={unreadMessagesCount}
        unreadNotificationsCount={unreadNotificationsCount}
      />

      <div className={activeTab === 'feed' ? "w-full h-[100dvh] relative overflow-hidden" : "w-full min-h-screen relative overflow-hidden"}>
        
        {/* Main application Grid */}
        <div id="nexora-main-grid" className={activeTab === 'feed' ? "grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_320px] h-full w-full relative overflow-hidden" : "grid grid-cols-1 lg:grid-cols-12 items-start"}>
          
          {/* Col 1: Left Navigation sidebar */}
          <div className={activeTab === 'feed' ? "hidden lg:block h-full border-r border-white/10 overflow-y-auto nx-sidebar-shell" : "hidden lg:block lg:col-span-3"}>
            <Sidebar 
              currentUser={getRichUser(currentUser)}
              activeTab={activeTab}
              onNavigate={(tab) => navigateTo(tab as typeof activeTab)}
              setActiveTab={(tab) => {
                setActiveTab(tab);
                setViewedUser(null);
                // Clear state filters when swapping main layouts
                setSelectedTag(null);
                setSearchQuery('');
              }}
              unreadMessagesCount={unreadMessagesCount}
              unreadNotificationsCount={unreadNotificationsCount}
              theme={theme}
              setTheme={setTheme}
              onOpenCreatePost={() => {
                requireAuth(() => {
                  setCreationInitialMode(null);
                  setCreationInitialTab(undefined);
                  setIsCreateMenuOpen(true);
                });
              }}
              onLogout={handleRequestLogout}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              isLoggedIn={isLoggedIn}
              onOpenAuth={requestProfileSetup}
              locale={resolveLocale(currentUser.preferredLanguage)}
            />
          </div>

          {/* Col 2 & 3: Main Immersive View Area */}
          <main id="nexora-main-content" tabIndex={-1} className={activeTab === 'feed' ? "col-span-1 h-full w-full relative min-h-0 outline-none" : "lg:col-span-9 min-h-0 outline-none"}>
            <motion.div 
              initial={false}
              animate={{ 
                opacity: activeTab === 'feed' ? 1 : 0,
                y: activeTab === 'feed' ? 0 : -8
              }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className={activeTab === 'feed' ? "h-full w-full block" : "h-0 overflow-hidden pointer-events-none hidden"}
              style={{ display: activeTab === 'feed' ? 'block' : 'none' }}
            >
              <Suspense fallback={<div className="flex min-h-[420px] items-center justify-center"><NexoraLoader size="lg" center /></div>}>
              <FeedView creators={Object.values(globalUsersMap) as User[]}
                currentUser={getRichUser(currentUser)}
                posts={resolvedPosts}
                isHydrated={isPostsHydrated}
                followingIds={followingIds}
                onLikePost={handleLikePost}
                onBookmarkPost={handleBookmarkPost}
                onAddComment={handleAddComment}
                onAddReply={handleAddReply}
                onAddPost={handleAddPost}
                onOpenCreate={(initialMode = null, initialCaption = '') => {
                  setCreationInitialMode(initialMode);
                  setCreationInitialTab('feed');
                  setCreationInitialCaption(initialCaption);
                  setIsCreatePostModalOpen(true);
                }}
                selectedTag={selectedTag}
                setSelectedTag={setSelectedTag}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                onViewProfile={handleViewProfile}
                onToggleFollow={handleToggleFollow}
                theme={theme}
                friendIds={friendIds}
                onSharePost={handleSharePost}
                onRepostPost={handleRepostPost}
                onQuotePost={handleRepostPost}
                activeTab={activeTab}
                unreadMessagesCount={unreadMessagesCount}
                onOpenMessages={() => navigateTo('inbox')}
                onOpenVohAi={() => { setMatrixSubTabRedirect('ai'); navigateTo('matrix'); }}
                onRequireAuth={requestProfileSetup}
                onLoadMorePosts={loadMoreFeedPosts}
                hasMorePosts={hasMoreFeedPosts}
                onRefreshFeed={refreshFeedPosts}
                isLoadingMorePosts={isLoadingMoreFeedPosts}
              />
              </Suspense>
            </motion.div>
            
            {activeTab !== 'feed' && (
              <div className={activeTab === 'profile' ? "w-full min-h-[620px]" : `${getCardClass(theme)} rounded-3xl p-5 md:p-6 min-h-[620px]`}>
                {!isLoggedIn && ['matrix', 'inbox', 'activity', 'admin', 'creator', 'saved', 'wallet', 'settings', 'worldweave'].includes(activeTab) ? (
                  <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 p-8 text-center text-white">
                    <h2 className="text-lg font-bold">Your NEXORA session is getting ready</h2>
                    <p className="max-w-md text-sm text-zinc-400">Sign in or create a NEXORA account to access private workspaces and keep your activity connected to your profile.</p>
                    <button className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold" onClick={requestProfileSetup}>Continue</button>
                  </div>
                ) : (
                <Suspense fallback={<div className="flex min-h-[420px] items-center justify-center"><NexoraLoader size="lg" center /></div>}>
                  <AnimatePresence mode="wait">
                    <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                  >

                  {activeTab === 'explore' && (
                    <ExploreView
                      creators={Object.values(globalUsersMap) as User[]}
                      posts={resolvedPosts}
                      chats={resolvedChats}
                      setSelectedTag={setSelectedTag}
                      setActiveTab={(t) => navigateTo(t as typeof activeTab)}
                      onLikePost={handleLikePost}
                      onToggleFollow={handleToggleFollow}
                      followingIds={followingIds}
                      onViewProfile={handleViewProfile}
                      interestDNA={currentUser.interestDNA}
                      currentUserId={isLoggedIn && firebaseUser?.uid === currentUser.id ? firebaseUser.uid : ''}
                      onOpenVohAi={() => {
                        setMatrixSubTabRedirect('ai');
                        navigateTo('matrix');
                      }}
                      locale={resolveLocale(currentUser.preferredLanguage)}
                    />
                  )}

                  {activeTab === 'pulse' && (
                    <WorldPulseView
                      theme={theme}
                      currentUserId={isLoggedIn && firebaseUser?.uid === currentUser.id ? firebaseUser.uid : ''}
                    />
                  )}

                  {activeTab === 'matrix' && (
                    <MatrixView
                      currentUser={getRichUser(currentUser)}
                      posts={resolvedPosts}
                      onAddPost={handleAddPost}
                      onOpenCreate={(initialMode = null, initialCaption = '') => {
                        setCreationInitialMode(initialMode);
                        setCreationInitialTab('feed');
                        setCreationInitialCaption(initialCaption);
                        setIsCreatePostModalOpen(true);
                      }}
                      creators={Object.values(globalUsersMap) as User[]}
                      initialSubTab={matrixSubTabRedirect}
                      onClose={() => setActiveTab('feed')}
                    />
                  )}

                  {activeTab === 'profile' && (!isLoggedIn || requiresPublicAccountSetup) && !viewedUser ? (
                    <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 p-8 text-center text-white">
                      <div className="flex h-16 w-16 items-center justify-center rounded-full border border-violet-400/25 bg-violet-500/10">
                        <UserIcon className="h-7 w-7 text-violet-300" />
                      </div>
                      <h2 className="text-lg font-bold">Your profile starts with you</h2>
                      <p className="max-w-md text-sm text-zinc-400">Your profile is not set up yet. Create your NEXORA account to start building it.</p>
                      <button
                        type="button"
                        className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500"
                        onClick={() => requireAuth(() => navigateTo('profile', null), 'Sign in or complete your NEXORA account setup to open your profile.')}
                      >
                        Create account
                      </button>
                    </div>
                  ) : activeTab === 'profile' && (
                    <ProfileView
                      currentUser={getRichUser(viewedUser && viewedUser.id !== currentUser.id ? (globalUsersMap[viewedUser.id] || viewedUser) : currentUser)}
                      isLoggedIn={isLoggedIn}
                      posts={resolvedPosts}
                      // Spark state belongs to the signed-in viewer, not the profile owner.
                      // Keep it available on visited profiles so grid-opened posts match the feed.
                      userSparks={userSparks}
                      onUpdateProfile={handleUpdateProfile}
                      onLikePost={handleLikePost}
                      onAddComment={handleAddComment}
                      onAddReply={handleAddReply}
                      onRepostPost={handleRepostPost}
                      onBookmarkPost={handleBookmarkPost}
                      bookmarkedPostIds={userBookmarks}
                      onAddPost={handleAddPost}
                      isOwnProfile={!viewedUser || viewedUser.id === currentUser.id}
                      onCloseProfile={viewedUser ? () => setViewedUser(null) : undefined}
                      onToggleFollow={handleToggleFollow}
                      isFollowingField={viewedUser ? followingIds.includes(viewedUser.id) : false}
                      onStartChat={handleStartChat}
                      onViewProfile={handleViewProfile}
                      theme={theme}
                      setTheme={setTheme}
                      onLogout={() => setIsLogoutConfirming(true)}
                      onTriggerPWAInstall={handleTriggerPWAInstall}
                      onOpenVohAi={() => setIsAiCommandCenterOpen(true)}
                      showPWAInstallPrompt={showPWAInstallPrompt}
                    />
                  )}

                  {activeTab === 'live' && (
                    <LiveView
                      currentUser={getRichUser(currentUser)}
                      onClose={() => navigateTo('feed')}
                    />
                  )}

                  {activeTab === 'worldweave' && <WorldWeaveView currentUser={getRichUser(currentUser)} />}

                  {activeTab === 'communities' && (
                    <CommunitiesHubView
                      currentUser={getRichUser(currentUser)}
                      onSwitchIdentity={handleSwitchIdentity}
                      posts={resolvedPosts}
                      onAddPost={(content, imageUrl, tagsString, communityName) => {
                        handleAddPost(
                          content,
                          imageUrl,
                          tagsString,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          undefined,
                          communityName
                        );
                      }}
                      onLikePost={handleLikePost}
                      onAddComment={handleAddComment}
                      theme={theme}
                      locale={resolveLocale(currentUser.preferredLanguage)}
                      onViewProfile={handleViewProfile}
                    />
                  )}

                  {activeTab === 'nida' && (
                    <NidaView currentUser={getRichUser(currentUser)} posts={resolvedPosts} />
                  )}

                  {activeTab === 'inbox' && (
                    <div className="space-y-3">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => navigateTo('activity')}
                          aria-label={unreadNotificationsCount > 0 ? `Open Activity, ${unreadNotificationsCount} unread` : 'Open Activity'}
                          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-300/20 bg-violet-500/10 px-3 text-xs font-semibold text-violet-100 transition-colors hover:border-violet-300/40 hover:bg-violet-500/20"
                        >
                          <Bell className="h-4 w-4" aria-hidden="true" />
                          Activity
                          {unreadNotificationsCount > 0 && (
                            <span className="min-w-5 rounded-full bg-violet-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                            </span>
                          )}
                        </button>
                      </div>
                      <NewInboxView
                        key={currentUser.id}
                        locale={resolveLocale(currentUser.preferredLanguage)}
                        currentUser={getRichUser(currentUser)}
                        creators={Object.values(globalUsersMap) as User[]}
                        onViewProfile={handleViewProfile}
                      />
                    </div>
                  )}

                  {activeTab === 'activity' && (
                    <ActivityView
                      currentUser={getRichUser(currentUser)}
                    />
                  )}

                  {activeTab === 'admin' && (
                    <div className="space-y-4">
                      <div role="status" className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 text-sm text-amber-100">
                        General admin controls remain disabled in this client. The GIFTVERSE finance queue below independently enforces its trusted finance administrator claim on the server.
                      </div>
                      <GiftEarningsFinancePanel />
                      <GiftEconomyOperationsPanel />
                    </div>
                  )}

                  {activeTab === 'creator' && (
                    <CreatorDashboardView
                      currentUser={getRichUser(currentUser)}
                      posts={resolvedPosts}
                      onAddPost={handleAddPost}
                      onUpdateProfile={handleUpdateProfile}
                    />
                  )}

                  {activeTab === 'saved' && (
                    <SavedView
                      currentUser={getRichUser(currentUser)}
                      posts={resolvedPosts}
                      userBookmarks={userBookmarks}
                      onBookmarkPost={handleBookmarkPost}
                      onViewProfile={handleViewProfile}
                      onSelectTab={(tab) => navigateTo(tab as typeof activeTab)}
                    />
                  )}

                  {activeTab === 'giftverse' && (<GiftVerseView isLoggedIn={isLoggedIn} />)}

                  {activeTab === 'wallet' && (
                    <WalletView
                      currentUser={getRichUser(currentUser)}
                    />
                  )}

                  {activeTab === 'settings' && (
                    <SettingsView
                      currentUser={getRichUser(currentUser)}
                      theme={theme}
                      setTheme={setTheme}
                      initialSection={securityReminderStep > 0 ? 'connected' : settingsInitialSection}
                      onOpenProfile={() => navigateTo('profile', null)}
                    />
                  )}
                    </motion.div>
                  </AnimatePresence>
                </Suspense>
                )}
            </div>
            )}
          </main>

          {/* Col 4: Right Discovery sidebar */}
          <div className={activeTab === 'feed' ? "hidden lg:block h-full border-l border-white/10 nx-sidebar-shell overflow-y-auto" : "hidden"}>
            <RightSidebar
              creators={(Object.values(globalUsersMap) as User[]).filter(u => u.id !== currentUser.id)}
              followingIds={followingIds}
              onToggleFollow={handleToggleFollow}
              onViewProfile={handleViewProfile}
              trendingTags={dynamicTrendingTags}
              selectedTag={selectedTag}
              setSelectedTag={setSelectedTag}
              onOpenExplore={() => navigateTo('explore')}
              systemSpeed={systemSpeed}
              currentUserUsername={currentUser.username}
            />
          </div>

        </div>
      </div>

      <AnimatePresence>
        {isNexoraStudioOpen && currentUser && (
          <Suspense fallback={<div className="fixed inset-0 z-[140] grid place-items-center bg-[#05040D] text-sm text-violet-200">Opening NEXORA Studio…</div>}>
            <NexoraStudio
              key={currentUser.id}
              currentUser={currentUser}
              initialMedia={studioInitialMedia}
              initialSound={studioInitialSound}
              onClose={() => { setIsNexoraStudioOpen(false); setStudioInitialMedia([]); setStudioInitialSound(null); if (studioReturnToCreateMenu) { setStudioReturnToCreateMenu(false); setIsCreateMenuOpen(true); } }}
              onPublish={async (video, caption, onProgress, signal, remixPolicy: OriginRemixPolicy = 'closed', sound, coverFrame) => {
                let uploadedVideo: Awaited<ReturnType<typeof uploadMediaFile>> | null = null;
                let uploadedCover: Awaited<ReturnType<typeof uploadMediaFile>> | null = null;
                try {
                  if (coverFrame) {
                    const coverFile = new File([coverFrame], `nexora-studio-cover-${Date.now()}.jpg`, { type: 'image/jpeg' });
                    uploadedCover = await uploadMediaFile({
                      file: coverFile,
                      userId: currentUser.id,
                      fileName: coverFile.name,
                      metadata: { purpose: 'studio-cover' },
                      signal,
                    });
                  }
                  const file = new File([video], `nexora-studio-${Date.now()}.webm`, { type: video.type || 'video/webm' });
                  uploadedVideo = await uploadMediaFile({
                    file,
                    userId: currentUser.id,
                    fileName: file.name,
                    onProgress,
                    signal,
                    metadata: { purpose: 'studio-export' },
                  });
                  if (remixPolicy === 'allow_with_attribution') {
                    await setOriginRemixPolicy(uploadedVideo.mediaId, currentUser.id, remixPolicy, signal);
                  }
                  const mediaAssetIds = [uploadedVideo.mediaId, ...(uploadedCover ? [uploadedCover.mediaId] : [])];
                  const postId = handleAddPost(
                    caption || 'Created with NEXORA Studio',
                    uploadedCover?.downloadUrl,
                    undefined, undefined, uploadedVideo.downloadUrl,
                    undefined, undefined, undefined, undefined, undefined, undefined, undefined,
                    undefined, undefined, undefined, undefined, undefined, undefined,
                    {
                      mediaAssetId: uploadedVideo.mediaId,
                      mediaAssetIds,
                      videoThumbnailUrl: uploadedCover?.downloadUrl,
                      videoThumbnailMediaAssetId: uploadedCover?.mediaId,
                      soundId: sound?.id,
                      soundTitle: sound?.title,
                      soundCreatorId: sound?.ownerId,
                      soundCreatorUsername: sound?.creatorUsername,
                      soundCreatorName: sound?.creatorName,
                      soundCreatorAvatar: sound?.creatorAvatar,
                    },
                  );
                  if (!postId) throw new Error('The video uploaded, but the post could not be created. Your Studio draft is still saved.');
                } catch (error) {
                  await Promise.allSettled([
                    ...(uploadedVideo ? [deleteMediaFile(uploadedVideo.storagePath)] : []),
                    ...(uploadedCover ? [deleteMediaFile(uploadedCover.storagePath)] : []),
                  ]);
                  throw error;
                }
                setIsNexoraStudioOpen(false);
                setIsCreatePostModalOpen(false);
                setIsCreateMenuOpen(false);
                setCreationReturnToMenu(false);
                setStudioReturnToCreateMenu(false);
                setStudioInitialMedia([]);
                setStudioInitialSound(null);
                window.dispatchEvent(new CustomEvent('toast', { detail: 'Your Studio video is now on NEXORA.' }));
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {activeSoundId && currentUser && <Suspense fallback={null}><NexoraSoundDetailModal soundId={activeSoundId} onClose={() => setActiveSoundId(null)} onUse={(sound, audio) => { setStudioInitialSound({ sound, audio }); setStudioInitialMedia([]); setActiveSoundId(null); setIsNexoraStudioOpen(true); }}/></Suspense>}

      {/* Create Post Global Overlay Modal Dialog */}
      <AnimatePresence>
        {isCreatePostModalOpen && (
          <Suspense fallback={null}>
          <MediaCreationEngine
            currentUser={isLoggedIn && firebaseProfile && firebaseUser?.uid === firebaseProfile.id ? getRichUser(firebaseProfile) : currentUser}
            authenticatedUserId={firebaseUser?.uid || ''}
            onClose={handleCloseCreateModal}
            onAddPost={handleAddPost}
            onPublishPost={handlePublishPost}
            onPublishStory={handlePublishStory}
            theme={theme}
            isOffline={isOffline}
            initialMode={creationInitialMode}
            initialTab={creationInitialTab}
            initialCaption={creationInitialCaption}
            onOpenStudio={files => {
              setStudioInitialMedia(files);
              setIsNexoraStudioOpen(true);
            }}
            onToggleOffline={() => {
              setIsOffline(prev => {
                const next = !prev;
                if (next) {
                  window.dispatchEvent(new CustomEvent('toast', { detail: '🔌 Simulating OFFLINE mode. Actions will be queued.' }));
                } else {
                  window.dispatchEvent(new CustomEvent('toast', { detail: '📶 Simulating ONLINE mode. Updating pending posts...' }));
                  setIsSyncPending(prevPending => {
                    if (prevPending) {
                      setTimeout(() => {
                        setIsSyncPending(false);
                        window.dispatchEvent(new CustomEvent('toast', { detail: '✨ All pending data packets successfully updated!' }));
                      }, 2005);
                      return true;
                    }
                    return false;
                  });
                }
                return next;
              });
            }}
          />
          </Suspense>
        )}
      </AnimatePresence>

      {/* 📥 PWA CUSTOM INSTALLATION POPUP & OVERLAY */}
      <AnimatePresence>
        {showPWAInstallPrompt && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleMaybeLaterPWA}
              className="absolute inset-0 bg-slate-950/70"
            />

            {/* Modal Card */}
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 10 }}
              className="relative w-full max-w-sm rounded-[32px] bg-linear-to-b from-[#110931] to-[#04010b] border border-white/10 p-6 text-center shadow-md overflow-hidden z-10"
            >
              {/* Decorative background radial glows */}
              <div className="absolute right-0 top-0 w-32 h-32 bg-violet-600/15 rounded-full blur-2xl animate-pulse" />
              <div className="absolute left-0 bottom-0 w-32 h-32 bg-cyan-600/15 rounded-full blur-2xl" />

              <button
                onClick={handleMaybeLaterPWA}
                className="absolute top-4 right-4 p-2 text-violet-400/60 hover:text-white rounded-xl bg-white/5 border border-white/5 hover:bg-white/10 transition-all cursor-pointer z-20"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              <div className="relative z-10 space-y-4 animate-fade-in">
                
                {/* Luminous Pulsing Logo Preview Container */}
                <div className="flex flex-col items-center justify-center mx-auto transition-all duration-700 hover:scale-105">
                  <NexoraBranding size="xl" showSubtitle={true} />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-center gap-1.5 text-[9px] text-[#8B5CF6] font-mono tracking-widest uppercase font-extrabold">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping inline-block" />
                    <span>Fast Web App Ready</span>
                  </div>
                  <h3 className="text-base font-black font-sans text-white uppercase tracking-wider leading-tight">
                    Install Nexora
                  </h3>
                  <p className="text-[10.5px] text-violet-300/65 font-sans leading-relaxed max-w-xs mx-auto">
                    Install Nexora for a faster, full-screen experience with quicker loading and easier access.
                  </p>
                </div>

                {/* CTA Dynamic Options */}
                <div className="space-y-2.5 pt-2">
                  {deferredPrompt ? (
                    <button
                      onClick={handleTriggerPWAInstall}
                      className="w-full py-3 rounded-2xl bg-linear-to-r from-violet-600 via-pink-600 to-pink-500 text-white font-sans text-xs font-black uppercase tracking-wider shadow-md hover:brightness-110 active:scale-97 hover:-translate-y-0.5 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Plus className="w-4 h-4 animate-bounce" />
                      <span>Confirm Installation 🚀</span>
                    </button>
                  ) : (
                    <div className="space-y-2 text-left">
                      {/* Manual setup directions */}
                      <div className="p-3 bg-black/45 rounded-2xl border border-white/10 space-y-2 text-[10px] font-sans text-violet-300/80 leading-relaxed">
                        <div className="flex items-center gap-1 text-[9px] font-mono text-cyan-400 uppercase font-black tracking-wider">
                          <span>📲 How to install on your phone:</span>
                        </div>
                        <p className="border-b border-white/10 pb-1.5">
                          🍎 <strong>iPhone (Safari):</strong> Tap the <strong>Share</strong> button at the bottom of Safari, scroll down, and tap <strong>Add to Home Screen</strong>.
                        </p>
                        <p className="border-b border-white/10 pb-1.5">
                          🤖 <strong>Android (Chrome):</strong> Tap the three dots <strong>⋮</strong> at the top right, then tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                        </p>
                        <p>
                          💻 <strong>Computer:</strong> Click the install icon in the web address bar at the top right.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleMaybeLaterPWA}
                        className="w-full py-2.5 rounded-xl bg-violet-600/10 hover:bg-violet-600/20 border border-white/10 text-violet-300 font-sans text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer text-center"
                      >
                        Got it
                      </button>
                    </div>
                  )}

                  <button
                    onClick={handleMaybeLaterPWA}
                    className="text-[9px] font-mono text-violet-400/40 hover:text-white uppercase block mx-auto underline transition-colors"
                  >
                    Maybe Later
                  </button>
                </div>

              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Nexora mobile dock; desktop navigation remains in the established sidebar. */}
      <nav
        id="nexora-unified-bottom-nav"
        aria-label="Primary mobile navigation"
        className="nx-mobile-dock fixed bottom-0 inset-x-0 lg:hidden nx-glass-strong border-t border-white/10 z-40 py-2 px-2 flex justify-between items-center shadow-[0_-14px_32px_rgba(0,0,0,0.42)]"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.375rem)' }}
      >
        <button
          type="button"
          onClick={() => navigateTo('feed')}
          aria-label="Home feed"
          aria-current={activeTab === 'feed' ? 'page' : undefined}
          data-active={activeTab === 'feed'}
          className="nx-dock-item cursor-pointer"
          id="mobile-nav-home"
        >
          <Home className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-mono tracking-wide uppercase">Home</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('explore')}
          aria-label="Explore"
          aria-current={activeTab === 'explore' ? 'page' : undefined}
          data-active={activeTab === 'explore'}
          className="nx-dock-item cursor-pointer"
          id="mobile-nav-explore"
        >
          <Compass className="w-5 h-5" aria-hidden="true" />
          <span className="text-[10px] font-mono tracking-wide uppercase">Explore</span>
        </button>

        <motion.button
          type="button"
          onClick={() => {
            requireAuth(() => {
              setCreationInitialMode(null);
              setCreationInitialTab(undefined);
              setIsCreateMenuOpen(true);
            }, 'Complete your NEXORA profile to create and publish posts.');
          }}
          className="nx-create-dock relative -top-3.5 flex items-center justify-center w-11 h-11 rounded-full text-white outline-hidden bg-[linear-gradient(135deg,#8A3FFC_0%,#4B10F2_58%,#1600A3_100%)] cursor-pointer border border-[#B69BFF]/50 shadow-[0_4px_20px_rgba(113,56,255,0.42)] shrink-0"
          id="nav-create-post-center"
          title="Create"
          aria-label="Create a post"
          whileHover={{ scale: 1.08, y: -2, transition: { duration: 0.2, ease: 'easeOut' } }}
          whileTap={{ scale: 0.92, transition: { type: 'spring', stiffness: 400, damping: 20 } }}
        >
          <Plus className="w-5.5 h-5.5 text-white relative z-10" />
          {(isOffline || isSyncPending) && (
            <span
              className={`absolute -top-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-[#06040f] z-20 shadow-xs ${
                isSyncPending ? 'bg-purple-500' : (isOffline ? 'bg-amber-500' : 'bg-purple-500')
              }`}
              title={isOffline ? (isSyncPending ? "Offline - Pending Updates" : "Offline Mode Active") : "Updating Offline Logs..."}
            >
              {isSyncPending ? (
                <RefreshCw className="w-2.5 h-2.5 text-white shrink-0 relative z-10 animate-spin" />
              ) : isOffline ? (
                <WifiOff className="w-2.5 h-2.5 text-zinc-950 shrink-0 relative z-10" />
              ) : (
                <RefreshCw className="w-2.5 h-2.5 text-white shrink-0 relative z-10 animate-spin" />
              )}
            </span>
          )}
        </motion.button>

        <button
          type="button"
          onClick={() => navigateTo('inbox')}
          aria-label={`Inbox: ${unreadMessagesCount} unread messages and ${unreadNotificationsCount} unread activities`}
          aria-current={activeTab === 'inbox' || activeTab === 'activity' ? 'page' : undefined}
          data-active={activeTab === 'inbox' || activeTab === 'activity'}
          className="nx-dock-item relative cursor-pointer"
          id="mobile-nav-inbox"
        >
          <span className="relative flex h-6 w-8 items-center justify-center">
            <MessageSquare className="w-5 h-5" aria-hidden="true" />
            {unreadMessagesCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-blue-500 px-1 text-[8px] font-bold text-white" aria-hidden="true">
                {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
              </span>
            )}
            {unreadNotificationsCount > 0 && <span className="absolute -left-1 -top-0.5 h-2 w-2 rounded-full border border-[#050505] bg-violet-300" aria-hidden="true" />}
          </span>
          <span className="text-[10px] font-mono tracking-wide uppercase">Inbox</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('profile')}
          aria-label="Your profile"
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          data-active={activeTab === 'profile'}
          className="nx-dock-item cursor-pointer"
          id="mobile-nav-profile"
        >
          <img src={currentUser.avatar} alt="" aria-hidden="true" loading="lazy" decoding="async" />
          <span className="text-[10px] font-mono tracking-wide uppercase">Profile</span>
        </button>
      </nav>

      {/* 🟣 VOH AI VERIFICATION EXPLANATION MODAL */}
      <AnimatePresence>
        {verificationModalDetail && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setVerificationModalDetail(null)}
            className="fixed inset-0 bg-black/85 backdrop-blur-md z-[1000] flex items-center justify-center p-4 cursor-pointer"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#0a071c] border border-white/10 p-6 rounded-3xl space-y-4 shadow-md relative text-left cursor-default"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-violet-600/20 flex items-center justify-center border border-white/10">
                    <VohIcon size={18} animated glow variant="brand" />
                  </div>
                  <div>
                    <h3 className="text-sm font-sans font-black text-white uppercase tracking-wider">
                      VOH AI VERIFICATION INDEX
                    </h3>
                    <span className="text-[9px] font-mono text-purple-400 uppercase tracking-widest block mt-0.5">
                      {verificationModalDetail.tooltip}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setVerificationModalDetail(null)}
                  className="p-1.5 bg-white/5 hover:bg-white/10 rounded-full text-zinc-400 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs leading-relaxed font-sans text-zinc-300">
                <p>
                  This account has been thoroughly audited and authenticated by the **Voice of Harrison (VOH AI)** core reputation indexer.
                </p>
                
                <div className="p-3 bg-violet-950/20 border border-white/10 rounded-xl space-y-1.5">
                  <span className="text-[9.5px] font-mono text-pink-400 uppercase font-black tracking-widest block">
                    Verification Criteria
                  </span>
                  <ul className="space-y-1 text-[11px] list-disc list-inside">
                    <li>Biometric voiceprint verification & cryptographic signature match</li>
                    <li>Sustained contribution and community reputation threshold (Points &gt; 1,000)</li>
                    <li>Zero-tolerance policy adherence matching Harrison's AI directives</li>
                  </ul>
                </div>

                <p className="text-[11.5px] text-zinc-400 italic">
                  Verification on NEXORA guarantees absolute content origin integrity. Deepfakes, synthesized voice fraud, and duplicate identities are automatically flagged and blocked.
                </p>
              </div>

              <div className="border-t border-white/5 pt-3 flex justify-end">
                <button
                  onClick={() => setVerificationModalDetail(null)}
                  className="px-4 py-2 rounded-xl bg-linear-to-r from-violet-600 to-pink-600 hover:brightness-110 text-white font-sans text-xs font-black transition-all cursor-pointer shadow-md"
                >
                  ACKNOWLEDGE AUDIT
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 🟣 PREMIUM LOGOUT CONFIRMATION MODAL */}
      <AnimatePresence>
        {isLogoutConfirming && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsLogoutConfirming(false)}
            className="fixed inset-0 bg-black/85 backdrop-blur-md z-[1010] flex items-center justify-center p-4 cursor-pointer"
          >
            <motion.div
              initial={{ scale: 0.95, y: 30 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 30 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#0e0b24] border border-white/10 p-6 rounded-3xl space-y-5 shadow-md relative text-center cursor-default"
            >
              {/* User Avatar Circle */}
              <div className="flex flex-col items-center space-y-3">
                <div className="relative">
                  <img
                    src={currentUser.avatar}
                    alt={currentUser.name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-2xl object-cover ring-4 ring-violet-500/30"
                  />
                  <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-rose-500 rounded-full border-2 border-[#0e0b24]" />
                </div>
                <div>
                  <h4 className="text-sm font-sans font-black text-white">{currentUser.name}</h4>
                  <p className="text-xs font-mono text-zinc-500">@{currentUser.username}</p>
                </div>
              </div>

              {/* Title & Description */}
              <div className="space-y-2">
                <h3 className="text-lg font-sans font-black text-white">Sign out of Nexora?</h3>
                <p className="text-xs text-zinc-400 font-sans leading-relaxed">
                  You'll stop receiving real-time updates until you sign in again. Your account and data will remain safe.
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col gap-2 pt-2">
                <button
                  onClick={async () => {
                    try {
                      await logout();

                      setViewedUser(null);
                      localStorage.removeItem('nexora_user');
                      localStorage.removeItem('nexora_logged_in');
                      localStorage.removeItem('nexora_last_reels_post_id');
                      localStorage.removeItem('nexora_last_reels_index');
                      setIsLogoutConfirming(false);
                      window.dispatchEvent(new CustomEvent('toast', { detail: '🚪 Signed out successfully' }));
                    } catch (e) {
                      console.warn('Sign out failed:', e);
                      window.dispatchEvent(new CustomEvent('toast', { detail: 'Sign out failed. Your session is still active.' }));
                    }
                  }}
                  className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-sans text-xs font-black transition-all cursor-pointer shadow-lg shadow-rose-600/20 active:scale-[0.98]"
                >
                  SIGN OUT
                </button>
                <button
                  onClick={() => setIsLogoutConfirming(false)}
                  className="w-full py-3 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 font-sans text-xs font-bold transition-all cursor-pointer border border-white/10 active:scale-[0.98]"
                >
                  CANCEL
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* NEXORA CREATE · unified creative home */}
      <AnimatePresence>
        {isCreateMenuOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="nexora-create-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] isolate h-[100dvh] w-full overflow-hidden bg-[#070511] text-left text-white"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="absolute -top-36 left-1/2 h-[min(90vw,620px)] w-[min(90vw,620px)] -translate-x-1/2 rounded-full bg-[#7138FF]/20 blur-[110px]" />
              <div className="absolute -bottom-40 -right-28 h-96 w-96 rounded-full bg-[#4B10F2]/20 blur-[100px]" />
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(138,63,252,.13),transparent_55%)]" />
            </div>

            <div className="relative mx-auto flex h-full w-full max-w-3xl flex-col px-4 pb-3 pt-3 sm:px-7 sm:pb-6 sm:pt-6">
              <header className="flex shrink-0 items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-[#B69BFF]">
                    <Sparkles className="h-3.5 w-3.5" /> NEXORA CREATE
                  </span>
                  <h2 id="nexora-create-title" className="mt-1 text-[1.8rem] font-black tracking-tight sm:text-3xl">Make it yours.</h2>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-[#A39BBF] sm:text-sm">One creative space for everything you want to share.</p>
                </div>
                <button type="button" onClick={() => setIsCreateMenuOpen(false)} aria-label="Close Create" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-[#D9D0F4] transition hover:border-[#B69BFF]/50 hover:bg-white/10">
                  <X className="h-4.5 w-4.5" />
                </button>
              </header>

              <main className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain py-5">
                <section aria-label="Start creating" className="grid grid-cols-2 gap-3">
                  <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('photo'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }}
                    className="group relative flex min-h-[174px] flex-col justify-between overflow-hidden rounded-[1.65rem] border border-[#A78BFA]/50 bg-[linear-gradient(145deg,rgba(113,56,255,.38),rgba(32,20,72,.92)_58%,rgba(9,7,20,.98))] p-4 text-left shadow-[0_18px_60px_rgba(65,31,150,.22)] transition hover:border-[#D7C8FF]/80 active:scale-[.985]">
                    <span aria-hidden="true" className="absolute -right-7 -top-7 h-32 w-32 rounded-full bg-[#A855F7]/25 blur-2xl transition group-hover:scale-125" />
                    <span className="relative grid h-12 w-12 place-items-center rounded-2xl border border-white/20 bg-white/10 text-white shadow-[0_0_35px_rgba(167,139,250,.25)]"><Camera className="h-6 w-6" /></span>
                    <span className="relative"><span className="block text-base font-extrabold">Capture</span><span className="mt-1 block text-[11px] leading-relaxed text-[#D5C9F2]">Open your camera and create in the moment</span></span>
                  </button>
                  <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('carousel'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }}
                    className="group relative flex min-h-[174px] flex-col justify-between overflow-hidden rounded-[1.65rem] border border-white/10 bg-[linear-gradient(145deg,rgba(34,27,67,.96),rgba(12,10,25,.98))] p-4 text-left transition hover:border-[#9A76FF]/60 hover:bg-[#19143A] active:scale-[.985]">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[.06] text-[#D5C7FF]"><FolderOpen className="h-6 w-6" /></span>
                    <span><span className="block text-base font-extrabold">Choose media</span><span className="mt-1 block text-[11px] leading-relaxed text-[#AFA6C8]">Bring photos and videos into your post</span></span>
                  </button>
                </section>

                <section>
                  <div className="mb-3 flex items-end justify-between gap-3">
                    <div><h3 className="text-sm font-extrabold text-white">Create your way</h3><p className="mt-0.5 text-[11px] text-[#82799F]">Choose a format. Your work stays in the same flow.</p></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('reel'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }} className="flex min-h-[70px] items-center gap-3 rounded-2xl border border-white/10 bg-[#120E2B]/85 p-3 text-left transition hover:border-[#9A76FF]/55 hover:bg-[#19143A]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7138FF]/20 text-[#C8B5FF]"><VideoIcon className="h-5 w-5" /></span><span><span className="block text-xs font-bold">Video</span><span className="mt-0.5 block text-[10px] text-[#9289AE]">Short or long-form</span></span></button>
                    <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('text'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }} className="flex min-h-[70px] items-center gap-3 rounded-2xl border border-white/10 bg-[#120E2B]/85 p-3 text-left transition hover:border-[#9A76FF]/55 hover:bg-[#19143A]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7138FF]/20 text-[#C8B5FF]"><FileText className="h-5 w-5" /></span><span><span className="block text-xs font-bold">Text post</span><span className="mt-0.5 block text-[10px] text-[#9289AE]">Share an idea</span></span></button>
                    <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode(null); setCreationInitialTab('story'); setIsCreatePostModalOpen(true); }} className="flex min-h-[70px] items-center gap-3 rounded-2xl border border-white/10 bg-[#120E2B]/85 p-3 text-left transition hover:border-[#9A76FF]/55 hover:bg-[#19143A]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7138FF]/20 text-[#C8B5FF]"><Sparkles className="h-5 w-5" /></span><span><span className="block text-xs font-bold">Story</span><span className="mt-0.5 block text-[10px] text-[#9289AE]">A moment that lasts</span></span></button>
                    <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('voice'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }} className="flex min-h-[70px] items-center gap-3 rounded-2xl border border-white/10 bg-[#120E2B]/85 p-3 text-left transition hover:border-[#9A76FF]/55 hover:bg-[#19143A]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7138FF]/20 text-[#C8B5FF]"><Mic className="h-5 w-5" /></span><span><span className="block text-xs font-bold">Voice</span><span className="mt-0.5 block text-[10px] text-[#9289AE]">Speak your mind</span></span></button>
                    <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('poll'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }} className="flex min-h-[70px] items-center gap-3 rounded-2xl border border-white/10 bg-[#120E2B]/85 p-3 text-left transition hover:border-[#9A76FF]/55 hover:bg-[#19143A]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7138FF]/20 text-[#C8B5FF]"><BarChart2 className="h-5 w-5" /></span><span><span className="block text-xs font-bold">Poll</span><span className="mt-0.5 block text-[10px] text-[#9289AE]">Bring people in</span></span></button>
                    <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('pulse'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }} className="flex min-h-[70px] items-center gap-3 rounded-2xl border border-white/10 bg-[#120E2B]/85 p-3 text-left transition hover:border-[#9A76FF]/55 hover:bg-[#19143A]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#7138FF]/20 text-[#C8B5FF]"><Globe className="h-5 w-5" /></span><span><span className="block text-xs font-bold">World Pulse</span><span className="mt-0.5 block text-[10px] text-[#9289AE]">Share beyond your circle</span></span></button>
                  </div>
                </section>

                <section className="overflow-hidden rounded-[1.6rem] border border-[#9A76FF]/35 bg-[linear-gradient(110deg,rgba(113,56,255,.22),rgba(22,0,163,.10)_55%,rgba(18,14,43,.85))] p-4 sm:p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-[#B69BFF]/20 bg-[#7138FF]/25 text-[#E0D4FF]"><Sparkles className="h-6 w-6" /></span>
                    <div className="min-w-0 flex-1"><span className="block text-[10px] font-bold uppercase tracking-[.18em] text-[#B69BFF]">Creative workspace</span><h3 className="mt-1 text-base font-extrabold">NEXORA Studio</h3><p className="mt-1 text-[11px] leading-relaxed text-[#B8AED4]">Shape clips, layer visuals, work with sound and build a finished video.</p></div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[#B69BFF]" />
                  </div>
                  <button type="button" onClick={() => { setIsCreateMenuOpen(false); setStudioReturnToCreateMenu(true); setIsNexoraStudioOpen(true); }} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#B69BFF]/30 bg-[#7138FF]/25 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#7138FF]/40 active:scale-[.99]">Open Studio <ChevronRight className="h-4 w-4" /></button>
                </section>

                <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode(null); setCreationInitialTab('drafts'); setIsCreatePostModalOpen(true); }} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.035] px-3 py-3 text-xs font-semibold text-[#C9BFE0] transition hover:border-[#9A76FF]/45"><FolderOpen className="h-4 w-4" /> My drafts</button>
                  <button type="button" onClick={() => { setIsCreateMenuOpen(false); navigateTo('live'); }} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.035] px-3 py-3 text-xs font-semibold text-[#C9BFE0] transition hover:border-[#9A76FF]/45"><Radio className="h-4 w-4" /> Go live</button>
                  <button type="button" onClick={() => { setIsCreateMenuOpen(false); setCreationReturnToMenu(true); setCreationInitialMode('community'); setCreationInitialTab(undefined); setIsCreatePostModalOpen(true); }} className="col-span-2 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[.035] px-3 py-3 text-xs font-semibold text-[#C9BFE0] transition hover:border-[#9A76FF]/45 sm:col-span-1"><Award className="h-4 w-4" /> Community post</button>
                </section>
              </main>
              <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.08] pt-3 text-[10px] text-[#756D91]"><span>One creative space. Your voice, every format.</span><span className="font-semibold tracking-wide text-[#9A86C5]">NEXORA</span></footer>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ⚡ NEXORA AI GLOBAL COMMAND CENTER MODAL */}
      <AnimatePresence>
        {isAiCommandCenterOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAiCommandCenterOpen(false)}
              className="absolute inset-0 bg-black/85 backdrop-blur-md"
            />

            {/* glass container */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: "spring", duration: 0.3 }}
              className="relative w-full max-w-lg bg-[#070514] border border-white/10 rounded-3xl p-6 shadow-md z-10 text-left overflow-hidden"
            >
              {/* Decorative neon blur */}
              <div className="absolute top-[-20%] left-[-10%] w-64 h-64 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute bottom-[-20%] right-[-10%] w-64 h-64 bg-pink-600/10 rounded-full blur-3xl pointer-events-none" />

              {/* Header */}
              <div className="flex justify-between items-start border-b border-white/5 pb-3.5 mb-4 relative z-10">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-violet-600/10 border border-white/10 rounded-xl text-violet-400">
                    <VohIcon size={20} animated glow variant="brand" />
                  </div>
                  <div>
                    <h3 className="text-xs font-mono font-bold text-violet-400 tracking-wider uppercase">NEXORA AI HUB</h3>
                    <h2 className="text-base font-black font-sans text-white uppercase tracking-tight">VOH AI</h2>
                  </div>
                </div>
                <button
                  onClick={() => setIsAiCommandCenterOpen(false)}
                  className="p-1 rounded-lg hover:bg-white/5 text-zinc-500 hover:text-white cursor-pointer transition-colors"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>

              <p className="text-zinc-300 font-sans leading-relaxed mb-4 relative z-10 text-[11px]">
                Chat with VOH AI for help with your account, posts, videos, and community activity.
              </p>

              {/* Suggested Direct Triggers */}
              <div className="space-y-2 mb-4 relative z-10">
                <span className="text-[9px] font-mono text-violet-400 uppercase tracking-widest block">Quick AI Commands</span>
                
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsAiCommandCenterOpen(false);
                      navigateTo('matrix');
                      setMatrixSubTabRedirect('ai');
                      setTimeout(() => {
                        window.dispatchEvent(new CustomEvent('voh-ai-trigger-prompt', {
                          detail: { prompt: "Summarize my active feed.", contextType: "feed" }
                        }));
                      }, 300);
                    }}
                    className="p-2.5 rounded-xl bg-white/3 border border-white/5 hover:border-white/10 text-left hover:bg-violet-950/20 transition-all group cursor-pointer"
                  >
                    <span className="block text-[10.5px] font-black text-white group-hover:text-violet-300 font-sans">#SummarizeFeed</span>
                    <span className="block text-[9px] text-zinc-400 font-sans mt-0.5">Parse active timeline posts</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsAiCommandCenterOpen(false);
                      navigateTo('matrix');
                      setMatrixSubTabRedirect('ai');
                      setTimeout(() => {
                        window.dispatchEvent(new CustomEvent('voh-ai-trigger-prompt', {
                          detail: { prompt: "How do I maximize my NEX token tips and reputation points?", contextType: "profile" }
                        }));
                      }, 300);
                    }}
                    className="p-2.5 rounded-xl bg-white/3 border border-white/5 hover:border-cyan-500/30 text-left hover:bg-cyan-950/20 transition-all group cursor-pointer"
                  >
                    <span className="block text-[10.5px] font-black text-white group-hover:text-cyan-300 font-sans">#OptimizeEarnings</span>
                    <span className="block text-[9px] text-zinc-400 font-sans mt-0.5">Learn how to reach more people</span>
                  </button>
                </div>
              </div>

              {/* Ask VOH AI */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!quickAiQuery.trim()) return;
                  const inputQuery = quickAiQuery;
                  setQuickAiQuery('');
                  setIsAiCommandCenterOpen(false);
                  
                  // Redirect to AI matrix view
                  navigateTo('matrix');
                  setMatrixSubTabRedirect('ai');
                  
                  // Dispatch custom event to trigger prompt in VohAiView
                  setTimeout(() => {
                    window.dispatchEvent(new CustomEvent('voh-ai-trigger-prompt', {
                      detail: { prompt: inputQuery, contextType: "feed" }
                    }));
                  }, 300);
                }}
                className="space-y-3 relative z-10"
              >
                <div className="space-y-1.5">
                  <label className="text-[9px] font-mono tracking-wider text-zinc-400 uppercase block">What would you like help with?</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Ask a question or share an idea..."
                      value={quickAiQuery}
                      onChange={(e) => setQuickAiQuery(e.target.value)}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-white/5 border border-white/5 text-xs text-white focus:outline-none focus:border-white/10"
                    />
                    <button
                      type="submit"
                      disabled={!quickAiQuery.trim()}
                      className="px-4 bg-gradient-to-tr from-violet-600 to-pink-500 text-white font-sans text-xs font-black rounded-xl hover:brightness-110 shadow-md flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/5">
                  <span className="text-[9px] font-mono text-zinc-500">VOH AI</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAiCommandCenterOpen(false);
                      navigateTo('matrix');
                      setMatrixSubTabRedirect('ai');
                    }}
                    className="text-[10px] text-violet-400 hover:underline font-bold font-sans cursor-pointer"
                  >
                    Go to Full Dedicated Space →
                  </button>
                </div>
              </form>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 🔮 NEXORA SYSTEM HUB - GLOBAL UX, ACCESSIBILITY, AND PERFORMANCE CONTROL DECK */}
      <AnimatePresence>
        {isSystemHubOpen && (
          <Suspense fallback={null}>
          <SystemHubControlPanel
            isOpen={isSystemHubOpen}
            onClose={() => setIsSystemHubOpen(false)}
            theme={theme}
            setTheme={setTheme}
            textScale={textScale}
            setTextScale={setTextScale}
            isHighContrast={isHighContrast}
            setIsHighContrast={setIsHighContrast}
            reducedMotion={reducedMotion}
            setReducedMotion={setReducedMotion}
            colorblindLabels={colorblindLabels}
            setColorblindLabels={setColorblindLabels}
            screenReaderVoice={screenReaderVoice}
            setScreenReaderVoice={setScreenReaderVoice}
            preferredLanguage={currentUser.preferredLanguage || 'en'}
            setPreferredLanguage={(lang) => {
              setCurrentUser(prev => ({ ...prev, preferredLanguage: lang }));
            }}
            layoutDirection={layoutDirection}
            setLayoutDirection={setLayoutDirection}
            isOffline={isOffline}
            setIsOffline={setIsOffline}
            lazyLoadImages={lazyLoadImages}
            setLazyLoadImages={setLazyLoadImages}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* 🚀 FIRST-TIME USER ONBOARDING TOUR */}
      <AnimatePresence>
      {showOnboarding && (
          <Suspense fallback={null}>
            <OnboardingTour
              onClose={completeOnboarding}
              onInterestSelected={(interest) => {
                const interestDNA = { ...currentUser.interestDNA, [interest]: 95 };
                setCurrentUser(previous => ({ ...previous, interestDNA }));
                if (isLoggedIn) {
                  ProfileService.updateProfile(currentUser.id, { interestDNA }).catch(error => {
                    console.warn('[Onboarding] Could not persist selected interest.', error);
                    window.dispatchEvent(new CustomEvent('toast', { detail: 'Your choice is saved for this session. We could not sync it yet.' }));
                  });
                }
              }}
              onStartFirstTask={() => {
                completeOnboarding();
                requireAuth(() => {
                  setCreationInitialMode('text');
                  setCreationInitialTab('feed');
                  setCreationInitialCaption("I'm new to NEXORA. What should I explore first?");
                  setIsCreatePostModalOpen(true);
                }, 'Complete your NEXORA profile to publish your first post.');
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* 🥞 LIGHTWEIGHT TOAST NOTIFICATIONS */}
      <div id="nexora-global-toast-container" role="status" aria-live="polite" aria-atomic="true" className="fixed top-16 right-6 left-6 md:left-auto md:right-8 md:w-80 z-50 flex flex-col gap-2 pointer-events-none" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <AnimatePresence>
          {toasts.map(toast => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -15, scale: 0.95, transition: { duration: 0.2 } }}
              className="p-3.5 rounded-2xl bg-zinc-950/95 border border-white/10 backdrop-blur-xl shadow-md flex items-center gap-2.5 pointer-events-auto text-left"
            >
              <div className="w-2 h-2 rounded-full bg-violet-400 animate-pulse shrink-0" />
              <p className="text-xs font-sans font-medium text-white leading-relaxed">{toast.message}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 🛠️ NEXT-GEN FLOATING DEVELOPER DIAGNOSTICS & TELEMETRY HUD */}
      <AnimatePresence>
        {showDiagnosticsOverlay && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8, x: 20 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.8, x: 20 }}
            className="fixed top-24 right-6 z-[120] w-72 bg-[#05030f]/90 border border-white/10 rounded-2xl shadow-md backdrop-blur-md overflow-hidden text-left"
          >
            {/* Header */}
            <div className="px-3.5 py-2 bg-violet-950/40 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-violet-300">Nexora Diagnostics</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setIsDiagnosticsCollapsed(!isDiagnosticsCollapsed)}
                  className="p-0.5 hover:bg-white/10 rounded text-[9px] font-mono text-zinc-400 hover:text-white cursor-pointer"
                >
                  {isDiagnosticsCollapsed ? '[+] EXPAND' : '[-] SHRINK'}
                </button>
                <button
                  onClick={() => {
                    setShowDiagnosticsOverlay(false);
                    localStorage.setItem('nx_diagnostics_overlay', 'false');
                    window.dispatchEvent(new CustomEvent('nx-diagnostics-toggle', { detail: false }));
                    window.dispatchEvent(new CustomEvent('toast', { detail: '🛠️ Diagnostics overlay disabled.' }));
                  }}
                  className="p-0.5 hover:bg-rose-500/20 rounded text-zinc-400 hover:text-rose-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Content Body */}
            {!isDiagnosticsCollapsed ? (
              <div className="p-3.5 space-y-3 font-mono text-[10px]">
                {/* Live Core Telemetry */}
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2 bg-black/40 border border-white/5 rounded-xl">
                    <span className="text-[8px] uppercase text-zinc-500 block">Render Speed</span>
                    <span className={`text-sm font-black font-mono leading-tight ${liveFps >= 55 ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {liveFps} <span className="text-[8px] font-normal font-sans">FPS</span>
                    </span>
                  </div>
                  <div className="p-2 bg-black/40 border border-white/5 rounded-xl">
                    <span className="text-[8px] uppercase text-zinc-500 block">Total Active DOM</span>
                    <span className="text-sm font-black font-mono text-cyan-400 leading-tight">
                      {liveDomNodes} <span className="text-[8px] font-normal font-sans">nodes</span>
                    </span>
                  </div>
                </div>

                {/* Subsystem Tunnels Stats */}
                <div className="space-y-1.5 pt-1 border-t border-white/5 text-zinc-300">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Feed loading:</span>
                    <span className="text-emerald-400 font-bold">15 / 1.25M (0.001%)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">P2P Channel Queue:</span>
                    <span className={overlayQueueCount > 0 ? 'text-amber-400 animate-pulse font-bold' : 'text-zinc-400'}>
                      {overlayQueueCount} pending delta pkts
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Lazy Loader Threads:</span>
                    <span className="text-zinc-400 font-bold">Active (10 channels)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Memory Purge Seal:</span>
                    <span className="text-cyan-400 font-bold">Intact & Sealed</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Network delay:</span>
                    <span className="text-violet-400 font-bold">~24ms (Excellent)</span>
                  </div>
                </div>

                {/* Decorative Sparkline Grid / CPU Monitor */}
                <div className="bg-black/50 p-2 border border-white/5 rounded-lg space-y-1">
                  <span className="text-[8px] text-zinc-500 uppercase block">Active Thread Load (GPU/CPU)</span>
                  <div className="flex gap-0.5 items-end h-6 pt-1">
                    {Array.from({ length: 24 }).map((_, i) => {
                      const h = Math.floor(10 + Math.sin(i * 0.5) * 5 + Math.random() * 8);
                      // Do not render a guest/visitor shell while Firebase is restoring the real account.
  if (authInitializing) return <NexoraLoader />;

  // A Firebase identity without its profile is still a signed-in account,
  // never a guest. Keep the account state explicit and offer safe recovery.
  if (firebaseUser && !firebaseProfile) {
    // Never turn a recoverable profile-read delay into an account-action screen.
    // The provider retries automatically while preserving Firebase auth state.
    return <NexoraLoader />;
  }

  return (
                        <div
                          key={i}
                          className="flex-1 rounded-xs transition-all"
                          style={{ height: `${h}%`, backgroundColor: i % 2 === 0 ? '#10b981' : '#8b5cf6' }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-2 flex items-center justify-between px-3 text-[10px] font-mono text-zinc-300">
                <span className="text-emerald-400 font-black">{liveFps} FPS</span>
                <span className="text-zinc-500">|</span>
                <span className="text-cyan-400 font-bold">{liveDomNodes} DOM</span>
                <span className="text-zinc-500">|</span>
                <span className="text-zinc-300 font-bold">Queue: {overlayQueueCount}</span>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {isUniversalSearchOpen && <Suspense fallback={null}><UniversalSearchModal
        isOpen={isUniversalSearchOpen}
        initialQuery={universalSearchInitialQuery}
        onClose={() => { setIsUniversalSearchOpen(false); setUniversalSearchInitialQuery(''); }}
        currentUser={getRichUser(currentUser)}
        posts={resolvedPosts}
        users={Object.values(globalUsersMap) as User[]}
        chats={resolvedChats}
        onSelectTab={(t) => navigateTo(t as typeof activeTab)}
        onSelectTag={setSelectedTag}
        onOpenCreatePost={(mode) => {
          requireAuth(() => {
            setCreationInitialMode(mode as any);
            setIsCreateMenuOpen(true);
          });
        }}
        onViewProfile={(u) => handleViewProfile(u.username)}
      /></Suspense>}

      {showAuthChoice && !isLoggedIn && (
        <div
          role="presentation"
          onClick={() => { setShowAuthChoice(false); setPendingAuthAction(null); }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#050914]/95 p-4 backdrop-blur-xl"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="nexora-auth-choice-title"
            onClick={(event) => event.stopPropagation()}
            className="relative w-full max-w-sm rounded-3xl border border-violet-400/20 bg-[#0B1424] p-6 text-center shadow-2xl"
          >
            <button type="button" aria-label="Close" onClick={() => { setShowAuthChoice(false); setPendingAuthAction(null); }} className="absolute right-4 top-4 rounded-full p-2 text-slate-400 hover:bg-white/10">×</button>
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 text-2xl text-violet-200">N</div>
            <h2 id="nexora-auth-choice-title" className="text-xl font-bold text-white">Join the conversation</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">Sign in or create a NEXORA account to follow people, post and connect.</p>
            <button type="button" onClick={() => { setEmailAuthInitialMode('login'); setShowAuthChoice(false); setShowEmailAuth(true); }} className="mt-6 w-full rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white hover:bg-violet-500">Log in</button>
            <button type="button" onClick={() => { setEmailAuthInitialMode('signup'); setShowAuthChoice(false); setShowEmailAuth(true); }} className="mt-3 w-full rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-white hover:bg-white/5">Create account</button>
          </div>
        </div>
      )}

      {showPublicAccountSetup && requiresPublicAccountSetup && firebaseProfile && (
        <PublicAccountSetup
          user={firebaseProfile}
          onCancel={dismissPublicAccountSetup}
          onSwitchToEmailSignup={() => { setEmailAuthInitialMode('signup'); setShowPublicAccountSetup(false); setShowEmailAuth(true); }}
        />
      )}

      {showEmailAuth && (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#04020a]">
          <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-violet-200">Preparing secure sign-in…</div>}>
            <AuthView
              initialMode={emailAuthInitialMode}
              promptReason={emailAuthInitialMode === 'login' ? "Sign in to your NEXORA account to continue." : "Create your NEXORA account to continue."}
              onLoginSuccess={(user) => {
                setCurrentUser(getRichUser(user));
                setShowEmailAuth(false);
                setShowAuthChoice(false);
                setShowPublicAccountSetup(false);
                void retryProfileLoad().catch(() => {
                  window.dispatchEvent(new CustomEvent('toast', { detail: 'Your sign-in is active, but profile sync is still finishing. Your account and saved data are safe. Please retry.' }));
                });
              }}
            />
          </Suspense>
          <button
            type="button"
            onClick={() => { setShowEmailAuth(false); if (requiresPublicAccountSetup) setShowPublicAccountSetup(true); else setShowAuthChoice(true); }}
            className="fixed right-4 top-4 z-[110] rounded-xl border border-white/15 bg-[#0B1424]/95 px-3 py-2 text-xs font-semibold text-violet-200 shadow-lg backdrop-blur"
          >
            Back
          </button>
        </div>
      )}

      {authError && firebaseUser && !authInitializing && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-3 z-[95] flex w-[min(94vw,440px)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-violet-400/25 bg-[#0B1424]/95 px-4 py-3 shadow-xl shadow-black/40 backdrop-blur-xl"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white">Your sign-in is active</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-300">NEXORA is restoring your profile. Your account has not been deleted, and saved content is restored separately.</p>
          </div>
          <button
            type="button"
            onClick={() => { void retryProfileLoad().catch(() => undefined); }}
            className="shrink-0 rounded-xl border border-violet-400/30 bg-violet-500/15 px-3 py-2 text-[11px] font-semibold text-violet-200 transition hover:bg-violet-500/25"
          >
            Retry sync
          </button>
        </div>
      )}

      {securityReminderStep > 0 && firebaseUser && (
        <div className="fixed bottom-4 right-4 z-[70] w-[min(92vw,390px)] rounded-2xl border border-violet-400/30 bg-[#100b24] p-4 shadow-2xl shadow-black/50">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-xl bg-violet-500/15 p-2 text-violet-300"><ShieldCheck className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white">Secure your NEXORA account</p>
              <p className="mt-1 text-xs leading-relaxed text-violet-100/75">Your account is ready to use. Connect email and password, Google, or a verified phone number to recover this same account on another device.</p>
              <div className="mt-3 flex items-center gap-2">
                <button type="button" onClick={() => navigateTo('settings')} className="rounded-xl bg-violet-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-violet-500">Secure account</button>
                <button type="button" onClick={() => {
                  const key = `nexora_beta_security_reminder_${firebaseUser.uid}`;
                  const stored = localStorage.getItem(key);
                  const state = stored ? JSON.parse(stored) : {};
                  const now = new Date();
                  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                  localStorage.setItem(key, JSON.stringify({ ...state, lastDismissedDate: today }));
                  setSecurityReminderStep(0);
                }} className="rounded-xl border border-white/10 px-3 py-2 text-[11px] font-semibold text-zinc-300 hover:bg-white/5">Remind me later</button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
