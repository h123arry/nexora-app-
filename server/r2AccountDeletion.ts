import type { Firestore } from 'firebase-admin/firestore';
import {
  deleteR2MediaAssetObjects,
  deleteR2Prefix,
  type R2Config,
  type R2Fetch,
} from './r2Storage.js';

export type R2AccountCleanupProgress = (deletedObjects: number) => Promise<void>;

function assertOwnerId(ownerId: string): void {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(ownerId)) throw new Error('Invalid R2 account owner identifier.');
}

function isSafeChatId(chatId: unknown): chatId is string {
  return typeof chatId === 'string'
    && /^[A-Za-z0-9_.-]{1,256}$/.test(chatId)
    && chatId !== '.'
    && chatId !== '..';
}

export async function collectR2PrivateChatIds(db: Firestore, ownerId: string): Promise<string[]> {
  assertOwnerId(ownerId);
  const [assetRows, chats] = await Promise.all([
    db.collection('privateChatMediaAssets').where('ownerId', '==', ownerId).get(),
    db.collection('chats').where('participants', 'array-contains', ownerId).get(),
  ]);
  const chatIds = new Set<string>();
  for (const row of assetRows.docs) {
    const chatId = row.get('chatId');
    if (isSafeChatId(chatId)) chatIds.add(chatId);
  }
  for (const chat of chats.docs) {
    if (isSafeChatId(chat.id)) chatIds.add(chat.id);
  }
  return [...chatIds].sort();
}

/**
 * Delete every R2 object owned by an account, including originals, processed
 * renditions, private-chat attachments and orphaned objects under known owner prefixes.
 */
export async function deleteR2AccountMedia(
  db: Firestore,
  config: R2Config,
  ownerId: string,
  fetcher: R2Fetch = fetch,
  onBatch?: R2AccountCleanupProgress,
): Promise<number> {
  assertOwnerId(ownerId);
  const chatIds = await collectR2PrivateChatIds(db, ownerId);
  const prefixes = [
    `users/${ownerId}/media/`,
    `processed/${ownerId}/`,
    ...chatIds.map(chatId => `chats/${chatId}/media/${ownerId}/`),
  ];
  let deletedObjects = 0;
  for (const prefix of prefixes) {
    const count = await deleteR2Prefix(config, prefix, fetcher, async prefixDeleted => {
      await onBatch?.(deletedObjects + prefixDeleted);
    });
    deletedObjects += count;
    await onBatch?.(deletedObjects);
  }
  return deletedObjects;
}

export { deleteR2MediaAssetObjects };
