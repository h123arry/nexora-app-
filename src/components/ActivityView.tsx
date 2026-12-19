import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, onSnapshot, orderBy, limit, doc, deleteDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { User, Notification } from '../types';
import OriginAttributionInbox from './OriginAttributionInbox';
import { Bell, Shield, Star, Award, Zap, Heart, MessageSquare, UserCheck, Users, MoreVertical, Trash2 } from 'lucide-react';

interface ActivityViewProps {
  currentUser: User;
}

export default function ActivityView({ currentUser }: ActivityViewProps) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'All' | 'Account' | 'Messages' | 'Comments' | 'Sparks' | 'Followers' | 'Circles'>('All');
  const [expandedNotificationId, setExpandedNotificationId] = useState<string | null>(null);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!db || !uid || uid !== currentUser.id) {
      setNotifications([]);
      setLoadError('Sign in to see your notifications.');
      setIsLoading(false);
      return;
    }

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
  }, [currentUser.id]);

  const filteredNotifications = useMemo(() => {
    const types: Record<typeof activeTab, string[]> = {
      All: [],
      Account: ['system', 'security', 'verification', 'account', 'password_reset', 'email_verification'],
      Messages: ['message', 'new_message', 'message_request'],
      Comments: ['comment', 'comment_like', 'reply', 'mention'],
      Sparks: ['like', 'spark', 'post_spark', 'spark_received'],
      Followers: ['follow', 'new_follower'],
      Circles: ['circle_join', 'community_join', 'circle_invite', 'community_invite'],
    };
    return activeTab === 'All' ? notifications : notifications.filter(notification =>
      types[activeTab].includes(String(notification.type || '').toLowerCase())
      || String((notification as any).category || '').toLowerCase() === activeTab.toLowerCase()
    );
  }, [notifications, activeTab]);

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

  const unreadCount = notifications.filter(notification => !notification.isRead).length;

  const markAllAsRead = async () => {
    const unread = notifications.filter(notification => !notification.isRead);
    await Promise.all(unread.map(notification => markAsRead(notification.id)));
  };

  const groupedNotifications = useMemo(() => {
    const groups: Record<string, Notification[]> = {};
    const now = new Date();
    const today = now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = yesterday.toDateString();

    filteredNotifications.forEach(notif => {
        const date = new Date(notif.timestamp);
        let dateKey = date.toDateString();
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
        return new Date(b[1][0].timestamp).getTime() - new Date(a[1][0].timestamp).getTime();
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
      case 'comment_reply':
      case 'mention': return <MessageSquare className="w-5 h-5 text-violet-400" />;
      case 'comment_like': return <Heart className="w-5 h-5 text-pink-400 fill-pink-400/15" />;
      case 'follow':
      case 'new_follower': return <UserCheck className="w-5 h-5 text-emerald-400" />;
      case 'message':
      case 'new_message': return <MessageSquare className="w-5 h-5 text-sky-300" />;
      case 'circle_join':
      case 'community_join': return <Users className="w-5 h-5 text-violet-300" />;
      case 'mission_milestone': return <Award className="w-5 h-5 text-amber-500" />;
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
    } catch {
      console.warn('[ActivityView] Notification delete failed.');
    }
  };

  const markAsRead = async (id: string) => {
    if (!db || !auth.currentUser || auth.currentUser.uid !== currentUser.id) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.id, 'notifications', id), { isRead: true });
    } catch {
      console.warn('[ActivityView] Notification read update failed.');
    }
  };

  const openNotification = (notification: Notification) => {
    if (!notification.isRead) void markAsRead(notification.id);
    const type = String(notification.type || '').toLowerCase();
    const targetId = String((notification as any).targetId || '');
    if (['message', 'chat', 'new_message', 'message_request'].includes(type) && targetId) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'inbox' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-chat', { detail: { chatId: targetId } })), 500);
      return;
    }
    if (['comment', 'comment_reply', 'reply', 'comment_like', 'mention', 'spark', 'spark_received', 'like', 'post_spark', 'repost'].includes(type) && targetId) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'feed' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-post', {
        detail: { postId: targetId, focusComment: ['comment', 'comment_reply', 'reply', 'comment_like', 'mention'].includes(type) },
      })), 650);
      return;
    }
    if (['follow', 'new_follower', 'profile_view'].includes(type) && notification.userId) {
      window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userId: notification.userId } }));
      return;
    }
    if (['circle_join', 'community_join', 'circle_invite', 'community_invite'].includes(type)) {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'communities' } }));
      return;
    }
    setExpandedNotificationId(current => current === notification.id ? null : notification.id);
  };

  return (
    <div className="flex flex-col h-full bg-[#0A0A0A] text-white">
      <OriginAttributionInbox />
      {/* Tabs */}
      <div className="flex items-center border-b border-zinc-800 sticky top-0 bg-[#0A0A0A]/80 backdrop-blur-md z-10">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
        {(['All', 'Account', 'Messages', 'Comments', 'Sparks', 'Followers', 'Circles'] as const).map(tab => {
          const types: Record<typeof tab, string[]> = {
            All: [],
            Account: ['system', 'security', 'verification', 'account', 'password_reset', 'email_verification'],
            Messages: ['message', 'new_message', 'message_request'],
            Comments: ['comment', 'comment_like', 'reply', 'mention'],
            Sparks: ['like', 'spark', 'post_spark', 'spark_received'],
            Followers: ['follow', 'new_follower'],
            Circles: ['circle_join', 'community_join', 'circle_invite', 'community_invite'],
          };
          const unread = notifications.filter(n => !n.isRead && (tab === 'All'
            || types[tab].includes(String(n.type || '').toLowerCase())
            || String((n as any).category || '').toLowerCase() === tab.toLowerCase())).length;
          return (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`relative shrink-0 px-3 py-4 text-xs font-semibold transition-colors ${activeTab === tab ? 'text-violet-300' : 'text-zinc-500'}`}>
              {tab}{unread > 0 && <span className="ml-1 text-[10px] text-violet-300">{unread > 99 ? '99+' : unread}</span>}
              {activeTab === tab && <motion.div className="absolute bottom-0 left-2 right-2 h-0.5 bg-violet-400 rounded-t-full" layoutId="activeTab" />}
            </button>
          );
        })}
        </div>
        <button type="button" onClick={() => void markAllAsRead()} disabled={unreadCount === 0} className="px-2 py-2 text-[10px] font-semibold text-violet-300 hover:text-white disabled:text-zinc-600 disabled:cursor-not-allowed whitespace-nowrap">Mark read</button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-2">
        {isLoading ? (
          <div role="status" className="flex h-full items-center justify-center p-6 text-sm text-zinc-400">Loading notifications…</div>
        ) : loadError ? (
          <div role="status" className="flex flex-col items-center justify-center h-full p-6 text-center space-y-3">
            <Shield className="h-8 w-8 text-zinc-600" />
            <p className="max-w-sm text-sm text-zinc-300">{loadError}</p>
          </div>
        ) : groupedNotifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full p-6 text-center space-y-4">
            <div className="w-20 h-20 nx-surface rounded-full flex items-center justify-center">
              <Bell className="w-10 h-10 text-zinc-700" />
            </div>
            <div className='space-y-1'>
                <p className="text-white text-lg font-bold">{activeTab === 'All' ? 'You’re all caught up.' : `No ${activeTab.toLowerCase()} activity yet.`}</p>
                <p className="text-zinc-500 text-sm max-w-[250px]">{activeTab === 'All' ? "When people interact with you, you’ll see everything here." : `New ${activeTab.toLowerCase()} notifications will appear here.`}</p>
            </div>
          </div>
        ) : (
          groupedNotifications.map(([date, notifs]) => (
            <div key={date} className="mt-4">
              <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-wider px-4 mb-2">{date}</h2>
              {notifs.map(notif => (
                <motion.div 
                  key={notif.id} 
                  className={`p-4 mb-2 nx-surface border border-white/5 flex gap-4 items-start hover:border-white/10 rounded-2xl transition-colors group ${!notif.isRead ? 'ring-1 ring-violet-500/20' : ''}`} 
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
                  <div className="p-2 bg-white/5 rounded-full shrink-0 relative">
                    {getIcon(notif.type)}
                    {!notif.isRead && <div className="absolute -top-1 -right-1 w-3 h-3 bg-violet-500 rounded-full ring-2 ring-[#05030f]" />}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-zinc-200">
                        <span className="font-bold text-white">{notif.username} </span>
                        {expandedNotificationId === notif.id || notif.content.length <= 100
                          ? notif.content
                          : `${notif.content.slice(0, 100)}…`}
                    </p>
                    <p className="text-xs text-zinc-500 mt-1">
                      {new Date(notif.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                      <span className="ml-2 text-violet-300">{(notif as any).targetId ? 'Open' : expandedNotificationId === notif.id ? 'Close details' : 'Open details'}</span>
                    </p>
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); deleteNotification(notif.id); }} aria-label="Delete notification" className="p-2 text-zinc-500 hover:text-red-400 focus:text-red-400 transition-colors">
                    <Trash2 className='w-4 h-4'/>
                  </button>
                </motion.div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
