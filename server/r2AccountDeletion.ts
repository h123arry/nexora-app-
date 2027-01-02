import { FieldValue, Timestamp, type Firestore, type Query, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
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

const CHAT_LOOKUP_PAGE_SIZE = 200;

async function visitQueryPages(
  query: Query,
  visitor: (row: QueryDocumentSnapshot) => void,
): Promise<void> {
  let cursor: QueryDocumentSnapshot | undefined;
  while (true) {
    let pageQuery = query.limit(CHAT_LOOKUP_PAGE_SIZE);
    if (cursor) pageQuery = pageQuery.startAfter(cursor);
    const page = await pageQuery.get();
    if (page.empty) return;
    for (const row of page.docs) visitor(row);
    cursor = page.docs[page.docs.length - 1];
    if (page.size < CHAT_LOOKUP_PAGE_SIZE) return;
  }
}

export async function collectR2PrivateChatIds(db: Firestore, ownerId: string): Promise<string[]> {
  assertOwnerId(ownerId);
  const chatIds = new Set<string>();
  await Promise.all([
    visitQueryPages(
      db.collection('privateChatMediaAssets').where('ownerId', '==', ownerId),
      row => {
        const chatId = row.get('chatId');
        if (isSafeChatId(chatId)) chatIds.add(chatId);
      },
    ),
    visitQueryPages(
      db.collection('chats').where('participants', 'array-contains', ownerId),
      row => {
        if (isSafeChatId(row.id)) chatIds.add(row.id);
      },
    ),
  ]);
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


export type ProcessR2AccountDeletionInput = {
  requestId: string;
  userId: string;
  leaseId: string;
  callerEmail: string;
};

function isCurrentDeletionLease(snapshot: FirebaseFirestore.DocumentSnapshot, input: ProcessR2AccountDeletionInput): boolean {
  const expiry = snapshot.get('leaseExpiresAt');
  const expiresAt = expiry instanceof Timestamp
    ? expiry.toMillis()
    : expiry && typeof expiry.toMillis === 'function'
      ? Number(expiry.toMillis())
      : 0;
  return snapshot.exists
    && snapshot.get('type') === 'delete_account'
    && snapshot.get('requesterId') === input.userId
    && snapshot.get('status') === 'processing'
    && snapshot.get('leaseId') === input.leaseId
    && expiresAt > Date.now();
}

/** Execute an idempotent R2 cleanup only for the currently leased account-deletion request. */
export async function processR2AccountDeletion(
  db: Firestore,
  config: R2Config,
  input: ProcessR2AccountDeletionInput,
  fetcher: R2Fetch = fetch,
): Promise<number> {
  assertOwnerId(input.userId);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(input.requestId)
    || !/^[A-Za-z0-9-]{16,64}$/.test(input.leaseId)
    || !/^[^@\\s]+@(?:[A-Za-z0-9-]+\\.)*gserviceaccount\\.com$/i.test(input.callerEmail)) {
    throw new Error('Invalid internal R2 account-deletion identity.');
  }
  const requestRef = db.collection('accountLifecycleRequests').doc(input.requestId);
  const assertLease = async (): Promise<void> => db.runTransaction(async transaction => {
    const request = await transaction.get(requestRef);
    if (!isCurrentDeletionLease(request, input)) throw new Error('The account-deletion lease is no longer current.');
  });
  await assertLease();

  const extendLease = async (deletedObjects: number): Promise<void> => {
    await db.runTransaction(async transaction => {
      const request = await transaction.get(requestRef);
      if (!isCurrentDeletionLease(request, input)) throw new Error('The account-deletion lease was lost during R2 cleanup.');
      transaction.update(requestRef, {
        leaseExpiresAt: Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
        r2Cleanup: {
          status: 'processing',
          leaseId: input.leaseId,
          callerEmail: input.callerEmail,
          deletedObjects,
          updatedAt: FieldValue.serverTimestamp(),
        },
      });
    });
  };

  await extendLease(0);
  const deletedObjects = await deleteR2AccountMedia(db, config, input.userId, fetcher, extendLease);
  await db.runTransaction(async transaction => {
    const request = await transaction.get(requestRef);
    if (!isCurrentDeletionLease(request, input)) throw new Error('The account-deletion lease was lost before R2 cleanup completed.');
    transaction.update(requestRef, {
      leaseExpiresAt: Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
      r2Cleanup: {
        status: 'complete',
        leaseId: input.leaseId,
        callerEmail: input.callerEmail,
        deletedObjects,
        completedAt: FieldValue.serverTimestamp(),
      },
    });
  });
  return deletedObjects;
}
