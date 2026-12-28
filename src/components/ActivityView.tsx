import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, onSnapshot, orderBy, limit, doc, deleteDoc, updateDoc, writeBatch, getDocs, startAfter } from 'firebase/firestore';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { User, Notification } from '../types';
import OriginAttributionInbox from './OriginAttributionInbox';
import { Bell, Shield, Star, Award, Zap, Heart, MessageSquare, UserCheck, Users, Trash2, ArrowUpRight, RefreshCw, Radio, Gift, Brain, Scale, Check, Mail } from 'lucide-react';
import { matchesActivityCategory } from '../utils/activityCategories';
import { parseNotificationDate } from '../utils/notificationTime';
import { addFollow } from '../services/dataService';


interface ActivityViewProps {
  currentUser: User;
}

export default function ActivityView({ currentUser }: ActivityViewProps) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [olderNotifications, setOlderNotifications] = useState<Notification[]>([]);
  const [pageCursor, setPageCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [olderLoadError, setOlderLoadError] = useState('');
  const hasLoadedOlderRef = useRef(false);
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'All' | 'Account' | 'Creator' | 'Live' | 'Messages' | 'Comments' | 'Mentions' | 'Sparks' | 'Reposts' | 'Followers' | 'Circles'>('All');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [expandedNotificationId, setExpandedNotificationId] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);
  const [followBackPending, setFollowBackPending] = useState<string[]>([]);
  const [followedBackIds, setFollowedBackIds] = useState<string[]>([]);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!db || !uid || uid !== currentUser.id) {
      setNotifications([]);
      setOlderNotifications([]);
      setPageCursor(null);
      setHasMoreOlder(false);
      setOlderLoadError('');
      hasLoadedOlderRef.current = false;
      setLoadError('Sign in to see your notifications.');
      setIsLoading(false);
      return;
    }

    setOlderNotifications([]);
    setPageCursor(null);
    setHasMoreOlder(false);
    setOlderLoadError('');
    hasLoadedOlderRef.current = false;

    const q = query(
      collection(db, 'users', uid, 'notifications'),
      orderBy('timestamp', 'desc'),
      limit(100)
    );

    setLoadError('');
    setIsLoading(true);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const notifs: Notification[] = [];
      snapshot.forEach(doc => {
        notifs.push({ id: doc.id, ...doc.data() } as Notification);
      });
      setNotifications(notifs);
      if (!hasLoadedOlderRef.current) {
        setPageCursor(snapshot.docs[snapshot.docs.length - 1] || null);
        setHasMoreOlder(snapshot.size === 100);
      }
      setLoadError('');
      setIsLoading(false);
    }, (error: any) => {
      console.warn('[ActivityView] Notifications snapshot error; details redacted.');
      setIsLoading(false);
      setLoadError(error?.code === 'permission-denied'
        ? 'You can’t view these notifications.'
        : 'Notifications couldn’t load. Check your connection and try again.');
    });

    return () => unsubscribe();
  }, [currentUser.id, retryVersion]);

  const allNotifications = useMemo(() => {
    const byId = new Map<string, Notification>();
    [...olderNotifications, ...notifications].forEach(notification => byId.set(notification.id, notification));
    return [...byId.values()].sort((a, b) =>
      (parseNotificationDate(b.timestamp)?.getTime() ?? 0) - (parseNotificationDate(a.timestamp)?.getTime() ?? 0));
  }, [notifications, olderNotifications]);

  useEffect(() => {
    setFollowBackPending([]);
    setFollowedBackIds([]);
  }, [currentUser.id]);

  const filteredNotifications = useMemo(
    () => allNotifications.filter(notification => matchesActivityCategory(notification, activeTab) && (!unreadOnly || !notification.isRead)),
    [allNotifications, activeTab, unreadOnly],
  );

  // A device push can deep-link directly to the saved inbox item.
  useEffect(() => {
    if (isLoading || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const notificationId = params.get('nxPushNotification');
    if (!notificationId) return;
    const target = notifications.find(notification => notification.id === notificationId);
    if (target) {
      setExpandedNotificationId(notificationId);
      if (!target.isRead && db && auth.currentUser?.uid === currentUser.id) {
        void updateDoc(doc(db, 'users', currentUser.id, 'notifications', notificationId), { isRead: true })
          .catch(() => console.warn('[ActivityView] Push-opened notification could not be marked read.'));
      }
    }
    params.delete('nxPushNotification');
    const remaining = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`);
  }, [notifications, isLoading, currentUser.id]);

  const unreadCount = allNotifications.filter(notification => !notification.isRead).length;

  const markAllAsRead = async () => {
    if (!db || !auth.currentUser || auth.currentUser.uid !== currentUser.id || isMarkingAllRead) return;
    const unread = allNotifications.filter(notification => !notification.isRead);
    if (!unread.length) return;
    setIsMarkingAllRead(true);
    try {
      // Chunk writes below Firestore's 500-operation batch limit. The inbox
      // may contain many pages, so keep each committed page reflected locally.
      for (let offset = 0; offset < unread.length; offset += 450) {
        const chunk = unread.slice(offset, offset + 450);
        const batch = writeBatch(db);
        chunk.forEach(notification => batch.update(
          doc(db, 'users', currentUser.id, 'notifications', notification.id),
          { isRead: true },
        ));
        await batch.commit();
        const committedIds = new Set(chunk.map(notification => notification.id));
        setOlderNotifications(previous => previous.map(notification => committedIds.has(notification.id)
          ? { ...notification, isRead: true }
          : notification));
      }
    } catch {
      console.warn('[ActivityView] Mark-all-read operation failed.');
    } finally {
      setIsMarkingAllRead(false);
    }
  };

  const handleFollowBack = async (notification: Notification) => {
    const actorId = notification.userId;
    if (!actorId || actorId === 'multiple' || actorId === currentUser.id
      || followedBackIds.includes(actorId) || followBackPending.includes(actorId)) return;
    setFollowBackPending(previous => [...previous, actorId]);
    try {
      await addFollow(currentUser.id, actorId);
      setFollowedBackIds(previous => [...previous, actorId]);
    } catch {
      console.warn('[ActivityView] Follow-back action failed.');
    } finally {
      setFollowBackPending(previous => previous.filter(id => id !== actorId));
    }
  };

  const loadOlderNotifications = async () => {
    if (!db || !auth.currentUser || auth.currentUser.uid !== currentUser.id || !pageCursor || !hasMoreOlder || isLoadingOlder) return;
    hasLoadedOlderRef.current = true;
    setIsLoadingOlder(true);
    setOlderLoadError('');
    try {
      const olderQuery = query(
        collection(db, 'users', currentUser.id, 'notifications'),
        orderBy('timestamp', 'desc'),
        startAfter(pageCursor),
        limit(50),
      );
      const snapshot = await getDocs(olderQuery);
      const page = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as Notification));
      setOlderNotifications(previous => {
        const byId = new Map(previous.map(notification => [notification.id, notification]));
        page.forEach(notification => byId.set(notification.id, notification));
        return [...byId.values()];
      });
      setPageCursor(snapshot.docs[snapshot.docs.length - 1] || pageCursor);
      setHasMoreOlder(snapshot.size === 50);
    } catch {
      setOlderLoadError('Older activity couldn’t load. Please try again.');
    } finally {
      setIsLoadingOlder(false);
    }
  };

  const groupedNotifications = useMemo(() => {
    const groups: Record<string, Notification[]> = {};
    const now = new Date();
    const today = now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = yesterday.toDateString();

    filteredNotifications.forEach(notif => {
        const date = parseNotificationDate(notif.timestamp);
        let dateKey = date ? date.toDateString() : 'Earlier';
        if (dateKey === today) dateKey = 'Today';
        else if (dateKey === yesterdayStr) dateKey = 'Yesterday';
        
        if (!groups[dateKey]) groups[dateKey] = [];
        groups[dateKey].push(notif);
    });

    return Object.entries(groups).sort((a, b) => {
        if (a[0] === 'Today') return -1;
        if (b[0] === 'Today') return 1;
        if (a[0] === 'Yesterday') return -1;
        if (b[0] === 'Yesterday') return 1;
        const aTime = parseNotificationDate(a[1][0].timestamp)?.getTime() ?? Number.NEGATIVE_INFINITY;
        const bTime = parseNotificationDate(b[1][0].timestamp)?.getTime() ?? Number.NEGATIVE_INFINITY;
        return bTime - aTime;
    });
  }, [filteredNotifications]);

  const getIcon = (type: string) => {
    switch (type) {
      case 'like':
      case 'spark':
      case 'spark_received':
      case 'post_spark': return <Zap className="w-5 h-5 text-violet-300 fill-violet-300/15" />;
      case 'comment':
      case 'reply':
      case 'comment_reply': return <MessageSquare className="w-5 h-5 text-violet-400" />;
      case 'mention': return <MessageSquare className="w-5 h-5 text-amber-300" />;
      case 'comment_like': return <Heart className="w-5 h-5 text-pink-400 fill-pink-400/15" />;
      case 'follow':
      case 'new_follower': return <UserCheck className="w-5 h-5 text-emerald-400" />;
      case 'message':
      case 'new_message': return <MessageSquare className="w-5 h-5 text-sky-300" />;
      case 'circle_join':
      case 'community_join': return <Users className="w-5 h-5 text-violet-300" />;
      case 'mission_milestone': return <Award className="w-5 h-5 text-amber-500" />;
      case 'quote':
      case 'repost': return <ArrowUpRight className="w-5 h-5 text-violet-300" />;
      case 'pulse_alert': return <Radio className="w-5 h-5 text-rose-300" />;
      case 'gift': return <Gift className="w-5 h-5 text-amber-300" />;
      case 'ai_recommendation': return <Brain className="w-5 h-5 text-violet-300" />;
      case 'origin_attribution': return <Scale className="w-5 h-5 text-sky-300" />;
      case 'reputation_milestone': return <Star className="w-5 h-5 text-yellow-400" />;
      case 'system':
      case 'security': return <Shield className="w-5 h-5 text-cyan-400" />;
      default: return <Bell className="w-5 h-5 text-zinc-400" />;
    }
  };

  const deleteNotification = async (id: string) => {
    if (!db || !auth.currentUser || auth.currentUser.uid !== currentUser.id) return;
    try {
      await deleteDoc(doc(db, 'users', currentUser.id, 'notifications', id));
      setOlderNotifications(previous => previous.filter(notification => notification.id !== id));
    } catch {
      console.warn('[ActivityView] Notification delete failed.');
    }
  };

  const markAsRead = async (id: string) => {
    if (!db || !auth.currentUser || auth.currentUser.uid !== currentUser.id) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.id, 'notifications', id), { isRead: true });
      setOlderNotifications(previous => previous.map(notification => notification.id === id ? { ...notification, isRead: true } : notification));
    } catch {
      console.warn('[ActivityView] Notification read update failed.');
    }
  };

  const toggleNotificationRead = async (notification: Notification) => {
    if (!db || !auth.currentUser || auth.currentUser.uid !== currentUser.id) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.id, 'notifications', notification.id), {
        isRead: !notification.isRead,
      });
      setOlderNotifications(previous => previous.map(item => item.id === notification.id ? { ...item, isRead: !notification.isRead } : item));
    } catch {
      console.warn('[ActivityView] Notification read-state toggle failed.');
    }
  };

  const openNotification = (notification: Notification) => {
    if (!notification.isRead) void markAsRead(notification.id);
    const type = String(notification.type || '').toLowerCase();
    const targetId = String(notification.targetId || '');
    const actionType = notification.actionType;
    if (type === 'security' || targetId === 'account-security') {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'settings' } }));
      window.dispatchEvent(new CustomEvent('nexora-open-settings', { detail: { section: 'security' } }));
      return;
    }
    if ((type === 'pulse_alert' || actionType === 'join_live') && targetId) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'live' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-live', { detail: { sessionId: targetId } })), 650);
      return;
    }
    if ((['message', 'chat', 'new_message', 'message_request'].includes(type) || actionType === 'open_chat') && targetId) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'inbox' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: targetId } })), 500);
      return;
    }
    if ((['comment', 'comment_reply', 'reply', 'comment_like', 'mention', 'spark', 'spark_received', 'like', 'post_spark', 'repost', 'quote'].includes(type) || actionType === 'view_post' || actionType === 'reply') && targetId) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'feed' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-post', {
        detail: { postId: targetId, focusComment: ['comment', 'comment_reply', 'reply', 'comment_like', 'mention'].includes(type) },
      })), 650);
      return;
    }
    if ((['follow', 'new_follower', 'profile_view'].includes(type) || actionType === 'view_profile') && notification.userId) {
      window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userId: notification.userId } }));
      return;
    }
    if (['circle_join', 'community_join', 'circle_invite', 'community_invite', 'community', 'circle_announcement', 'community_announcement'].includes(type) || actionType === 'join_community') {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'communities' } }));
      return;
    }
    setExpandedNotificationId(current => current === notification.id ? null : notification.id);
  };

  return (
    <div className="flex flex-col h-full bg-[#0A0A0A] text-white">
      <OriginAttributionInbox />
      {/* Tabs */}
      <div className="sticky top-0 z-10 flex items-center border-b border-white/[0.06] bg-[#0A0A0A]/90 backdrop-blur-xl">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
        {(['All', 'Account', 'Creator', 'Live', 'Messages', 'Comments', 'Mentions', 'Sparks', 'Reposts', 'Followers', 'Circles'] as const).map(tab => {
          const unread = notifications.filter(n => !n.isRead && matchesActivityCategory(n, tab)).length;
          return (
            <button key={tab} onClick={() => setActiveTab(tab)}
              aria-pressed={activeTab === tab}
              className={`relative shrink-0 px-3 py-3.5 text-[12px] font-medium tracking-wide transition-colors ${activeTab === tab ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'}`}>
              {tab}{unread > 0 && <span className="ml-1 text-[10px] text-violet-300">{unread > 99 ? '99+' : unread}</span>}
              {activeTab === tab && <motion.div className="absolute bottom-0 left-2 right-2 h-0.5 bg-violet-400 rounded-t-full" layoutId="activeTab" />}
            </button>
          );
        })}
        </div>
        <button type="button" onClick={() => setUnreadOnly(value => !value)} aria-pressed={unreadOnly} className={`mr-1 rounded-full px-2.5 py-2 text-[10px] font-semibold transition-colors ${unreadOnly ? 'bg-violet-500/15 text-violet-200' : 'text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200'}`}>Unread{unreadCount > 0 ? ` ${unreadCount > 99 ? '99+' : unreadCount}` : ''}</button>
        <button type="button" onClick={() => void markAllAsRead()} disabled={unreadCount === 0 || isMarkingAllRead} aria-label="Mark all notifications as read" className="mr-2 rounded-full px-3 py-2 text-[10px] font-semibold text-violet-300 transition-colors hover:bg-violet-400/10 hover:text-white disabled:cursor-not-allowed disabled:text-zinc-600 whitespace-nowrap">{isMarkingAllRead ? 'Marking…' : 'Read all'}</button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-2">
        {isLoading ? (
          <div role="status" className="flex h-full items-center justify-center p-6 text-sm text-zinc-400">Loading notifications…</div>
        ) : loadError ? (
          <div role="status" className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
            <Shield className="h-8 w-8 text-zinc-600" />
            <p className="max-w-sm text-sm text-zinc-300">{loadError}</p>
            <button type="button" onClick={() => { setIsLoading(true); setRetryVersion(version => version + 1); }} className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-violet-300 transition-colors hover:bg-white/[0.04] hover:text-white">
              <RefreshCw className="h-3.5 w-3.5" /> Try again
            </button>
          </div>
        ) : groupedNotifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-4">
            <div className="w-20 h-20 nx-surface rounded-full flex items-center justify-center">
              <Bell className="w-10 h-10 text-zinc-700" />
            </div>
            <div className='space-y-1'>
                <p className="text-white text-lg font-bold">{unreadOnly ? 'You’re all caught up.' : activeTab === 'All' ? 'You’re all caught up.' : `No ${activeTab.toLowerCase()} activity yet.`}</p>
                <p className="text-zinc-500 text-sm max-w-[250px]">{unreadOnly ? 'There are no unread notifications in this view.' : activeTab === 'All' ? "When people interact with you, you’ll see everything here." : `New ${activeTab.toLowerCase()} notifications will appear here.`}</p>
            </div>
          </div>
        ) : (
          groupedNotifications.map(([date, notifs]) => (
            <div key={date} className="mt-4">
              <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-wider px-4 mb-2">{date}</h2>
              {notifs.map(notif => (
                <motion.div 
                  key={notif.id} 
                  className={`relative flex items-start gap-3 border-b border-white/[0.055] px-3 py-4 transition-colors hover:bg-white/[0.025] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-violet-400/50 group ${!notif.isRead ? 'bg-violet-500/[0.035]' : ''}`} 
                  onClick={() => openNotification(notif)}
                  role="group"
                  tabIndex={0}
                  aria-expanded={expandedNotificationId === notif.id}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      openNotification(notif);
                    }
                  }}
                  layout
                >
                  <div className="relative mt-0.5 grid size-10 shrink-0 place-items-center rounded-full border border-white/[0.055] bg-white/[0.025]">
                    {notif.avatar ? <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(notif.avatar))} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full rounded-full object-cover" /> : getIcon(notif.type)}
                    {!notif.isRead && <div className="absolute -top-1 -right-1 w-3 h-3 bg-violet-500 rounded-full ring-2 ring-[#05030f]" />}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-zinc-200">
                        <span className="font-bold text-white">{notif.actorName || notif.username || 'NEXORA'} </span>
                        {expandedNotificationId === notif.id || notif.content.length <= 100
                          ? (notif.content || 'You have a new NEXORA update.')
                          : String(notif.content).slice(0, 100) + '…'}
                    </p>
                    <p className="text-xs text-zinc-500 mt-1">
                      {parseNotificationDate(notif.timestamp)?.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) || 'Time unavailable'}
                      <span className="ml-2 inline-flex items-center gap-1 text-violet-300">{(notif as any).targetId ? 'Open' : expandedNotificationId === notif.id ? 'Close details' : 'Open details'}{(notif as any).targetId && <ArrowUpRight className="h-3 w-3" />}</span>
                    </p>
                    {['follow', 'new_follower'].includes(String(notif.type)) && notif.userId
                      && notif.userId !== currentUser.id && notif.userId !== 'multiple' && (
                      <button
                        type="button"
                        onClick={(event) => { event.stopPropagation(); void handleFollowBack(notif); }}
                        disabled={followBackPending.includes(notif.userId) || followedBackIds.includes(notif.userId)}
                        className="mt-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1.5 text-[10px] font-semibold text-violet-200 transition-colors hover:bg-violet-500/20 disabled:cursor-default disabled:opacity-60"
                      >
                        {followBackPending.includes(notif.userId) ? 'Following…' : followedBackIds.includes(notif.userId) ? 'Following' : 'Follow back'}
                      </button>
                    )}
                  </div>
                  <button type="button" onClick={(event) => { event.stopPropagation(); void toggleNotificationRead(notif); }} aria-label={notif.isRead ? 'Mark as unread' : 'Mark as read'} title={notif.isRead ? 'Mark as unread' : 'Mark as read'} className="mt-0.5 rounded-full p-2 text-zinc-600 transition-colors hover:bg-white/[0.04] hover:text-violet-200 focus-visible:text-violet-200">
                    {notif.isRead ? <Mail className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); deleteNotification(notif.id); }} aria-label="Delete notification" className="mt-0.5 rounded-full p-2 text-zinc-600 opacity-70 transition-colors hover:bg-white/[0.04] hover:text-red-300 focus-visible:opacity-100 focus-visible:text-red-300 group-hover:opacity-100">
                    <Trash2 className='h-4 w-4'/>
                  </button>
                </motion.div>
              ))}
            </div>
          ))
        )}
        {!isLoading && !loadError && (hasMoreOlder || olderLoadError) && (
          <div className="flex flex-col items-center gap-2 px-4 py-6">
            {olderLoadError && <p role="status" className="text-xs text-amber-200/80">{olderLoadError}</p>}
            <button type="button" onClick={() => void loadOlderNotifications()} disabled={isLoadingOlder || !hasMoreOlder} className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-violet-300 transition-colors hover:bg-white/[0.04] disabled:opacity-50">
              {isLoadingOlder ? 'Loading older activity…' : olderLoadError ? 'Try loading again' : 'Load older activity'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
