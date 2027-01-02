import { after, before, test as it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getPublicOriginAttributionForViewer } from '../src/originAttributionViewer.js';

const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-nexora-origin-viewer' }, 'origin-attribution-viewer-tests-mainline');
const db = getFirestore(app);
const viewerUid = 'origin-viewer-account';
const derivativeOwnerUid = 'origin-viewer-remixer';
const sourceOwnerUid = 'origin-viewer-source';
const derivativePostId = 'origin-viewer-derivative-post';
const derivativeAssetId = 'origin-viewer-derivative-asset';
const sourcePostId = 'origin-viewer-source-post';
const sourceAssetId = 'origin-viewer-source-asset';
const selfSourcePostId = 'origin-viewer-self-source-post';
const selfSourceAssetId = 'origin-viewer-self-source-asset';
const viewerAccount = db.doc(`users/${viewerUid}`);
const derivativeAccount = db.doc(`users/${derivativeOwnerUid}`);
const sourceAccount = db.doc(`users/${sourceOwnerUid}`);
const viewerSettings = viewerAccount.collection('settings').doc('preferences');
const derivativeSettings = derivativeAccount.collection('settings').doc('preferences');
const sourceSettings = sourceAccount.collection('settings').doc('preferences');
const derivativeOrigin = db.doc(`mediaOrigins/${derivativeAssetId}`);
const derivativeAsset = db.doc(`mediaAssets/${derivativeAssetId}`);
const sourceOrigin = db.doc(`mediaOrigins/${sourceAssetId}`);
const sourceAsset = db.doc(`mediaAssets/${sourceAssetId}`);
const derivativePost = db.doc(`posts/${derivativePostId}`);
const sourcePost = db.doc(`posts/${sourcePostId}`);
const selfSourcePost = db.doc(`posts/${selfSourcePostId}`);
const selfSourceOrigin = db.doc(`mediaOrigins/${selfSourceAssetId}`);
const selfSourceAsset = db.doc(`mediaAssets/${selfSourceAssetId}`);
const lineageEvent = derivativeOrigin.collection('events').doc(`derivative_${derivativeAssetId}`);

async function restoreSourceAccount() {
  await sourceAccount.set({ accountStatus: 'active' }, { merge: true });
}
async function restoreDerivativeAccount() {
  await derivativeAccount.set({ accountStatus: 'active' }, { merge: true });
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Origin viewer tests require the Firestore Emulator.');
  await Promise.all([
    viewerAccount.set({ accountStatus: 'active' }),
    derivativeAccount.set({ accountStatus: 'active' }),
    sourceAccount.set({ accountStatus: 'active' }),
    viewerSettings.set({ messaging: { blockedUserIds: [] }, feed: { blockedCreatorIds: [] } }),
    derivativeSettings.set({ privacy: { isPrivateAccount: false }, messaging: { blockedUserIds: [] }, feed: { blockedCreatorIds: [] } }),
    sourceSettings.set({ privacy: { isPrivateAccount: false }, messaging: { blockedUserIds: [] }, feed: { blockedCreatorIds: [] } }),
    derivativePost.set({ userId: derivativeOwnerUid, audience: 'public', mediaAssetId: derivativeAssetId }),
    sourcePost.set({ userId: sourceOwnerUid, audience: 'public', mediaAssetId: sourceAssetId, username: 'sourcecreator', name: 'Source Creator', avatar: 'https://example.test/avatar.png' }),
    selfSourcePost.set({ userId: derivativeOwnerUid, audience: 'public', mediaAssetId: selfSourceAssetId, username: 'remixer', name: 'Remixer' }),
    selfSourceOrigin.set({ ownerUid: derivativeOwnerUid, mediaGeneration: '1' }),
    selfSourceAsset.set({ ownerId: derivativeOwnerUid, status: 'ready' }),
    derivativeOrigin.set({ ownerUid: derivativeOwnerUid, mediaGeneration: '2' }),
    derivativeAsset.set({ ownerId: derivativeOwnerUid, status: 'ready' }),
    sourceOrigin.set({ ownerUid: sourceOwnerUid, mediaGeneration: '1' }),
    sourceAsset.set({ ownerId: sourceOwnerUid, status: 'ready' }),
  ]);
  await lineageEvent.set({
    eventType: 'remix_created',
    assetId: derivativeAssetId,
    actorUid: derivativeOwnerUid,
    disclosureSource: 'platform_observed',
    schemaVersion: 1,
    parentAssetIds: [sourceAssetId],
    parentAttribution: [{ sourceAssetId, creatorUid: sourceOwnerUid, permissionSnapshot: 'allow_with_attribution' }],
  });
});

after(async () => {
  await Promise.all([
    lineageEvent.delete(),
    derivativeOrigin.delete(),
    derivativeAsset.delete(),
    sourceOrigin.delete(),
    sourceAsset.delete(),
    selfSourceOrigin.delete(),
    selfSourceAsset.delete(),
    derivativePost.delete(),
    sourcePost.delete(),
    selfSourcePost.delete(),
    viewerSettings.delete(),
    derivativeSettings.delete(),
    sourceSettings.delete(),
    viewerAccount.delete(),
    derivativeAccount.delete(),
    sourceAccount.delete(),
    db.doc('posts/origin-viewer-duplicate-source').delete(),
  ]);
  await deleteApp(app);
});

it('returns only the permitted public source identity and no private asset identifiers', async () => {
  const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
  assert.equal(result.hasLineage, true);
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].available, true);
  assert.equal('postId' in result.sources[0], false);
  assert.equal(result.sources[0].username, 'sourcecreator');
  assert.equal(result.sources[0].creatorProfileId, sourceOwnerUid);
  assert.equal('sourceAssetId' in result.sources[0], false);
  assert.equal('creatorUid' in result.sources[0], false);
});

it('hides sources that become private, follower-only, deleted or ambiguously bound', async t => {
  await t.test('private account', async () => {
    await sourceSettings.set({ privacy: { isPrivateAccount: true } }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await sourceSettings.set({ privacy: { isPrivateAccount: false } }, { merge: true });
  });
  await t.test('follower-only post', async () => {
    await sourcePost.set({ audience: 'followers' }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await sourcePost.set({ audience: 'public' }, { merge: true });
  });
  await t.test('deleted post', async () => {
    await sourcePost.set({ deleted: true }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await sourcePost.set({ deleted: false }, { merge: true });
  });
  await t.test('ambiguous media binding', async () => {
    const duplicate = db.doc('posts/origin-viewer-duplicate-source');
    await duplicate.set({ userId: sourceOwnerUid, audience: 'public', mediaAssetId: sourceAssetId });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await duplicate.delete();
  });
});

it('hides sources when the viewer or source creator blocks the other', async t => {
  await t.test('viewer blocked source', async () => {
    await viewerSettings.set({ feed: { blockedCreatorIds: [sourceOwnerUid] } }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await viewerSettings.set({ feed: { blockedCreatorIds: [] } }, { merge: true });
  });
  await t.test('source blocks viewer', async () => {
    await sourceSettings.set({ messaging: { blockedUserIds: [viewerUid] } }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await sourceSettings.set({ messaging: { blockedUserIds: [] } }, { merge: true });
  });
});

it('denies the derivative when it is not public or the viewer is blocked by its creator', async t => {
  await t.test('non-public derivative', async () => {
    await derivativePost.set({ audience: 'followers' }, { merge: true });
    await assert.rejects(getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId), (error: any) => error.code === 'permission-denied');
    await derivativePost.set({ audience: 'public' }, { merge: true });
  });
  await t.test('derivative creator blocks viewer', async () => {
    await derivativeSettings.set({ messaging: { blockedUserIds: [viewerUid] } }, { merge: true });
    await assert.rejects(getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId), (error: any) => error.code === 'permission-denied');
    await derivativeSettings.set({ messaging: { blockedUserIds: [] } }, { merge: true });
  });
});

it('allows owner-remix attribution only when the source belongs to the derivative creator', async () => {
  await lineageEvent.set({
    parentAssetIds: [selfSourceAssetId],
    parentAttribution: [{ sourceAssetId: selfSourceAssetId, creatorUid: derivativeOwnerUid, permissionSnapshot: 'owner_remix' }],
  }, { merge: true });
  const ownSource = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
  assert.equal(ownSource.hasLineage, true);
  assert.equal(ownSource.sources[0].available, true);
  assert.equal(ownSource.sources[0].username, 'remixer');

  await lineageEvent.set({
    parentAssetIds: [selfSourceAssetId],
    parentAttribution: [{ sourceAssetId: selfSourceAssetId, creatorUid: sourceOwnerUid, permissionSnapshot: 'owner_remix' }],
  }, { merge: true });
  const mismatchedOwner = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
  assert.equal(mismatchedOwner.hasLineage, false);

  await lineageEvent.set({
    parentAssetIds: [sourceAssetId],
    parentAttribution: [{ sourceAssetId, creatorUid: sourceOwnerUid, permissionSnapshot: 'allow_with_attribution' }],
  }, { merge: true });
});

it('rejects mismatched or non-platform lineage event metadata', async t => {
  await t.test('wrong event actor', async () => {
    await lineageEvent.set({ actorUid: 'someone-else' }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.hasLineage, false);
    await lineageEvent.set({ actorUid: derivativeOwnerUid }, { merge: true });
  });
  await t.test('wrong parent binding', async () => {
    await lineageEvent.set({ parentAssetIds: ['different-source'] }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.hasLineage, false);
    await lineageEvent.set({ parentAssetIds: [sourceAssetId] }, { merge: true });
  });
  await t.test('duplicate attribution entries', async () => {
    const entry = { sourceAssetId, creatorUid: sourceOwnerUid, permissionSnapshot: 'allow_with_attribution' };
    await lineageEvent.set({ parentAttribution: [entry, entry] }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.hasLineage, false);
    await lineageEvent.set({ parentAttribution: [entry] }, { merge: true });
  });
  await t.test('non-platform disclosure', async () => {
    await lineageEvent.set({ disclosureSource: 'user_claimed' }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.hasLineage, false);
    await lineageEvent.set({ disclosureSource: 'platform_observed' }, { merge: true });
  });
});

it('does not expose attribution when the original permission snapshot did not allow public credit', async () => {
  await lineageEvent.set({
    parentAttribution: [{ sourceAssetId, creatorUid: sourceOwnerUid, permissionSnapshot: 'allow_without_attribution' }],
  }, { merge: true });
  const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
  assert.equal(result.hasLineage, false);
  assert.equal(result.sources.length, 0);
  await lineageEvent.set({
    parentAttribution: [{ sourceAssetId, creatorUid: sourceOwnerUid, permissionSnapshot: 'allow_with_attribution' }],
  }, { merge: true });
});

it('hides sources whose media asset is missing or not ready', async t => {
  await t.test('missing source media asset', async () => {
    await sourceAsset.delete();
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await sourceAsset.set({ ownerId: sourceOwnerUid, status: 'ready' });
  });
  await t.test('unprocessed source media asset', async () => {
    await sourceAsset.set({ status: 'processing' }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await sourceAsset.set({ status: 'ready' }, { merge: true });
  });
});

it('returns no lineage when the derivative media asset is missing or not ready', async t => {
  await t.test('missing derivative media asset', async () => {
    await derivativeAsset.delete();
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.hasLineage, false);
    await derivativeAsset.set({ ownerId: derivativeOwnerUid, status: 'ready' });
  });
  await t.test('unprocessed derivative media asset', async () => {
    await derivativeAsset.set({ status: 'processing' }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.hasLineage, false);
    await derivativeAsset.set({ status: 'ready' }, { merge: true });
  });
});

it('hides source records for missing or deleted source accounts', async t => {
  await t.test('missing account', async () => {
    await sourceAccount.delete();
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await restoreSourceAccount();
  });
  await t.test('deleted account', async () => {
    await sourceAccount.set({ accountStatus: 'deleted' }, { merge: true });
    const result = await getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId) as any;
    assert.equal(result.sources[0].available, false);
    await restoreSourceAccount();
  });
});

it('denies a derivative whose creator account is missing or deleted', async t => {
  await t.test('missing account', async () => {
    await derivativeAccount.delete();
    await assert.rejects(getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId), (error: any) => error.code === 'permission-denied');
    await restoreDerivativeAccount();
  });
  await t.test('deleted account', async () => {
    await derivativeAccount.set({ accountStatus: 'deleted' }, { merge: true });
    await assert.rejects(getPublicOriginAttributionForViewer(db, viewerUid, derivativePostId), (error: any) => error.code === 'permission-denied');
    await restoreDerivativeAccount();
  });
});

it('denies invalid post identifiers and unauthenticated helper calls', async () => {
  await assert.rejects(getPublicOriginAttributionForViewer(db, '', derivativePostId), (error: any) => error.code === 'unauthenticated');
  await assert.rejects(getPublicOriginAttributionForViewer(db, viewerUid, '../private'), (error: any) => error.code === 'invalid-argument');
});
