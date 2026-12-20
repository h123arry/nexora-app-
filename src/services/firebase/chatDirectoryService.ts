import { collection, collectionGroup, doc, getDoc, limit, onSnapshot, orderBy, query, where, type Unsubscribe } from 'firebase/firestore';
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

/** Direct chats retain their participant index; groups are discovered from per-member records. */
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
  let membershipRequest = 0;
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

  const membershipQuery = query(
    collectionGroup(db, 'members'),
    where('userId', '==', uid),
    limit(MAX_INBOX_CHATS),
  );
  const membershipUnsubscribe = onSnapshot(membershipQuery, snapshot => {
    const requestId = ++membershipRequest;
    const refs = snapshot.docs
      .map(member => member.ref.parent.parent)
      .filter((ref): ref is DocumentReference<DocumentData> => ref !== null);
    void Promise.all(refs.map(ref => getDoc(ref))).then(documents => {
      if (requestId !== membershipRequest) return;
      groupChats.clear();
      documents.forEach(chatDoc => {
        if (!chatDoc.exists()) return;
        const chat = mapInboxChatRecord(chatDoc.id, chatDoc.data() as Record<string, unknown>, uid, creators, true);
        if (chat?.isGroup) groupChats.set(chatDoc.id, chat);
      });
      emit();
    }).catch(error => onError?.(error instanceof Error ? error : new Error('Group conversations could not be loaded.')));
  }, error => onError?.(error));

  return () => {
    membershipRequest += 1;
    directUnsubscribe();
    membershipUnsubscribe();
  };
}
