import { collection, doc, limit, onSnapshot, orderBy, query, where, type Unsubscribe } from 'firebase/firestore';
import type { Chat, User } from '../../types';
import { auth, db } from './config';
import { mapInboxChatRecord } from '../messaging/chatDirectory';

const MAX_INBOX_CHATS = 100;

function sortAndEmit(
  directChats: Map<string, Chat>,
  groupChats: Map<string, Chat>,
  onChats: (chats: Chat[]) => void,
): void {
  const merged = new Map<string, Chat>(directChats);
  groupChats.forEach((chat, id) => merged.set(id, chat));
  onChats([...merged.values()]
    .sort((a, b) => (Date.parse(b.lastTimestamp || '') || 0) - (Date.parse(a.lastTimestamp || '') || 0))
    .slice(0, MAX_INBOX_CHATS));
}

/** Direct chats use their participant index; groups use per-user membership indexes and live chat listeners. */
export function watchInboxChats(
  uid: string,
  creators: User[],
  onChats: (chats: Chat[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error('Sign in to access your conversations.');
  }

  const directChats = new Map<string, Chat>();
  const groupChats = new Map<string, Chat>();
  const groupUnsubscribes = new Map<string, Unsubscribe>();
  const emit = () => sortAndEmit(directChats, groupChats, onChats);

  const directQuery = query(
    collection(db, 'chats'),
    where('participants', 'array-contains', uid),
    orderBy('lastTimestamp', 'desc'),
    limit(MAX_INBOX_CHATS),
  );
  const directUnsubscribe = onSnapshot(directQuery, snapshot => {
    directChats.clear();
    snapshot.docs.forEach(item => {
      const chat = mapInboxChatRecord(item.id, item.data(), uid, creators);
      if (chat) directChats.set(item.id, chat);
    });
    emit();
  }, error => onError?.(error));

  const membershipQuery = query(collection(db, 'users', uid, 'groupMemberships'), limit(MAX_INBOX_CHATS));
  const membershipUnsubscribe = onSnapshot(membershipQuery, snapshot => {
    const activeIds = new Set(snapshot.docs.map(member => member.id));
    for (const [chatId, unsubscribe] of groupUnsubscribes) {
      if (activeIds.has(chatId)) continue;
      unsubscribe();
      groupUnsubscribes.delete(chatId);
      groupChats.delete(chatId);
    }
    snapshot.docs.forEach(member => {
      const chatId = member.id;
      if (groupUnsubscribes.has(chatId)) return;
      const unsubscribe = onSnapshot(doc(db, 'chats', chatId), chatSnapshot => {
        if (!chatSnapshot.exists()) {
          groupChats.delete(chatId);
        } else {
          const chat = mapInboxChatRecord(chatSnapshot.id, chatSnapshot.data() as Record<string, unknown>, uid, creators, true);
          if (chat?.isGroup) groupChats.set(chatId, chat);
          else groupChats.delete(chatId);
        }
        emit();
      }, error => onError?.(error));
      groupUnsubscribes.set(chatId, unsubscribe);
    });
    emit();
  }, error => onError?.(error));

  return () => {
    directUnsubscribe();
    membershipUnsubscribe();
    groupUnsubscribes.forEach(unsubscribe => unsubscribe());
    groupUnsubscribes.clear();
  };
}
