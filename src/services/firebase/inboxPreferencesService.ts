import { collection, doc, onSnapshot, runTransaction, serverTimestamp, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from './config';

export interface InboxChatPreference {
  chatId: string;
  pinned: boolean;
  archived: boolean;
  muted: boolean;
  favorite: boolean;
}

function requireOwner(uid: string): void {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Sign in to update inbox preferences.');
}

function validChatId(chatId: string): void {
  if (!chatId || chatId.length > 150 || chatId.includes('/')) throw new Error('A valid conversation is required.');
}

/** Real-time account-owned preferences. These follow the user across signed-in devices. */
export function watchInboxPreferences(
  uid: string,
  onPreferences: (preferences: InboxChatPreference[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  requireOwner(uid);
  return onSnapshot(collection(db, 'users', uid, 'inboxPreferences'), snapshot => {
    onPreferences(snapshot.docs.map(item => ({
      chatId: item.id,
      pinned: item.data().pinned === true,
      archived: item.data().archived === true,
      muted: item.data().muted === true,
      favorite: item.data().favorite === true,
    })).filter(item => item.pinned || item.archived || item.muted || item.favorite));
  }, error => onError?.(error));
}

export async function setInboxChatPreference(
  uid: string,
  chatId: string,
  patch: Partial<Pick<InboxChatPreference, 'pinned' | 'archived' | 'muted' | 'favorite'>>,
): Promise<void> {
  requireOwner(uid);
  validChatId(chatId);
  if (typeof patch.pinned !== 'boolean' && typeof patch.archived !== 'boolean' && typeof patch.muted !== 'boolean' && typeof patch.favorite !== 'boolean') {
    throw new Error('Choose an inbox preference to update.');
  }
  const ref = doc(db, 'users', uid, 'inboxPreferences', chatId);
  await runTransaction(db, async transaction => {
    const current = await transaction.get(ref);
    transaction.set(ref, {
      chatId,
      pinned: typeof patch.pinned === 'boolean' ? patch.pinned : current.data()?.pinned === true,
      archived: typeof patch.archived === 'boolean' ? patch.archived : current.data()?.archived === true,
      muted: typeof patch.muted === 'boolean' ? patch.muted : current.data()?.muted === true,
      favorite: typeof patch.favorite === 'boolean' ? patch.favorite : current.data()?.favorite === true,
      updatedAt: serverTimestamp(),
    });
  });
}
