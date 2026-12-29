import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, Plus, Users, Check, CheckCheck, Send, MessageSquare, 
  ArrowLeft, ChevronUp, ChevronDown, ShieldCheck, User as UserIcon, X, Sparkles,
  Paperclip, Image as ImageIcon, Video, Mic, Smile, MoreVertical,
  Phone, Archive, Pin, Trash2, Quote, Eye, EyeOff, Volume2, Pause, Play, Download, Bell, BellOff, Star
} from 'lucide-react';
import { User, Chat, ExtendedMessage } from '../types';
import { db } from '../lib/firebase';
import { setInboxChatPreference, watchInboxPreferences } from '../services/firebase/inboxPreferencesService';
import { watchInboxChats } from '../services/firebase/chatDirectoryService';
import { createGroupChat } from '../services/firebase/groupChatService';
import { createMessageRequest, resolveMessageRequest } from '../services/firebase/messageRequestService';
import { auth } from '../services/firebase/config';
import CreateGroupChatModal from './CreateGroupChatModal';
import GroupChatDetailsModal from './GroupChatDetailsModal';
import { getTranslations } from '../utils/translations';
import { uploadPrivateChatMediaFile, resolvePrivateChatMedia } from '../services/firebase/storageService';
import { aggregateMessageReactions, isSupportedOutgoingMediaType, serializeOutgoingMessage, toggleMessageReaction } from '../utils/messageSerialization';
import { shouldAdvanceMessageReceipt } from '../utils/messageReceipts';
import { normalizeChatAttachmentContentType, voiceRecordingExtension } from '../utils/chatMediaPolicy';
import { apiRequestUrl } from '../lib/apiBaseUrl';
import { 
  collection, 
  doc, 
  setDoc, 
  updateDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp, 
  onSnapshot, 
  query, 
  orderBy,
  limit,
  startAfter,
  getDocs,
  getDoc,
  type QueryDocumentSnapshot,
  type DocumentData,
  deleteDoc,
  runTransaction,
} from 'firebase/firestore';
import {
  subscribeToTypingState,
  updateMessageReadReceipt,
  updateTypingState,
} from '../services/dataService';
import MessageBubble from './MessageBubble';
import AttachmentMenu from './AttachmentMenu';
import VoiceRecorder from './VoiceRecorder';
import EmojiPicker from './EmojiPicker';
import MediaGallery from './MediaGallery';
import CirclesView from './CirclesView';

interface NewInboxViewProps {
  currentUser: User;
  creators?: User[];
  locale?: string;
  onViewProfile?: (userId: string) => void;
}

function readChatIdList(userId: string, key: string): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('nexora_' + key + '_' + userId) || '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0))].slice(0, 500) : [];
  } catch { return []; }
}

function chatInitials(name?: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts.slice(0, 2).map(part => part[0]).join('').toUpperCase() : '?';
}

export default function NewInboxView({
  currentUser,
  creators = [],
  locale = 'en',
  onViewProfile,
}: NewInboxViewProps) {
  const copy = getTranslations(locale);
  const isServerBackedInbox = auth.currentUser?.uid === currentUser.id;
  const [chats, setChats] = useState<Chat[]>(() => {
    if (!isServerBackedInbox) return [];
    const saved = localStorage.getItem(`nexora_chats_${currentUser.id}`);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return [];
  });

  const [localMessages, setLocalMessages] = useState<{ [chatId: string]: ExtendedMessage[] }>(() => {
    if (!isServerBackedInbox) return {};
    const saved = localStorage.getItem(`nexora_messages_${currentUser.id}`);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return {};
  });

  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  useEffect(() => {
    const handlePushOpenChat = (event: Event) => {
      const chatId = (event as CustomEvent<{ chatId?: string }>).detail?.chatId;
      if (typeof chatId === 'string' && chatId.trim()) setActiveChatId(chatId);
    };
    window.addEventListener('nexora-open-chat', handlePushOpenChat as EventListener);
    return () => window.removeEventListener('nexora-open-chat', handlePushOpenChat as EventListener);
  }, []);
  const [inboxTab, setInboxTab] = useState<'chats' | 'groups' | 'circles' | 'requests' | 'archived' | 'unread' | 'favorites'>('chats');
  const [searchQuery, setSearchQuery] = useState('');
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [activeSearchMatchIndex, setActiveSearchMatchIndex] = useState(0);
  const [newMessageText, setNewMessageText] = useState('');
  const [showNewMessageModal, setShowNewMessageModal] = useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [showGroupDetails, setShowGroupDetails] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const creatorsRef = useRef(creators);
  useEffect(() => { creatorsRef.current = creators; }, [creators]);

  // Interactive chat features
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMediaGallery, setShowMediaGallery] = useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const sendingMessageRef = useRef(false);
  const attachmentUploadRef = useRef(false);
  const uploadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const pendingUploadFilesRef = useRef<Map<string, { file: File; forcedType?: 'image' | 'video' | 'audio' | 'document'; previewUrl: string }>>(new Map());
  const [pendingAttachmentRetry, setPendingAttachmentRetry] = useState<{ chatId: string; files: File[]; forcedType?: 'image' | 'video' | 'audio' | 'document'; error: string } | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  
  // Message context / reply / edit
  const [activeContextMessageId, setActiveContextMessageId] = useState<string | null>(null);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  useEffect(() => { setSelectedMessageIds([]); setActiveContextMessageId(null); setMessageSearchQuery(''); setShowMessageSearch(false); }, [activeChatId]);

  // Android/system Back should unwind the active chat before leaving the inbox route.
  useEffect(() => {
    const handleInboxEscape = (event: Event) => {
      if (event.defaultPrevented) return;
      if (showMediaGallery) { setShowMediaGallery(false); event.preventDefault(); return; }
      if (showVoiceRecorder) { setShowVoiceRecorder(false); event.preventDefault(); return; }
      if (showEmojiPicker) { setShowEmojiPicker(false); event.preventDefault(); return; }
      if (showAttachmentMenu) { setShowAttachmentMenu(false); event.preventDefault(); return; }
      if (showMessageSearch) { setShowMessageSearch(false); setMessageSearchQuery(''); event.preventDefault(); return; }
      const messageEscape = new CustomEvent('nexora-message-escape', { cancelable: true });
      window.dispatchEvent(messageEscape);
      if (messageEscape.defaultPrevented) { event.preventDefault(); return; }
      if (activeChatId) { setActiveChatId(null); event.preventDefault(); }
    };
    window.addEventListener('nexora-escape', handleInboxEscape);
    return () => window.removeEventListener('nexora-escape', handleInboxEscape);
  }, [activeChatId, showMediaGallery, showVoiceRecorder, showEmojiPicker, showAttachmentMenu, showMessageSearch]);
  const [replyQuoteText, setReplyQuoteText] = useState<string | null>(null);
  const [replyMessageId, setReplyMessageId] = useState<string | null>(null);

  // Pinned & Archived & Muted & Requests state
  const [pinnedChats, setPinnedChats] = useState<string[]>(() => readChatIdList(currentUser.id, 'pinned_chats'));
  const [archivedChats, setArchivedChats] = useState<string[]>(() => readChatIdList(currentUser.id, 'archived_chats'));
  const [mutedChats, setMutedChats] = useState<string[]>([]);
  const [favoriteChats, setFavoriteChats] = useState<string[]>([]);
  const [messageRequests, setMessageRequests] = useState<Chat[]>([]);
  const [resolvingRequestId, setResolvingRequestId] = useState<string | null>(null);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState<Record<string, boolean>>({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const messageCursorsRef = useRef<Record<string, QueryDocumentSnapshot<DocumentData> | null>>({});
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingStateRef = useRef<'typing' | null>(null);
  const chatPreferenceOwnerRef = useRef(currentUser.id);

  // Persistence
  useEffect(() => {
    localStorage.setItem(`nexora_chats_${currentUser.id}`, JSON.stringify(chats));
  }, [chats, currentUser.id]);

  useEffect(() => {
    const persisted = Object.fromEntries(Object.entries(localMessages).map(([chatId, messages]) => [chatId, messages.filter(message => message.customMediaType !== 'uploading_attachment')]));
    localStorage.setItem(`nexora_messages_${currentUser.id}`, JSON.stringify(persisted));
  }, [localMessages, currentUser.id]);

  useEffect(() => {
    chatPreferenceOwnerRef.current = currentUser.id;
    const legacyPinned = readChatIdList(currentUser.id, 'pinned_chats');
    const legacyArchived = readChatIdList(currentUser.id, 'archived_chats');
    setPinnedChats(legacyPinned);
    setArchivedChats(legacyArchived);
    let firstSnapshot = true;
    return watchInboxPreferences(currentUser.id, preferences => {
      if (chatPreferenceOwnerRef.current !== currentUser.id) return;
      // Migrate existing device-only preferences once, and only when this account
      // has no server preferences yet. Never overwrite a newer cross-device state.
      if (firstSnapshot) {
        firstSnapshot = false;
        if (preferences.length === 0 && (legacyPinned.length > 0 || legacyArchived.length > 0)) {
          const migration = new Map<string, { pinned?: boolean; archived?: boolean }>();
          legacyPinned.forEach(chatId => migration.set(chatId, { ...migration.get(chatId), pinned: true }));
          legacyArchived.forEach(chatId => migration.set(chatId, { ...migration.get(chatId), archived: true }));
          void Promise.allSettled([...migration].map(([chatId, patch]) =>
            setInboxChatPreference(currentUser.id, chatId, patch)
          ));
        }
      }
      setPinnedChats(preferences.filter(item => item.pinned).map(item => item.chatId).slice(0, 500));
      setArchivedChats(preferences.filter(item => item.archived).map(item => item.chatId).slice(0, 500));
      setMutedChats(preferences.filter(item => item.muted).map(item => item.chatId).slice(0, 500));
      setFavoriteChats(preferences.filter(item => item.favorite).map(item => item.chatId).slice(0, 500));
    }, error => console.warn('[NEXORA inbox] Chat settings could not be loaded:', error));
  }, [currentUser.id]);

  // Auto scroll
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [localMessages, activeChatId]);

  // The conversation list is account-scoped server data, not a device-local cache.
  // This keeps new conversations and updated previews in sync across signed-in devices.
  useEffect(() => {
    if (!isServerBackedInbox) return;
    return watchInboxChats(currentUser.id, creatorsRef.current, serverChats => {
      setMessageRequests(serverChats.filter(chat => chat.requestStatus === 'pending'));
      setChats(serverChats.filter(chat => !chat.requestStatus || chat.requestStatus === 'accepted'));
    }, error => {
      console.warn('[NEXORA inbox] Your chat list could not be loaded:', error.message);
    });
  }, [currentUser.id, isServerBackedInbox]);

  const activeChat = chats.find(chat => chat.id === activeChatId) || messageRequests.find(chat => chat.id === activeChatId);
  const isIncomingMessageRequest = Boolean(activeChat?.requestStatus === 'pending' && activeChat.requesterId !== currentUser.id);

  // Firestore real-time listener
  useEffect(() => {
    if (!activeChatId || !db) return;

    const messagesRef = collection(db, `chats/${activeChatId}/messages`);
    messageCursorsRef.current[activeChatId] = null;
    setHasOlderMessages(prev => ({ ...prev, [activeChatId]: false }));
    const q = query(messagesRef, orderBy('timestamp', 'desc'), limit(50));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgsList: ExtendedMessage[] = [];
      const seen = new Set<string>();
      [...snapshot.docs].reverse().forEach(doc => {
        if (seen.has(doc.id)) return;
        seen.add(doc.id);
        const data = doc.data();
        msgsList.push({
          id: doc.id,
          ...data,
          reactions: aggregateMessageReactions(data.reactionUsers, data.reactions),
          isStarred: Array.isArray(data.starredBy) && data.starredBy.includes(currentUser.id),
        } as any);
      });

      messageCursorsRef.current[activeChatId] = snapshot.docs.length > 0
        ? snapshot.docs[snapshot.docs.length - 1]
        : null;
      setHasOlderMessages(prev => ({ ...prev, [activeChatId]: snapshot.docs.length === 50 }));
      setLocalMessages(prev => {
        const existing = prev[activeChatId] || [];
        const byId = new Map(existing.map(message => [message.id, message]));
        msgsList.forEach(message => byId.set(message.id, message));
        return {
          ...prev,
          [activeChatId]: Array.from(byId.values()).sort((a, b) => (
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
          )),
        };
      });
      setChats(prev => prev.map(c => c.id === activeChatId ? { ...c, unreadCount: 0 } : c));
      void Promise.all(msgsList
        .filter(message => message.senderId !== currentUser.id && (activeChat?.isGroup
          ? message.recipientReceipts?.[currentUser.id]?.status !== 'read'
          : message.status !== 'read'))
        .map(async message => {
          try {
            const isGroupMessage = Boolean(activeChat?.isGroup);
            const currentReceipt = isGroupMessage ? message.recipientReceipts?.[currentUser.id]?.status : message.status;
            if (shouldAdvanceMessageReceipt(currentReceipt, 'delivered')) {
              await updateMessageReadReceipt(activeChatId, message.id, 'delivered', isGroupMessage);
            }
            if (shouldAdvanceMessageReceipt(currentReceipt, 'read')) {
              await updateMessageReadReceipt(activeChatId, message.id, 'read', isGroupMessage);
            }
          } catch {
            // Another device may have already advanced this receipt; keep processing the rest.
          }
        }));
      void markChatRead(activeChatId);
    }, () => {
      console.warn('[Inbox] Could not load this message.');
    });

    return () => unsubscribe();
  }, [activeChatId, currentUser.id, activeChat?.isGroup]);

  // Subscribe to the active partner's ephemeral typing state.
  useEffect(() => {
    if (!activeChatId) {
      setPartnerTyping(false);
      return;
    }
    const unsubscribe = subscribeToTypingState(activeChatId, states => {
      setPartnerTyping(Object.entries(states).some(([userId, state]) => userId !== currentUser.id && Boolean(state)));
    });
    return () => {
      unsubscribe?.();
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      void updateTypingState(activeChatId, currentUser.id, null);
      typingStateRef.current = null;
      setPartnerTyping(false);
    };
  }, [activeChatId, currentUser.id]);

  const placeDirectCall = (type: 'voice' | 'video') => {
    if (!activeChat || activeChat.isGroup || !isServerBackedInbox) return;
    window.dispatchEvent(new CustomEvent('NEXORA_START_DIRECT_CALL', {
      detail: { chatId: activeChat.id, recipientId: activeChat.partnerId, type, partnerName: activeChat.partnerName, partnerAvatar: activeChat.partnerAvatar || '' },
    }));
  };
  const activeMessages = activeChatId ? (localMessages[activeChatId] || []) : [];
  const normalizedMessageSearch = messageSearchQuery.trim().toLocaleLowerCase();
  const searchMatches = normalizedMessageSearch
    ? activeMessages.filter(message => String(message.content || '').toLocaleLowerCase().includes(normalizedMessageSearch))
    : [];
  const searchMatchCount = searchMatches.length;
  useEffect(() => { setActiveSearchMatchIndex(0); }, [normalizedMessageSearch, activeChatId, searchMatchCount]);
  const jumpToMessageSearchMatch = (requestedIndex: number) => {
    if (!searchMatches.length) return;
    const index = ((requestedIndex % searchMatches.length) + searchMatches.length) % searchMatches.length;
    setActiveSearchMatchIndex(index);
    const messageId = searchMatches[index].id;
    const target = messagesScrollRef.current
      ? Array.from(messagesScrollRef.current.querySelectorAll<HTMLElement>('[data-message-id]')).find(element => element.dataset.messageId === messageId)
      : undefined;
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const isOutgoingPendingRequest = Boolean(activeChat?.requestStatus === 'pending' && activeChat.requesterId === currentUser.id);
  const hasSentRequestIntroduction = Boolean(isOutgoingPendingRequest && activeChat?.requestMessageId && activeMessages.some(message => message.id === activeChat.requestMessageId));

  // Filtered chats
  const filteredChats = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const source = inboxTab === 'requests' ? messageRequests : chats;
    return source.filter(chat => {
      const isArchived = archivedChats.includes(chat.id);
      if (inboxTab === 'archived' && !isArchived) return false;
      if ((inboxTab === 'chats' || inboxTab === 'groups' || inboxTab === 'unread' || inboxTab === 'favorites') && isArchived) return false;
      if (inboxTab === 'unread' && (chat.unreadCount <= 0 || chat.requestStatus === 'pending')) return false;
      if (inboxTab === 'favorites' && (!favoriteChats.includes(chat.id) || chat.requestStatus === 'pending')) return false;
      if (inboxTab === 'chats' && (chat.isGroup || chat.requestStatus === 'pending')) return false;
      if (inboxTab === 'groups' && !chat.isGroup) return false;
      if (inboxTab === 'requests' && chat.requestStatus !== 'pending') return false;
      if (inboxTab === 'circles') return false;
      return (
        chat.partnerName?.toLowerCase().includes(q) ||
        chat.username?.toLowerCase().includes(q) ||
        chat.lastMessage?.toLowerCase().includes(q)
      );
    }).sort((a, b) => {
      const aPinned = pinnedChats.includes(a.id) ? 1 : 0;
      const bPinned = pinnedChats.includes(b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;

      const aUnread = a.unreadCount > 0 ? 1 : 0;
      const bUnread = b.unreadCount > 0 ? 1 : 0;
      if (aUnread !== bUnread) return bUnread - aUnread;
      const aTime = a.lastTimestamp ? new Date(a.lastTimestamp).getTime() : 0;
      const bTime = b.lastTimestamp ? new Date(b.lastTimestamp).getTime() : 0;
      return bTime - aTime;
    });
  }, [chats, searchQuery, inboxTab, archivedChats, pinnedChats, favoriteChats, messageRequests]);

  const tabCounts = useMemo(() => ({
    chats: chats.filter(chat => !chat.isGroup && !archivedChats.includes(chat.id)).length,
    groups: chats.filter(chat => Boolean(chat.isGroup) && !archivedChats.includes(chat.id)).length,
    requests: messageRequests.length,
    archived: chats.filter(chat => archivedChats.includes(chat.id)).length,
    unread: chats.filter(chat => !archivedChats.includes(chat.id) && chat.requestStatus !== 'pending' && chat.unreadCount > 0).length,
    favorites: chats.filter(chat => !archivedChats.includes(chat.id) && chat.requestStatus !== 'pending' && favoriteChats.includes(chat.id)).length,
  }), [chats, archivedChats, favoriteChats, messageRequests]);

  const availableUsers = useMemo(() => {
    const q = userSearchQuery.toLowerCase();
    return creators.filter(u => {
      if (u.id === currentUser.id) return false;
      return (
        u.name?.toLowerCase().includes(q) ||
        u.username?.toLowerCase().includes(q)
      );
    });
  }, [creators, currentUser.id, userSearchQuery]);

  const loadOlderMessages = async () => {
    if (!activeChatId || !db || isLoadingOlderMessages || !hasOlderMessages[activeChatId]) return;
    const cursor = messageCursorsRef.current[activeChatId];
    if (!cursor) return;
    const scrollContainer = messagesScrollRef.current;
    const previousScrollHeight = scrollContainer?.scrollHeight || 0;
    setIsLoadingOlderMessages(true);
    try {
      const messagesRef = collection(db, `chats/${activeChatId}/messages`);
      const olderQuery = query(messagesRef, orderBy('timestamp', 'desc'), startAfter(cursor), limit(50));
      const snapshot = await getDocs(olderQuery);
      const olderMessages = [...snapshot.docs].reverse().map(messageDoc => {
        const data = messageDoc.data();
        return {
          id: messageDoc.id,
          ...data,
          reactions: aggregateMessageReactions(data.reactionUsers, data.reactions),
          isStarred: Array.isArray(data.starredBy) && data.starredBy.includes(currentUser.id),
        } as ExtendedMessage;
      });
      messageCursorsRef.current[activeChatId] = snapshot.docs.length > 0
        ? snapshot.docs[snapshot.docs.length - 1]
        : cursor;
      setHasOlderMessages(prev => ({ ...prev, [activeChatId]: snapshot.docs.length === 50 }));
      setLocalMessages(prev => {
        const current = prev[activeChatId] || [];
        const byId = new Map(current.map(message => [message.id, message]));
        olderMessages.forEach(message => byId.set(message.id, message));
        return {
          ...prev,
          [activeChatId]: Array.from(byId.values()).sort((a, b) => (
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
          )),
        };
      });
      requestAnimationFrame(() => {
        if (scrollContainer) {
          scrollContainer.scrollTop += scrollContainer.scrollHeight - previousScrollHeight;
        }
      });
    } catch {
      console.warn('[Inbox] Could not load older messages.');
    } finally {
      setIsLoadingOlderMessages(false);
    }
  };

  const handleMessageInputChange = (value: string) => {
    setNewMessageText(value);
    if (!activeChatId) return;
    const nextTypingState = value.trim() ? 'typing' : null;
    if (nextTypingState !== typingStateRef.current) {
      typingStateRef.current = nextTypingState;
      void updateTypingState(activeChatId, currentUser.id, nextTypingState);
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (value.trim()) {
      typingTimeoutRef.current = setTimeout(() => {
        typingStateRef.current = null;
        void updateTypingState(activeChatId, currentUser.id, null);
      }, 1200);
    }
  };

  const markChatRead = async (chatId: string) => {
    const user = auth.currentUser;
    if (!user || user.uid !== currentUser.id) return;
    try {
      const token = await user.getIdToken();
      await fetch(apiRequestUrl('api/chat/mark-read'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ chatId }),
      });
    } catch {
      console.warn('[Inbox] Read status will sync when the conversation refreshes.');
    }
  };

  const deliverMessageActivity = async (chatId: string, messageId: string) => {
    const user = auth.currentUser;
    if (!user || user.uid !== currentUser.id) return;
    try {
      const token = await user.getIdToken();
      const response = await fetch(apiRequestUrl('api/chat/message-notification'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ chatId, messageId }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        console.warn('[Inbox] Message sent, but activity delivery needs retry.', result?.code || response.status);
      }
    } catch {
      console.warn('[Inbox] Message sent; activity delivery was deferred.');
    }
  };

  // Send message
  const handleSendMessage = async (customContent?: string, mediaData?: { type: string; url: string; name?: string; duration?: number; contentType?: string; size?: number }) => {
    const contentToSend = customContent !== undefined ? customContent : newMessageText.trim();
    if (!contentToSend && !mediaData) return false;
    if (!activeChatId || sendingMessageRef.current) return false;
    if (mediaData && !isSupportedOutgoingMediaType(mediaData.type)) {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'This attachment type is not supported in direct messages.' }));
      return false;
    }

    sendingMessageRef.current = true;
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingStateRef.current = null;
    void updateTypingState(activeChatId, currentUser.id, null);

    const messageId = activeChat?.requestStatus === 'pending' && activeChat.requesterId === currentUser.id
      ? (activeChat.requestMessageId || 'request-intro')
      : `msg-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const nowIso = new Date().toISOString();

    const newMsg: ExtendedMessage = {
      id: messageId,
      chatId: activeChatId,
      senderId: currentUser.id,
      content: contentToSend || (mediaData ? `[${mediaData.type.toUpperCase()}]` : ''),
      timestamp: nowIso,
      status: 'sending',
      replyToQuote: replyQuoteText ? replyQuoteText.slice(0, 1000) : undefined,
      replyToMessageId: replyMessageId || undefined,
      customMediaType: mediaData?.type,
      mediaStoragePath: mediaData?.type === 'sticker' ? undefined : (mediaData?.url || undefined),
      mediaType: mediaData?.type === 'sticker' ? undefined : mediaData?.type === 'voice' ? 'audio' : (mediaData?.type as 'image' | 'video' | 'audio' | 'document' | undefined),
      customMediaData: mediaData?.type === 'sticker' ? { emoji: mediaData.url, label: mediaData.name || 'NEXORA sticker' } : undefined,
      mediaContentType: mediaData?.contentType,
      fileSize: typeof mediaData?.size === 'number' ? String(mediaData.size) : undefined,
      // New voice recordings use the private R2 /media/ path. Keep the legacy
      // voiceAudioUrl field unset because Firestore reserves it for /audio/ paths.
      // MessageBubble resolves the same private asset through mediaStoragePath.
      voiceAudioUrl: undefined,
      voiceDuration: mediaData?.type === 'voice' && typeof mediaData.duration === 'number' ? `${mediaData.duration}s` : undefined,
      fileName: mediaData?.name
    };

    setReplyQuoteText(null);
    setReplyMessageId(null);

    // Instant local update
    setLocalMessages(prev => ({
      ...prev,
      [activeChatId]: [...(prev[activeChatId] || []), newMsg]
    }));

    const previewText = mediaData ? (mediaData.type === 'voice' ? 'Voice message' : mediaData.type === 'sticker' ? 'Sent a sticker' : `Sent ${mediaData.type === 'image' ? 'a photo' : mediaData.type === 'video' ? 'a video' : mediaData.type === 'audio' ? 'an audio file' : 'a document'}`) : contentToSend;
    const previousChat = chats.find(chat => chat.id === activeChatId);
    const previousLastMessage = previousChat?.lastMessage || '';
    const previousLastTimestamp = previousChat?.lastTimestamp || '';
    setChats(prev => prev.map(c => {
      if (c.id === activeChatId) {
        return {
          ...c,
          lastMessage: previewText,
          lastTimestamp: nowIso
        };
      }
      return c;
    }));

    // Firestore sync. Optional UI fields are intentionally omitted rather than
    // serialized as `undefined`, which Firestore rejects by default.
    let messagePersisted = false;
    try {
      if (!db) throw new Error('Messaging is temporarily unavailable.');
      const msgDocRef = doc(db, `chats/${activeChatId}/messages`, messageId);
      await setDoc(msgDocRef, serializeOutgoingMessage(newMsg));
      messagePersisted = true;
      void deliverMessageActivity(activeChatId, messageId);
      setLocalMessages(prev => ({
        ...prev,
        [activeChatId]: (prev[activeChatId] || []).map(message => message.id === messageId
          ? { ...message, status: 'sent', isOfflineUnsent: false }
          : message),
      }));
      if (customContent === undefined) setNewMessageText('');

      // A stale conversation preview must not turn a message that Firestore
      // already accepted into a reported send failure or invite a duplicate retry.
      try {
        await updateDoc(doc(db, 'chats', activeChatId), { lastMessage: previewText, lastTimestamp: nowIso });
      } catch {
        console.warn('[Inbox] Message was sent, but the chat preview could not update yet.');
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Message sent. Your chat will update in a moment.' }));
      }
      return true;
    } catch {
      console.warn('[Inbox] Firestore send error; details redacted.');
      if (!messagePersisted) {
        setLocalMessages(prev => ({
          ...prev,
          [activeChatId]: (prev[activeChatId] || []).map(message => message.id === messageId
            ? { ...message, status: 'failed', isOfflineUnsent: true }
            : message),
        }));
        setChats(prev => prev.map(chat => chat.id === activeChatId && chat.lastTimestamp === nowIso
          ? { ...chat, lastMessage: previousLastMessage, lastTimestamp: previousLastTimestamp }
          : chat));
        if (customContent === undefined && contentToSend) setNewMessageText(value => value || contentToSend);
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Message could not be sent. Your draft is saved. Please try again.' }));
      }
      return false;
    } finally {
      sendingMessageRef.current = false;
    }
  };

  const sendAttachmentFiles = async (fileList: FileList | File[] | null, forcedType?: 'image' | 'video' | 'audio' | 'document') => {
    if (!fileList?.length || !activeChatId || attachmentUploadRef.current) return;
    attachmentUploadRef.current = true;
    const chatId = activeChatId;
    const files = Array.from(fileList);
    let nextFileIndex = 0;
    setPendingAttachmentRetry(null);
    setIsUploadingAttachment(true);
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const contentType = normalizeChatAttachmentContentType(file.name, file.type);
        const detectedType = forcedType || (contentType.startsWith('image/') ? 'image'
          : contentType.startsWith('video/') ? 'video'
          : contentType.startsWith('audio/') ? 'audio' : 'document');
        const normalizedFile = file.type !== contentType
          ? new File([file], file.name, { type: contentType, lastModified: file.lastModified })
          : file;
        const uploadId = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const previewUrl = detectedType === 'image' || detectedType === 'video' ? URL.createObjectURL(normalizedFile) : '';
        const controller = new AbortController();
        uploadControllersRef.current.set(uploadId, controller);
        pendingUploadFilesRef.current.set(uploadId, { file: normalizedFile, forcedType, previewUrl });
        const pendingMessage: ExtendedMessage = {
          id: uploadId, chatId, senderId: currentUser.id,
          content: '', timestamp: new Date().toISOString(), status: 'sending',
          customMediaType: 'uploading_attachment', mediaType: detectedType,
          fileName: file.name,
          customMediaData: { uploadPreviewUrl: previewUrl, uploadType: detectedType, uploadProgress: 0, uploadError: '' },
        };
        setLocalMessages(previous => ({ ...previous, [chatId]: [...(previous[chatId] || []), pendingMessage] }));
        try {
          const uploaded = await uploadPrivateChatMediaFile({
            file: normalizedFile, userId: currentUser.id, chatId, fileName: file.name,
            signal: controller.signal,
            onProgress: progress => setLocalMessages(previous => ({
              ...previous,
              [chatId]: (previous[chatId] || []).map(item => item.id === uploadId
                ? { ...item, customMediaData: { ...item.customMediaData, uploadProgress: progress } }
                : item),
            })),
          });
          if (sendingMessageRef.current) throw new Error('Another message is still being sent. Please retry this attachment.');
          const sent = await handleSendMessage('', {
            type: detectedType, url: uploaded.storagePath, name: file.name,
            contentType: uploaded.contentType, size: uploaded.size,
          });
          if (!sent) throw new Error('The attachment uploaded, but its message could not be saved. Use Retry on that message.');
          pendingUploadFilesRef.current.delete(uploadId);
          uploadControllersRef.current.delete(uploadId);
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).filter(item => item.id !== uploadId) }));
          nextFileIndex = index + 1;
        } catch (error) {
          uploadControllersRef.current.delete(uploadId);
          const message = error instanceof Error ? error.message : 'Attachment could not be sent. Please retry.';
          if (controller.signal.aborted) {
            pendingUploadFilesRef.current.delete(uploadId);
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).filter(item => item.id !== uploadId) }));
            return;
          }
          setLocalMessages(previous => ({
            ...previous,
            [chatId]: (previous[chatId] || []).map(item => item.id === uploadId
              ? { ...item, status: 'failed', customMediaData: { ...item.customMediaData, uploadError: message } }
              : item),
          }));
          throw error;
        }
      }
      setPendingAttachmentRetry(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Attachment could not be sent. Please retry.';
      const remainingFiles = files.slice(nextFileIndex + 1);
      if (remainingFiles.length > 0) setPendingAttachmentRetry({ chatId, files: remainingFiles, forcedType, error: message });
      window.dispatchEvent(new CustomEvent('toast', { detail: message }));
    } finally {
      attachmentUploadRef.current = false;
      setIsUploadingAttachment(false);
    }
  };

  const cancelPendingAttachmentUpload = (message: ExtendedMessage) => {
    uploadControllersRef.current.get(message.id)?.abort();
    const pending = pendingUploadFilesRef.current.get(message.id);
    if (pending?.previewUrl) URL.revokeObjectURL(pending.previewUrl);
    pendingUploadFilesRef.current.delete(message.id);
    uploadControllersRef.current.delete(message.id);
    const chatId = message.chatId || activeChatId;
    if (chatId) setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).filter(item => item.id !== message.id) }));
  };

  const handleRetryMessage = async (message: ExtendedMessage) => {
    if (message.customMediaType === 'uploading_attachment') {
      const pending = pendingUploadFilesRef.current.get(message.id);
      if (!pending) return;
      if (pending.previewUrl) URL.revokeObjectURL(pending.previewUrl);
      pendingUploadFilesRef.current.delete(message.id);
      setLocalMessages(previous => ({ ...previous, [message.chatId || activeChatId || '']: (previous[message.chatId || activeChatId || ''] || []).filter(item => item.id !== message.id) }));
      await sendAttachmentFiles([pending.file], pending.forcedType);
      return;
    }

    const chatId = message.chatId || activeChatId;
    if (!chatId || !db) return;
    setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).map(item => item.id === message.id ? { ...item, status: 'sending', isOfflineUnsent: false } : item) }));
    try {
      const messageRef = doc(db, `chats/${chatId}/messages`, message.id);
      const existing = await getDoc(messageRef);
      if (!existing.exists()) await setDoc(messageRef, serializeOutgoingMessage(message));
      void deliverMessageActivity(chatId, message.id);
      setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).map(item => item.id === message.id ? { ...item, status: 'sent', isOfflineUnsent: false } : item) }));
      const preview = message.customMediaType === 'voice' ? 'Voice message'
        : message.mediaType === 'image' ? 'Sent a photo'
        : message.mediaType === 'video' ? 'Sent a video'
        : message.mediaType === 'audio' ? 'Sent an audio file'
        : message.mediaType === 'document' ? 'Sent a document' : message.content;
      await updateDoc(doc(db, 'chats', chatId), { lastMessage: preview, lastTimestamp: message.timestamp });
    } catch {
      setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).map(item => item.id === message.id ? { ...item, status: 'failed', isOfflineUnsent: true } : item) }));
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Message still could not be sent. Check your connection and retry.' }));
    }
  };

  const handleStartChatWithUser = async (user: User) => {
    const existingChat = [...chats, ...messageRequests].find(chat => chat.partnerId === user.id);
    if (existingChat) {
      setActiveChatId(existingChat.id);
      setShowNewMessageModal(false);
      return;
    }
    if (!isServerBackedInbox) {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Sign in to send a message request.' }));
      return;
    }
    try {
      const request = await createMessageRequest(user.id);
      const newChat: Chat = {
        id: request.chatId,
        partnerId: user.id,
        partnerName: user.name,
        partnerAvatar: user.avatar,
        partnerBio: user.bio || '',
        isPartnerOnline: false,
        unreadCount: 0,
        lastMessage: request.status === 'pending' ? 'Message request sent' : '',
        lastTimestamp: new Date().toISOString(),
        username: user.username,
        isGroup: false,
        requestStatus: request.status,
        requesterId: request.status === 'pending' ? request.requesterId : undefined,
        requestMessageId: request.requestMessageId,
      };
      if (request.status === 'pending') {
        setChats(previous => previous.some(chat => chat.id === request.chatId) ? previous : [newChat, ...previous]);
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Message request sent. You can send your introduction now.' }));
      }
      setActiveChatId(request.chatId);
      setShowNewMessageModal(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not start this conversation.';
      window.dispatchEvent(new CustomEvent('toast', { detail: message }));
    }
  };

  const handleResolveMessageRequest = async (chat: Chat, action: 'accept' | 'decline' | 'block') => {
    if (resolvingRequestId) return;
    setResolvingRequestId(chat.id);
    try {
      await resolveMessageRequest(chat.id, action);
      setMessageRequests(previous => previous.filter(item => item.id !== chat.id));
      if (action === 'accept') {
        const accepted = { ...chat, requestStatus: 'accepted' as const };
        setChats(previous => previous.some(item => item.id === chat.id)
          ? previous.map(item => item.id === chat.id ? accepted : item)
          : [accepted, ...previous]);
        setActiveChatId(chat.id);
        window.dispatchEvent(new CustomEvent('toast', { detail: 'Message request accepted.' }));
      } else {
        setChats(previous => previous.filter(item => item.id !== chat.id));
        setActiveChatId(previous => previous === chat.id ? null : previous);
        window.dispatchEvent(new CustomEvent('toast', { detail: action === 'block' ? 'Account blocked. They can no longer message you.' : 'Message request declined.' }));
      }
    } catch (error) {
      window.dispatchEvent(new CustomEvent('toast', { detail: error instanceof Error ? error.message : 'Could not update this message request.' }));
    } finally {
      setResolvingRequestId(null);
    }
  };

  const handleReactMessage = async (msgId: string, emoji: string) => {
    if (!activeChatId || !emoji) return;
    const chatId = activeChatId;
    if (!db) {
      setLocalMessages(prev => ({
        ...prev,
        [chatId]: (prev[chatId] || []).map(message => message.id === msgId
          ? {
            ...message,
            reactions: aggregateMessageReactions(
              toggleMessageReaction(undefined, message.reactions, currentUser.id, emoji),
              undefined,
            ),
          }
          : message),
      }));
      return;
    }
    try {
      const messageRef = doc(db, `chats/${chatId}/messages/${msgId}`);
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(messageRef);
        if (!snapshot.exists()) throw new Error('Message no longer exists.');
        const data = snapshot.data();
        const nextReactionUsers = toggleMessageReaction(
          data.reactionUsers,
          data.reactions,
          currentUser.id,
          emoji,
        );
        transaction.update(messageRef, { reactionUsers: nextReactionUsers });
      });
    } catch {
      console.warn('[Inbox] Message reaction sync failed; details redacted.');
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Your reaction could not be saved. Please try again.' }));
    }
  };

  const handleDeleteMessage = async (msgId: string, forEveryone = true) => {
    if (!activeChatId) return;
    const chatId = activeChatId;
    const target = (localMessages[chatId] || []).find(message => message.id === msgId);
    if (!target) return;
    if (forEveryone && target.senderId !== currentUser.id) {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'You can only delete your own messages for everyone.' }));
      return;
    }
    try {
      if (db) await deleteDoc(doc(db, `chats/${chatId}/messages`, msgId));
      setLocalMessages(prev => ({
        ...prev,
        [chatId]: (prev[chatId] || []).filter(m => m.id !== msgId)
      }));
    } catch {
      console.warn('[Inbox] Could not delete message from Firestore; details redacted.');
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Message was not deleted. Please retry.' }));
    }
  };

  const handleEditMessage = async (message: ExtendedMessage) => {
    if (!activeChatId || message.senderId !== currentUser.id || !db || message.mediaStoragePath) return;
    const nextContent = window.prompt('Edit your message', message.content);
    if (nextContent === null) return;
    const content = nextContent.trim();
    if (!content || content.length > 4000 || content === message.content) return;
    try {
      await updateDoc(doc(db, `chats/${activeChatId}/messages`, message.id), {
        content, isEdited: true, editedAt: serverTimestamp(),
      });
      setLocalMessages(previous => ({
        ...previous,
        [activeChatId]: (previous[activeChatId] || []).map(item => item.id === message.id
          ? { ...item, content, isEdited: true } : item),
      }));
    } catch {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Message could not be edited. Please try again.' }));
    }
  };

  const handlePinMessage = async (message: ExtendedMessage) => {
    if (!activeChatId || !db) return;
    const isPinned = !Boolean((message as ExtendedMessage & { isPinned?: boolean }).isPinned);
    try {
      await updateDoc(doc(db, `chats/${activeChatId}/messages`, message.id), { isPinned });
      setLocalMessages(previous => ({
        ...previous,
        [activeChatId]: (previous[activeChatId] || []).map(item => item.id === message.id
          ? { ...item, isPinned } as ExtendedMessage : item),
      }));
    } catch {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Message could not be pinned. Please try again.' }));
    }
  };

  const handleStarMessage = async (message: ExtendedMessage) => {
    if (!activeChatId || !db) return;
    const currentStars = Array.isArray((message as ExtendedMessage & { starredBy?: string[] }).starredBy) ? (message as ExtendedMessage & { starredBy?: string[] }).starredBy! : [];
    const isStarred = !currentStars.includes(currentUser.id);
    const starredBy = isStarred ? [...new Set([...currentStars, currentUser.id])] : currentStars.filter(id => id !== currentUser.id);
    try {
      await updateDoc(doc(db, `chats/${activeChatId}/messages`, message.id), { starredBy: isStarred ? arrayUnion(currentUser.id) : arrayRemove(currentUser.id) });
      setLocalMessages(previous => ({
        ...previous,
        [activeChatId]: (previous[activeChatId] || []).map(item => item.id === message.id
          ? { ...item, isStarred, starredBy } as ExtendedMessage : item),
      }));
      window.dispatchEvent(new CustomEvent('toast', { detail: isStarred ? 'Message starred.' : 'Message unstarred.' }));
    } catch {
      window.dispatchEvent(new CustomEvent('toast', { detail: 'Message could not be starred. Please try again.' }));
    }
  };

  return (
    <div data-chat-open={activeChatId ? 'true' : 'false'} className="nx-page-shell nx-inbox-shell flex flex-col md:flex-row h-full w-full text-white font-sans overflow-hidden relative">
      
      {/* LEFT COLUMN: Conversation List */}
      <div className={`nx-inbox-sidebar w-full md:w-96 border-r border-[var(--nx-edge)] flex flex-col h-full bg-[var(--nx-surface)] ${activeChatId ? 'hidden md:flex' : 'flex'}`}>
        
        {/* Header */}
        <div className="nx-page-header p-4 border-b flex items-center justify-between backdrop-blur-md">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-violet-400" />
            <h1 className="text-base font-black tracking-tight text-white font-sans">{copy.inboxTitle}</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCreateGroupModal(true)}
              disabled={!isServerBackedInbox}
              className="nx-icon-button inline-flex disabled:opacity-40"
              title={isServerBackedInbox ? copy.inboxCreateGroup : copy.navSignInToPersonalize}
              aria-label={copy.inboxCreateGroup}
            >
              <Users className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowNewMessageModal(true)}
              disabled={!isServerBackedInbox}
              className="nx-icon-button inline-flex bg-violet-600 text-white hover:bg-violet-500"
              title={copy.inboxNewMessage}
              aria-label={copy.inboxNewMessage}
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs & Search */}
        <div className="p-3 border-b border-white/5 space-y-3 bg-black/30">
          <div className="nx-segmented flex gap-1 overflow-x-auto text-xs scrollbar-none" role="tablist" aria-label="Messaging sections">
            {([
              { id: 'chats', label: copy.inboxChats, count: tabCounts.chats },
              { id: 'groups', label: 'Groups', count: tabCounts.groups },
              { id: 'unread', label: 'Unread', count: tabCounts.unread },
              { id: 'favorites', label: 'Favorites', count: tabCounts.favorites },
              { id: 'circles', label: 'Circles' },
              { id: 'requests', label: copy.inboxRequests, count: tabCounts.requests },
              { id: 'archived', label: copy.inboxArchived, count: tabCounts.archived },
            ] as const).map(tab => (
              <button key={tab.id} type="button" role="tab" onClick={() => {
                setInboxTab(tab.id);
                setActiveChatId(null);
              }} aria-selected={inboxTab === tab.id}
                className={`min-h-10 shrink-0 rounded-lg px-3 font-semibold transition-all ${inboxTab === tab.id ? 'bg-violet-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'}`}>
                {tab.label}{'count' in tab && <span className="ml-1 opacity-75">{tab.count}</span>}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.inboxSearchPlaceholder}
              className="nx-field w-full pl-9 pr-4 py-2 text-xs font-sans"
            />
          </div>
        </div>

        {/* Conversation List / Empty State */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/5 scrollbar-none">
          {filteredChats.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-violet-500/10 border border-white/10 flex items-center justify-center text-violet-400 mb-4 shadow-md">
                <MessageSquare className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-white mb-1">{!isServerBackedInbox ? 'Sign in to view your conversations' : searchQuery ? copy.inboxNoMatchingConversations : inboxTab === 'requests' ? copy.inboxNoMessageRequests : inboxTab === 'archived' ? copy.inboxNoArchivedConversations : copy.inboxNoConversations}</h3>
              <p className="text-xs text-zinc-400 max-w-xs mb-6 font-sans">
                {!isServerBackedInbox ? 'Your inbox shows real account conversations only. Sample conversations are not displayed.' : searchQuery ? copy.inboxTryDifferent : inboxTab === 'requests' ? copy.inboxNewRequestsHint : inboxTab === 'archived' ? copy.inboxArchivedHint : copy.inboxStartConversationHint}
              </p>
              {isServerBackedInbox && !searchQuery && inboxTab === 'chats' && <button
                onClick={() => setShowNewMessageModal(true)}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {copy.inboxStartNewMessage}
              </button>}
            </div>
          ) : (
            filteredChats.map(chat => {
              const isSelected = activeChatId === chat.id;
              const timeDisplay = chat.lastTimestamp 
                ? new Date(chat.lastTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '';
              const isPinned = pinnedChats.includes(chat.id);

              return (
                <button
                  type="button"
                  key={chat.id}
                  onClick={() => setActiveChatId(chat.id)}
                  aria-pressed={isSelected}
                  aria-label={`Open conversation with ${chat.partnerName}${chat.unreadCount > 0 ? `, ${chat.unreadCount} unread messages` : ''}`}
                  className={`flex w-full items-center gap-3 p-3.5 text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-violet-300 transition-all relative group ${
                    isSelected ? 'bg-violet-500/12 border-l-4 border-violet-400' : 'hover:bg-violet-500/[0.06]'
                  }`}
                >
                  {/* Avatar */}
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-violet-500/15 text-sm font-bold text-violet-200 shadow-md">
                    {chatInitials(chat.partnerName)}
                    {chat.partnerAvatar && <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(chat.partnerAvatar))} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full rounded-2xl object-cover" />}
                    {chat.isPartnerOnline && (
                      <span className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-black shadow-sm" />
                    )}
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-white truncate font-sans">
                          {chat.partnerName}
                        </span>
                        {chat.isVerified && (
                          <ShieldCheck className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                        )}
                        {isPinned && (
                          <Pin className="w-3 h-3 text-yellow-400 shrink-0 rotate-45" />
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                        {timeDisplay}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <p className="text-xs text-zinc-400 truncate font-sans">
                        {chat.requestStatus === 'pending'
                          ? chat.requesterId === currentUser.id ? 'Request sent · waiting for reply' : (chat.lastMessage || 'Wants to message you')
                          : (chat.lastMessage || 'Start a conversation')}
                      </p>
                      {chat.unreadCount > 0 && (
                        <span className="ml-2 px-1.5 py-0.5 bg-violet-600 text-white text-[10px] font-bold rounded-full min-w-[18px] text-center shadow-md shrink-0">
                          {chat.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {inboxTab === 'circles' && <section className="min-w-0 flex-1 h-full overflow-y-auto bg-[var(--nx-canvas)] p-3 sm:p-5" aria-label="Circles"><CirclesView currentUser={currentUser} /></section>}

      {/* RIGHT COLUMN: Active Chat Screen */}
      <div className={`nx-inbox-chat flex-1 flex flex-col h-full bg-[var(--nx-canvas)] ${inboxTab === 'circles' ? 'hidden' : !activeChatId ? 'hidden md:flex' : 'flex'}`}>
        {activeChat ? (
          <>
            {/* Chat Header */}
            <div className="p-3 sm:p-4 border-b border-white/10 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between bg-[#0D0A20]/90 backdrop-blur-md z-10">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setActiveChatId(null)}
                  className="md:hidden p-2 bg-white/5 hover:bg-white/10 rounded-xl text-zinc-300 transition-all cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="sr-only">{copy.inboxBack}</span>
                </button>

                {activeChat.isGroup || !activeChat.partnerId ? (
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-violet-500/15 text-xs font-bold text-violet-200 shadow-md">
                    {chatInitials(activeChat.partnerName)}
                    {activeChat.partnerAvatar && <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(activeChat.partnerAvatar))} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full rounded-xl object-cover" />}
                    {activeChat.isPartnerOnline && <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 rounded-full border-2 border-black" />}
                  </div>
                ) : (
                  <button type="button" onClick={() => onViewProfile?.(activeChat.partnerId)} aria-label={`View ${activeChat.partnerName}'s profile`} className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-violet-500/15 text-xs font-bold text-violet-200 shadow-md focus-visible:outline-2 focus-visible:outline-violet-300">
                    {chatInitials(activeChat.partnerName)}
                    {activeChat.partnerAvatar && <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(activeChat.partnerAvatar))} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full rounded-xl object-cover" />}
                    {activeChat.isPartnerOnline && <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 rounded-full border-2 border-black" />}
                  </button>
                )}

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {activeChat.isGroup || !activeChat.partnerId ? (
                      <button type="button" onClick={() => setShowGroupDetails(true)} className="text-left text-xs font-bold text-white hover:text-violet-200 focus-visible:outline-2 focus-visible:outline-violet-300" aria-label="Open group details">{activeChat.partnerName}</button>
                    ) : (
                      <button type="button" onClick={() => onViewProfile?.(activeChat.partnerId)} aria-label={`View ${activeChat.partnerName}'s profile`} className="text-xs font-bold text-white font-sans text-left hover:text-violet-300 focus-visible:outline-2 focus-visible:outline-violet-300">
                        {activeChat.partnerName}
                      </button>
                    )}
                    {activeChat.isVerified && <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />}
                  </div>
                  <p className="text-[10px] text-zinc-400 font-mono">
                    {partnerTyping ? (
                      <span className="text-violet-400 animate-pulse font-bold">{copy.inboxTyping}</span>
                    ) : activeChat.isGroup ? (
                      `${activeChat.membersCount || activeChat.participants?.length || 0} members · Group conversation`
                    ) : activeChat.isPartnerOnline ? (
                      copy.inboxActiveNow
                    ) : (
                      copy.inboxOffline
                    )}
                  </p>
                </div>
              </div>

              <div className="flex min-w-0 items-center justify-between gap-2">
              {/* Conversation organisation controls; saved per account and synced across devices. */}
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" aria-pressed={favoriteChats.includes(activeChat.id)} onClick={() => { const favorite = !favoriteChats.includes(activeChat.id); setFavoriteChats(previous => favorite ? [activeChat.id, ...previous].slice(0, 500) : previous.filter(id => id !== activeChat.id)); void setInboxChatPreference(currentUser.id, activeChat.id, { favorite }).catch(error => console.warn('[NEXORA inbox] Could not sync favorite:', error)); }} className={`p-2 rounded-xl border border-white/10 bg-white/5 ${favoriteChats.includes(activeChat.id) ? 'text-amber-300' : 'text-zinc-300'} hover:text-amber-200`} aria-label={favoriteChats.includes(activeChat.id) ? 'Remove from favorites' : 'Add to favorites'} title={favoriteChats.includes(activeChat.id) ? 'Remove from favorites' : 'Add to favorites'}><Star className="w-4 h-4" fill={favoriteChats.includes(activeChat.id) ? 'currentColor' : 'none'} /></button>
                <button type="button" aria-pressed={pinnedChats.includes(activeChat.id)} onClick={() => { const pinned = !pinnedChats.includes(activeChat.id); setPinnedChats(previous => pinned ? [activeChat.id, ...previous].slice(0, 500) : previous.filter(id => id !== activeChat.id)); void setInboxChatPreference(currentUser.id, activeChat.id, { pinned }).catch(error => console.warn('[NEXORA inbox] Could not sync pin:', error)); }} className="p-2 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-violet-200" aria-label={pinnedChats.includes(activeChat.id) ? 'Unpin conversation' : 'Pin conversation'} title={pinnedChats.includes(activeChat.id) ? 'Unpin conversation' : 'Pin conversation'}><Pin className="w-4 h-4" /></button>
                <button type="button" aria-pressed={mutedChats.includes(activeChat.id)} onClick={() => { const muted = !mutedChats.includes(activeChat.id); setMutedChats(previous => muted ? [activeChat.id, ...previous].slice(0, 500) : previous.filter(id => id !== activeChat.id)); void setInboxChatPreference(currentUser.id, activeChat.id, { muted }).catch(error => console.warn('[NEXORA inbox] Could not sync mute:', error)); }} className="p-2 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-violet-200" aria-label={mutedChats.includes(activeChat.id) ? 'Unmute conversation notifications' : 'Mute conversation notifications'} title={mutedChats.includes(activeChat.id) ? 'Unmute notifications' : 'Mute notifications'}>{mutedChats.includes(activeChat.id) ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}</button>
                <button type="button" aria-pressed={archivedChats.includes(activeChat.id)} onClick={() => { const isArchived = archivedChats.includes(activeChat.id); setArchivedChats(previous => isArchived ? previous.filter(id => id !== activeChat.id) : [...previous, activeChat.id].slice(-500)); void setInboxChatPreference(currentUser.id, activeChat.id, { archived: !isArchived }).catch(error => console.warn('[NEXORA inbox] Could not sync archive:', error)); if (!isArchived) setActiveChatId(null); }} className="p-2 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-violet-200" aria-label={archivedChats.includes(activeChat.id) ? 'Restore conversation' : 'Archive conversation'} title={archivedChats.includes(activeChat.id) ? 'Restore conversation' : 'Archive conversation'}><Archive className="w-4 h-4" /></button>
              </div>
              {/* Call & Media Buttons */}
              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  aria-label="Search messages in this conversation"
                  aria-pressed={showMessageSearch}
                  onClick={() => { setShowMessageSearch(value => !value); setMessageSearchQuery(''); }}
                  className="p-2.5 bg-white/5 hover:bg-violet-600/30 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer"
                  title="Search messages"
                >
                  <Search className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  aria-label={`Start a voice call with ${activeChat.partnerName}`}
                  onClick={() => placeDirectCall('voice')}
                  disabled={Boolean(activeChat.isGroup) || !isServerBackedInbox}
                  className="p-2.5 bg-white/5 hover:bg-violet-600/30 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                  title="Voice Call"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Start a video call with ${activeChat.partnerName}`}
                  onClick={() => placeDirectCall('video')}
                  disabled={Boolean(activeChat.isGroup) || !isServerBackedInbox}
                  className="p-2.5 bg-white/5 hover:bg-violet-600/30 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                  title="Video Call"
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={`View media and files shared with ${activeChat.partnerName}`}
                  onClick={() => setShowMediaGallery(true)}
                  className="p-2.5 bg-white/5 hover:bg-violet-600/30 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer"
                  title="Media & Files"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
              </div>
              </div>
            </div>

            {showMessageSearch && (
              <div className="flex items-center gap-2 border-b border-white/10 bg-[#0c0920] px-4 py-2.5">
                <Search className="h-4 w-4 shrink-0 text-violet-300" />
                <input
                  type="search"
                  autoFocus
                  value={messageSearchQuery}
                  onChange={event => setMessageSearchQuery(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Escape') { setShowMessageSearch(false); setMessageSearchQuery(''); } else if (event.key === 'Enter') { event.preventDefault(); jumpToMessageSearchMatch(activeSearchMatchIndex + (event.shiftKey ? -1 : 1)); } }}
                  placeholder="Search messages in this chat..."
                  aria-label="Search messages in this chat"
                  className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-zinc-500"
                />
                {messageSearchQuery.trim() && <>
                  <span title="Matches in loaded history" className="shrink-0 text-[10px] text-violet-300">{searchMatchCount} matches</span>
                  {searchMatchCount > 0 && <span className="shrink-0 text-[10px] tabular-nums text-zinc-400">{activeSearchMatchIndex + 1}/{searchMatchCount}</span>}
                  <button type="button" onClick={() => jumpToMessageSearchMatch(activeSearchMatchIndex - 1)} disabled={!searchMatchCount} aria-label="Previous search result" className="shrink-0 rounded-lg border border-white/10 p-1.5 text-zinc-200 disabled:opacity-30"><ChevronUp className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => jumpToMessageSearchMatch(activeSearchMatchIndex + 1)} disabled={!searchMatchCount} aria-label="Next search result" className="shrink-0 rounded-lg border border-white/10 p-1.5 text-zinc-200 disabled:opacity-30"><ChevronDown className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => void loadOlderMessages()} disabled={!activeChatId || !hasOlderMessages[activeChatId] || isLoadingOlderMessages} title="Search older messages" className="shrink-0 rounded-lg border border-white/10 px-2 py-1.5 text-[10px] font-semibold text-zinc-200 disabled:opacity-40">{isLoadingOlderMessages ? 'Loading…' : hasOlderMessages[activeChatId || ''] ? 'Older' : 'End'}</button>
                </>}
                <button type="button" onClick={() => { setShowMessageSearch(false); setMessageSearchQuery(''); }} aria-label="Close message search" className="rounded-lg p-1 text-zinc-400 hover:bg-white/10"><X className="h-4 w-4" /></button>
              </div>
            )}

            {isIncomingMessageRequest && activeChat && (
              <div className="mx-3 mt-3 rounded-2xl border border-violet-400/25 bg-violet-500/[0.07] p-4">
                <p className="text-sm font-semibold text-white">Message request</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-300">{activeChat.partnerName} wants to start a conversation. Accept to reply, or decline or block this account.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={resolvingRequestId === activeChat.id} onClick={() => void handleResolveMessageRequest(activeChat, 'accept')} className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Accept</button>
                  <button type="button" disabled={resolvingRequestId === activeChat.id} onClick={() => void handleResolveMessageRequest(activeChat, 'decline')} className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-zinc-200 disabled:opacity-50">Decline</button>
                  <button type="button" disabled={resolvingRequestId === activeChat.id} onClick={() => void handleResolveMessageRequest(activeChat, 'block')} className="rounded-xl border border-rose-400/20 px-4 py-2 text-xs font-semibold text-rose-300 disabled:opacity-50">Block</button>
                </div>
              </div>
            )}

            {/* Messages Body */}
            <div
              ref={messagesScrollRef}
              onScroll={(event) => {
                if (event.currentTarget.scrollTop < 120) void loadOlderMessages();
              }}
              onClick={(event) => {
                const target = event.target as HTMLElement;
                if (!target.closest('[role="menu"], [role="dialog"]')) {
                  setActiveContextMessageId(null);
                  window.dispatchEvent(new CustomEvent('nexora-message-escape', { cancelable: true }));
                }
              }}
              className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-none bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-violet-950/15 via-black to-black"
            >
              {isLoadingOlderMessages && (
                <div className="py-2 text-center text-[10px] font-mono text-violet-300/70">Loading older messages…</div>
              )}
              {activeMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center p-6">
                  <div className="w-12 h-12 rounded-2xl bg-violet-500/10 border border-white/10 flex items-center justify-center text-violet-400 mb-3 shadow-sm">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <h4 className="text-xs font-bold text-white mb-1 font-sans">Secure conversation started</h4>
                  <p className="text-[11px] text-zinc-500 max-w-xs font-sans">
                    Send a message, photo, video, document or voice note to {activeChat.partnerName}.
                  </p>
                </div>
              ) : (
                activeMessages.map((msg, index) => {
                  const isMe = msg.senderId === currentUser.id;
                  const prevMsg = activeMessages[index - 1];
                  const isGrouped = prevMsg && prevMsg.senderId === msg.senderId;

                  return (
                    <MessageBubble
                      key={msg.id}
                      message={msg}
                      isMe={isMe}
                      isGrouped={Boolean(isGrouped)}
                      isLastInGroup={true}
                      partnerName={activeChat.isGroup
                        ? (creators.find(user => user.id === msg.senderId)?.name || 'Group member')
                        : activeChat.partnerName}
                      partnerAvatar={activeChat.isGroup
                        ? (creators.find(user => user.id === msg.senderId)?.avatar || '')
                        : activeChat.partnerAvatar}
                      onViewProfile={activeChat.isGroup
                        ? () => onViewProfile?.(msg.senderId)
                        : activeChat.partnerId ? () => onViewProfile?.(activeChat.partnerId) : undefined}
                      onRetry={handleRetryMessage}
                      onCancelUpload={cancelPendingAttachmentUpload}
                      onJumpToReply={(messageId) => {
                        const container = messagesScrollRef.current;
                        const target = container ? Array.from(container.querySelectorAll<HTMLElement>('[data-message-id]')).find(element => element.dataset.messageId === messageId) : undefined;
                        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      onReply={(m) => {
                        setReplyQuoteText(m.content);
                        setReplyMessageId(m.id);
                      }}
                      onReact={handleReactMessage}
                      onDelete={handleDeleteMessage}
                      onEdit={handleEditMessage}
                      onPin={handlePinMessage}
                      searchQuery={messageSearchQuery}
                      onToggleContextMenu={(messageId) => setActiveContextMessageId(messageId)}
                      activeContextMessageId={activeContextMessageId}
                      onResolveVoiceMedia={resolvePrivateChatMedia}
                      onLongPress={(messageId) => setActiveContextMessageId(messageId)}
                      currentUserId={currentUser.id}
                      isPinned={Boolean((msg as ExtendedMessage & { isPinned?: boolean }).isPinned)}
                      isSearchMatchActive={Boolean(normalizedMessageSearch && searchMatches[activeSearchMatchIndex]?.id === msg.id)}
                      onStar={handleStarMessage}
                      isSelectionMode={selectedMessageIds.length > 0}
                      isSelected={selectedMessageIds.includes(msg.id)}
                      onSelectMessage={(message) => setSelectedMessageIds(previous => previous.includes(message.id) ? previous.filter(id => id !== message.id) : [...previous, message.id].slice(-100))}
                      groupReadCount={activeChat?.isGroup ? Object.values(msg.recipientReceipts || {}).filter(receipt => receipt.status === 'read').length : 0}
                      groupDeliveredCount={activeChat?.isGroup ? Object.values(msg.recipientReceipts || {}).filter(receipt => receipt.status === 'delivered' || receipt.status === 'read').length : 0}
                      groupRecipientCount={activeChat?.isGroup ? Math.max(0, (activeChat.membersCount || 0) - 1) : 0}
                    />
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {selectedMessageIds.length > 0 && (
              <div className="flex items-center justify-between gap-3 border-t border-violet-300/15 bg-[#100c28] px-4 py-2.5">
                <span className="text-xs font-semibold text-violet-100">{selectedMessageIds.length} selected</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => {
                    const selected = activeMessages.filter(message => selectedMessageIds.includes(message.id));
                    void navigator.clipboard.writeText(selected.map(message => message.customMediaData?.emoji || message.content || message.fileName || '').filter(Boolean).join('\n')).then(() => {
                      window.dispatchEvent(new CustomEvent('toast', { detail: 'Selected messages copied.' }));
                    }).catch(() => window.dispatchEvent(new CustomEvent('toast', { detail: 'Could not copy selected messages.' })));
                  }} className="rounded-lg px-3 py-2 text-xs text-violet-200 hover:bg-white/5">Copy</button>
                  <button type="button" onClick={() => {
                    const selected = activeMessages.filter(message => selectedMessageIds.includes(message.id) && message.senderId === currentUser.id);
                    void Promise.all(selected.map(message => handleDeleteMessage(message.id, true)));
                    setSelectedMessageIds([]);
                  }} className="rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10">Delete mine</button>
                  <button type="button" onClick={() => setSelectedMessageIds([])} className="rounded-lg px-3 py-2 text-xs text-zinc-400 hover:bg-white/5">Cancel</button>
                </div>
              </div>
            )}

            {pendingAttachmentRetry?.chatId === activeChatId && (
              <div className="mx-3 mb-2 flex items-center gap-3 rounded-xl border border-rose-400/20 bg-rose-500/[0.06] px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium text-white">Couldn't send {pendingAttachmentRetry.files.length === 1 ? pendingAttachmentRetry.files[0].name : `${pendingAttachmentRetry.files.length} attachments`}</p>
                  <p className="truncate text-[10px] text-zinc-400">{pendingAttachmentRetry.error}</p>
                </div>
                <button type="button" onClick={() => { const retry = pendingAttachmentRetry; setPendingAttachmentRetry(null); void sendAttachmentFiles(retry.files, retry.forcedType); }} className="rounded-lg bg-violet-600 px-3 py-2 text-[11px] font-semibold text-white">Retry</button>
                <button type="button" onClick={() => setPendingAttachmentRetry(null)} className="rounded-lg p-2 text-zinc-400 hover:text-white" aria-label="Dismiss attachment retry"><X className="h-4 w-4" /></button>
              </div>
            )}

            {/* Reply Preview Bar */}
            {replyQuoteText && (
              <div className="px-4 py-2 bg-violet-950/40 border-t border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <Quote className="w-4 h-4 text-violet-400 shrink-0" />
                  <span className="text-xs text-zinc-300 truncate font-sans">
                    Replying to: {replyQuoteText}
                  </span>
                </div>
                <button
                  onClick={() => { setReplyQuoteText(null); setReplyMessageId(null); }}
                  className="p-1 text-zinc-400 hover:text-white rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Chat Input Footer */}
            {isIncomingMessageRequest ? (
              <div className="border-t border-white/10 bg-black/70 px-4 py-4 text-center text-xs text-zinc-400">Accept this request to reply and share media.</div>
            ) : hasSentRequestIntroduction ? (
              <div className="border-t border-white/10 bg-black/70 px-4 py-4 text-center">
                <p className="text-xs font-semibold text-violet-200">Your introduction has been sent.</p>
                <p className="mt-1 text-[11px] text-zinc-400">You can continue messaging once they accept your request.</p>
              </div>
            ) : (
            <div className="p-3 border-t border-white/10 bg-black/80 backdrop-blur-md relative">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Open attachment options"
                  onClick={() => setShowAttachmentMenu(true)}
                  className="p-2.5 bg-white/5 hover:bg-violet-600/30 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer"
                  title="Attach"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  aria-label={showEmojiPicker ? "Close emoji picker" : "Open emoji picker"}
                  aria-expanded={showEmojiPicker}
                  onClick={() => setShowEmojiPicker(prev => !prev)}
                  className="p-2.5 bg-white/5 hover:bg-violet-600/30 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer"
                  title="Emoji"
                >
                  <Smile className="w-4 h-4" />
                </button>

                <input
                  type="text"
                  value={newMessageText}
                  onChange={(e) => handleMessageInputChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  aria-label="Message"
                  placeholder="Type a message..."
                  className="flex-1 bg-zinc-900 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 transition-all font-sans"
                />

                <button
                  type="button"
                  aria-label="Record a voice note"
                  onClick={() => setShowVoiceRecorder(true)}
                  className="p-2.5 bg-white/5 hover:bg-violet-600/30 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer"
                  title="Voice Note"
                >
                  <Mic className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  aria-label="Send message"
                  onClick={() => handleSendMessage()}
                  disabled={!newMessageText.trim() || isUploadingAttachment}
                  className="p-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:hover:bg-violet-600 text-white rounded-xl shadow-lg transition-all flex items-center justify-center cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center p-8">
            <div className="w-16 h-16 rounded-3xl bg-violet-500/10 border border-white/10 flex items-center justify-center text-violet-400 mb-4 shadow-md">
              <MessageSquare className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-white mb-1 font-sans">Select a conversation</h3>
            <p className="text-xs text-zinc-500 max-w-sm font-sans">
              Choose a conversation from the left inbox or start a new message to begin secure messaging.
            </p>
          </div>
        )}
      </div>

      {/* NEW MESSAGE MODAL */}
      <AnimatePresence>
        {showNewMessageModal && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-md bg-[#0d0a1f] border border-white/10 rounded-2xl shadow-md overflow-hidden flex flex-col max-h-[85vh]"
            >
              <div className="p-4 border-b border-white/10 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white font-sans">{copy.inboxNewMessage}</h3>
                <button
                  onClick={() => setShowNewMessageModal(false)}
                  className="p-1.5 text-zinc-400 hover:text-white rounded-lg transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 border-b border-white/5">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="Search people..."
                    className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500 font-sans"
                    autoFocus
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-white/5 p-2">
                {availableUsers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-500">
                    No users found.
                  </div>
                ) : (
                  availableUsers.map(user => (
                    <button
                      type="button"
                      key={user.id}
                      onClick={() => handleStartChatWithUser(user)}
                      aria-label={`Start a conversation with ${user.name}`}
                      className="w-full text-left flex items-center gap-3 p-3 hover:bg-white/5 rounded-xl cursor-pointer transition-all focus-visible:outline-2 focus-visible:outline-violet-300 focus-visible:outline-offset-[-2px]"
                    >
                      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-violet-500/15 text-xs font-bold text-violet-200">
                        {chatInitials(user.name)}
                        {user.avatar && <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(user.avatar))} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 h-full w-full rounded-xl object-cover" />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate font-sans">{user.name}</span>
                          {user.isVerified && <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />}
                        </div>
                        <p className="text-[10px] text-zinc-500 font-mono truncate">@{user.username}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {showGroupDetails && activeChat?.isGroup && isServerBackedInbox && (
        <GroupChatDetailsModal
          chat={activeChat}
          currentUserId={currentUser.id}
          creators={creators}
          onClose={() => setShowGroupDetails(false)}
          onLeft={() => setActiveChatId(null)}
          onViewProfile={userId => {
            setShowGroupDetails(false);
            onViewProfile?.(userId);
          }}
          onUpdated={patch => {
            setChats(previous => previous.map(item => item.id === activeChatId ? { ...item, ...patch } : item));
            setMessageRequests(previous => previous.map(item => item.id === activeChat.id ? { ...item, ...patch } : item));
          }}
        />
      )}

      <CreateGroupChatModal
        isOpen={showCreateGroupModal && isServerBackedInbox}
        locale={locale}
        currentUserId={currentUser.id}
        creators={creators}
        onClose={() => setShowCreateGroupModal(false)}
        onCreate={async (name, description, participantIds, groupPhotoUrl) => {
          const created = await createGroupChat(name, description, participantIds, groupPhotoUrl);
          setShowCreateGroupModal(false);
          setInboxTab('chats');
          setActiveChatId(created.chatId);
          window.dispatchEvent(new CustomEvent('toast', { detail: copy.inboxGroupCreatedNotice }));
        }}
      />

      <input ref={galleryInputRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={event => { void sendAttachmentFiles(event.target.files); event.currentTarget.value = ''; }} />
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={event => { void sendAttachmentFiles(event.target.files, 'image'); event.currentTarget.value = ''; }} />
      <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={event => { void sendAttachmentFiles(event.target.files, 'video'); event.currentTarget.value = ''; }} />
      <input ref={documentInputRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.csv,.rtf,.md,.json,.xml,.zip,.7z,.rar,.tar,.gz,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.text,application/vnd.oasis.opendocument.spreadsheet,application/vnd.oasis.opendocument.presentation,text/plain,text/csv,application/rtf,application/json,application/xml,application/zip" className="hidden" onChange={event => { void sendAttachmentFiles(event.target.files, 'document'); event.currentTarget.value = ''; }} />
      <input ref={audioInputRef} type="file" accept="audio/*" className="hidden" onChange={event => { void sendAttachmentFiles(event.target.files, 'audio'); event.currentTarget.value = ''; }} />

      {/* ATTACHMENT MENU */}
      <AttachmentMenu
        isOpen={showAttachmentMenu}
        onClose={() => setShowAttachmentMenu(false)}
        onSelect={(id) => {
          if (id === 'camera') cameraInputRef.current?.click();
          else if (id === 'gallery') galleryInputRef.current?.click();
          else if (id === 'video') videoInputRef.current?.click();
          else if (id === 'document') documentInputRef.current?.click();
          else if (id === 'audio') audioInputRef.current?.click();
          else window.dispatchEvent(new CustomEvent('toast', { detail: `${id} is not available in this chat yet.` }));
        }}
      />

      {/* VOICE RECORDER */}
      {showVoiceRecorder && (
        <VoiceRecorder
          onSendMessage={async (audioBlob, duration) => {
            if (!activeChatId) throw new Error('Open a conversation before sending a voice note.');
            const chatId = activeChatId;
            const extension = voiceRecordingExtension(audioBlob.type);
            const contentType = normalizeChatAttachmentContentType(`voice.${extension}`, audioBlob.type);
            const uploadBlob = audioBlob.type.split(';')[0].trim().toLowerCase() === contentType
              ? audioBlob
              : new Blob([audioBlob], { type: contentType });
            const voiceFile = new File([uploadBlob], `voice-note-${Date.now()}.${extension}`, { type: contentType });
            const uploadId = `upload-voice-${Date.now()}`;
            const controller = new AbortController();
            uploadControllersRef.current.set(uploadId, controller);
            pendingUploadFilesRef.current.set(uploadId, { file: voiceFile, forcedType: 'audio', previewUrl: '' });
            const pendingMessage: ExtendedMessage = {
              id: uploadId, chatId, senderId: currentUser.id, content: '',
              timestamp: new Date().toISOString(), status: 'sending',
              customMediaType: 'uploading_attachment', mediaType: 'audio',
              fileName: `Voice note · ${duration}s`,
              customMediaData: { uploadType: 'audio', uploadProgress: 0, uploadError: '' },
            };
            setLocalMessages(previous => ({ ...previous, [chatId]: [...(previous[chatId] || []), pendingMessage] }));
            setIsUploadingAttachment(true);
            try {
              const uploaded = await uploadPrivateChatMediaFile({
                file: voiceFile, userId: currentUser.id, chatId,
                fileName: voiceFile.name, signal: controller.signal,
                onProgress: progress => setLocalMessages(previous => ({
                  ...previous,
                  [chatId]: (previous[chatId] || []).map(item => item.id === uploadId
                    ? { ...item, customMediaData: { ...item.customMediaData, uploadProgress: progress } }
                    : item),
                })),
              });
              pendingUploadFilesRef.current.delete(uploadId);
              uploadControllersRef.current.delete(uploadId);
              setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).filter(item => item.id !== uploadId) }));
              if (sendingMessageRef.current) throw new Error('Another message is still being sent. Please retry your voice note.');
              const sent = await handleSendMessage('', {
                type: 'voice', url: uploaded.storagePath,
                name: `Voice Note (${duration}s)`, duration, contentType: uploaded.contentType, size: uploaded.size
              });
              if (!sent) throw new Error('The voice note uploaded, but its message could not be saved. Please retry.');
              setShowVoiceRecorder(false);
            } catch (error) {
              if (controller.signal.aborted) {
                pendingUploadFilesRef.current.delete(uploadId);
                setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).filter(item => item.id !== uploadId) }));
              } else {
                pendingUploadFilesRef.current.delete(uploadId);
                setLocalMessages(previous => ({ ...previous, [chatId]: (previous[chatId] || []).filter(item => item.id !== uploadId) }));
              }
              uploadControllersRef.current.delete(uploadId);
              throw error;
            } finally {
              setIsUploadingAttachment(false);
            }
          }}
          onCancel={() => setShowVoiceRecorder(false)}
        />
      )}

      {/* EMOJI PICKER */}
      {showEmojiPicker && (
        <EmojiPicker
          isOpen={showEmojiPicker}
          onClose={() => setShowEmojiPicker(false)}
          onSelect={(emoji) => {
            setNewMessageText(prev => prev + emoji);
            setShowEmojiPicker(false);
          }}
          onSelectSticker={(sticker) => {
            void handleSendMessage('', { type: 'sticker', url: sticker.emoji, name: sticker.label });
          }}
        />
      )}

      {/* MEDIA GALLERY */}
      {showMediaGallery && activeChat && (
        <MediaGallery
          isOpen={showMediaGallery}
          onClose={() => setShowMediaGallery(false)}
          chatId={activeChat.id}
          chatPartnerName={activeChat.partnerName}
          currentUserId={currentUser.id}
          messages={activeMessages}
          hasMoreHistory={Boolean(activeChatId && hasOlderMessages[activeChatId])}
          isLoadingOlder={isLoadingOlderMessages}
          onLoadOlder={() => void loadOlderMessages()}
        />
      )}


    </div>
  );
}