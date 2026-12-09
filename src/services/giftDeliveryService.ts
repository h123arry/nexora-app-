import { httpsCallable } from 'firebase/functions';
import { collection, limit, onSnapshot, orderBy, query, where, type Unsubscribe } from 'firebase/firestore';
import { db, functions } from '../lib/firebase';

export type GiftAnimationClass = 'sparkle' | 'reveal' | 'cinematic' | 'legendary';
export interface LiveGiftEvent {
  transactionId: string;
  targetId: string;
  senderId: string;
  senderName: string;
  creatorName: string;
  giftId: string;
  giftName: string;
  giftImage: string;
  animation: GiftAnimationClass;
  rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
  quantity: number;
  totalNex: number;
  createdAt?: { toMillis?: () => number } | null;
  testOnly?: boolean;
}
export interface SendGiftInput {
  recipientId: string;
  giftId: string;
  quantity?: number;
  contextType: 'live' | 'profile' | 'post';
  contextId: string;
  idempotencyKey: string;
}
export interface SendGiftResult { giftId: string; replayed: boolean; status: 'delivered'; units?: number; currency?: 'NEX'; testOnly?: boolean; }
export async function transferOwnedNexGift(input: SendGiftInput): Promise<SendGiftResult> {
  const call = httpsCallable<SendGiftInput, SendGiftResult>(functions, 'transferOwnedNexGift');
  return (await call({ ...input, quantity: input.quantity ?? 1 })).data;
}

/** Legacy NEX-paid delivery remains available only to existing callers during migration. */
export async function sendNexGift(input: SendGiftInput): Promise<SendGiftResult> {
  const call = httpsCallable<SendGiftInput, SendGiftResult>(functions, 'sendNexGift');
  return (await call({ ...input, quantity: input.quantity ?? 1 })).data;
}
export function subscribeToLiveGiftEvents(
  streamId: string,
  onEvents: (events: LiveGiftEvent[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const eventsQuery = query(
    collection(db, 'giftDeliveryEvents'),
    where('targetType', '==', 'live'),
    where('targetId', '==', streamId),
    orderBy('createdAt', 'desc'),
    limit(40),
  );
  return onSnapshot(eventsQuery, snapshot => {
    onEvents(snapshot.docs.map(item => ({ transactionId: item.id, ...item.data() } as LiveGiftEvent)));
  }, error => onError?.(error));
}
