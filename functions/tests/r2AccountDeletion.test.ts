import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { processR2AccountDeletion } from '../../server/r2AccountDeletion.ts';
import type { R2Config } from '../../server/r2Storage.ts';

const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-nexora-r2-cleanup' }, 'r2-account-deletion-tests');
const db = getFirestore(app);
const config: R2Config = {
  accountId: 'account123',
  bucket: 'nexora-media',
  accessKeyId: 'access-key',
  secretAccessKey: 'secret-key',
  endpoint: 'https://account123.r2.cloudflarestorage.com',
};
const requestId = 'r2-cleanup-request';
const userId = 'r2-cleanup-user';
const leaseId = '123e4567-e89b-12d3-a456-426614174000';
const callerEmail = 'firebase-worker@nexora-prod-voiceharrison.iam.gserviceaccount.com';

async function clearFixtures(): Promise<void> {
  await db.recursiveDelete(db.collection('accountLifecycleRequests').doc(requestId));
  await db.recursiveDelete(db.collection('accountLifecycleRequests').doc('r2-cleanup-expired'));
  await db.recursiveDelete(db.collection('privateChatMediaAssets').doc('r2-cleanup-asset'));
  await db.recursiveDelete(db.collection('chats').doc('r2-cleanup-chat-a'));
  await db.recursiveDelete(db.collection('chats').doc('r2-cleanup-chat-b'));
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'R2 account deletion tests require the Firestore Emulator.');
  await clearFixtures();
});

after(async () => {
  await clearFixtures();
  await deleteApp(app);
});

test('R2 account cleanup is leased, auditable and removes all owner-scoped object prefixes', async () => {
  await db.collection('accountLifecycleRequests').doc(requestId).set({
    type: 'delete_account',
    requesterId: userId,
    status: 'processing',
    leaseId,
    leaseExpiresAt: Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
  });
  await db.collection('privateChatMediaAssets').doc('r2-cleanup-asset').set({
    ownerId: userId,
    chatId: 'r2-cleanup-chat-a',
    storagePath: 'chats/r2-cleanup-chat-a/media/r2-cleanup-user/asset-a',
  });
  await db.collection('chats').doc('r2-cleanup-chat-b').set({
    participants: [userId, 'other-user'],
  });

  const listedPrefixes: string[] = [];
  const deletedKeys: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (init?.method === 'DELETE') {
      deletedKeys.push(decodeURIComponent(url.pathname.split('/').slice(2).join('/')));
      return new Response(null, { status: 204 });
    }
    const prefix = url.searchParams.get('prefix') || '';
    listedPrefixes.push(prefix);
    const suffix = prefix === `users/${userId}/media/`
      ? 'original-1'
      : prefix === `processed/${userId}/`
        ? 'media-1/720p/video.mp4'
        : prefix === `chats/r2-cleanup-chat-a/media/${userId}/`
          ? 'private-a'
          : prefix === `chats/r2-cleanup-chat-b/media/${userId}/`
            ? 'private-b'
            : '';
    const key = suffix ? `${prefix}${suffix}` : '';
    return new Response(
      key
        ? `<ListBucketResult><Contents><Key>${encodeURIComponent(key)}</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`
        : '<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>',
      { status: 200 },
    );
  };

  const deletedObjects = await processR2AccountDeletion(db, config, {
    requestId,
    userId,
    leaseId,
    callerEmail,
  }, fetcher);

  assert.equal(deletedObjects, 4);
  assert.deepEqual(listedPrefixes, [
    `users/${userId}/media/`,
    `processed/${userId}/`,
    `chats/r2-cleanup-chat-a/media/${userId}/`,
    `chats/r2-cleanup-chat-b/media/${userId}/`,
  ]);
  assert.equal(deletedKeys.length, 4);
  const request = await db.collection('accountLifecycleRequests').doc(requestId).get();
  assert.equal(request.get('r2Cleanup.status'), 'complete');
  assert.equal(request.get('r2Cleanup.leaseId'), leaseId);
  assert.equal(request.get('r2Cleanup.deletedObjects'), 4);
  assert.equal(request.get('r2Cleanup.callerEmail'), callerEmail);
});

test('R2 account cleanup refuses expired or mismatched deletion leases before listing objects', async () => {
  await db.collection('accountLifecycleRequests').doc('r2-cleanup-expired').set({
    type: 'delete_account',
    requesterId: userId,
    status: 'processing',
    leaseId,
    leaseExpiresAt: Timestamp.fromMillis(Date.now() - 1000),
  });
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return new Response('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>', { status: 200 });
  };
  await assert.rejects(
    processR2AccountDeletion(db, config, {
      requestId: 'r2-cleanup-expired',
      userId,
      leaseId,
      callerEmail,
    }, fetcher),
    /lease is no longer current/,
  );
  assert.equal(calls, 0);
});
