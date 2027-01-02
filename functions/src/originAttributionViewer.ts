import { getFirestore, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { onCallWithSession as onCall } from './callableSession.js';
import { getFirebaseAdminApp, resolveFirestoreDatabaseId } from './runtimeConfig.js';
import {
  canExposeOriginSource,
  isOriginAccountActive,
  isOriginAccountBlocked,
  isOriginPublicPost,
  type OriginViewerAccount,
  type OriginViewerAccountSettings,
} from './originViewerPolicy.js';

const db = getFirestore(getFirebaseAdminApp(), resolveFirestoreDatabaseId());
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_PUBLIC_SOURCES = 10;

/** Returns only currently public, viewer-accessible source-post identities for a public derivative. */
export async function getPublicOriginAttributionForViewer(db: Firestore, viewerUid: string, postId: unknown) {
  if (!viewerUid) throw new HttpsError('unauthenticated', 'Sign in to view NEXORA Origin attribution.');
  if (typeof postId !== 'string' || !SAFE_ID.test(postId)) throw new HttpsError('invalid-argument', 'Choose a valid post.');

  try {
    const derivativePostSnap = await db.collection('posts').doc(postId).get();
    if (!derivativePostSnap.exists) throw new HttpsError('not-found', 'This post is no longer available.');

    const derivativePost = derivativePostSnap.data()!;
    const derivativeOwnerUid = String(derivativePost.userId || derivativePost.authorId || '');
    if (!SAFE_ID.test(derivativeOwnerUid) || !isOriginPublicPost(derivativePost, derivativeOwnerUid)) {
      throw new HttpsError('permission-denied', 'Origin details are available only for public posts.');
    }

    const mediaAssetId = derivativePost.mediaAssetId;
    if (typeof mediaAssetId !== 'string' || !SAFE_ID.test(mediaAssetId)) {
      return { hasLineage: false, sources: [] };
    }

    const derivativeAsset = await db.collection('mediaAssets').doc(mediaAssetId).get();
    if (!derivativeAsset.exists
      || derivativeAsset.get('ownerId') !== derivativeOwnerUid
      || !['uploaded', 'ready'].includes(String(derivativeAsset.get('status') || ''))) {
      return { hasLineage: false, sources: [] };
    }

    const settingsCache = new Map<string, Promise<OriginViewerAccountSettings | null>>();
    const accountCache = new Map<string, Promise<OriginViewerAccount | null>>();
    const readSettings = (uid: string): Promise<OriginViewerAccountSettings | null> => {
      if (!settingsCache.has(uid)) {
        settingsCache.set(uid, db.collection('users').doc(uid).collection('settings').doc('preferences').get()
          .then(snapshot => snapshot.exists ? snapshot.data() as OriginViewerAccountSettings : null));
      }
      return settingsCache.get(uid)!;
    };
    const readAccount = (uid: string): Promise<OriginViewerAccount | null> => {
      if (!accountCache.has(uid)) {
        accountCache.set(uid, db.collection('users').doc(uid).get()
          .then(snapshot => snapshot.exists ? snapshot.data() as OriginViewerAccount : null));
      }
      return accountCache.get(uid)!;
    };

    const [viewerSettings, derivativeSettings, derivativeAccount] = await Promise.all([
      readSettings(viewerUid),
      readSettings(derivativeOwnerUid),
      readAccount(derivativeOwnerUid),
    ]);
    if (!isOriginAccountActive(derivativeAccount) || derivativeSettings?.privacy?.isPrivateAccount === true) {
      throw new HttpsError('permission-denied', 'Origin details are not available for this account.');
    }
    if (isOriginAccountBlocked({ viewerUid, creatorUid: derivativeOwnerUid, viewerSettings, creatorSettings: derivativeSettings })) {
      throw new HttpsError('permission-denied', 'This creator is not available to your account.');
    }

    const originRef = db.collection('mediaOrigins').doc(mediaAssetId);
    const originSnap = await originRef.get();
    if (!originSnap.exists || originSnap.get('ownerUid') !== derivativeOwnerUid) {
      return { hasLineage: false, sources: [] };
    }

    const eventSnap = await originRef.collection('events').doc(`derivative_${mediaAssetId}`).get();
    if (!eventSnap.exists
      || eventSnap.get('eventType') !== 'remix_created'
      || eventSnap.get('assetId') !== mediaAssetId
      || eventSnap.get('actorUid') !== derivativeOwnerUid
      || eventSnap.get('disclosureSource') !== 'platform_observed'
      || eventSnap.get('schemaVersion') !== 1) {
      return { hasLineage: false, sources: [] };
    }

    const entries = eventSnap.get('parentAttribution');
    const parentAssetIds = eventSnap.get('parentAssetIds');
    if (!Array.isArray(entries) || !Array.isArray(parentAssetIds)
      || entries.length < 1 || entries.length > 5
      || parentAssetIds.length !== entries.length
      || parentAssetIds.some((id: unknown) => typeof id !== 'string' || !SAFE_ID.test(id))
      || new Set(parentAssetIds).size !== parentAssetIds.length) {
      return { hasLineage: false, sources: [] };
    }
    const entryAssetIds = entries.map((entry: any) => entry?.sourceAssetId);
    if (entryAssetIds.some((id: unknown) => typeof id !== 'string' || !SAFE_ID.test(id))
      || new Set(entryAssetIds).size !== entryAssetIds.length
      || !entryAssetIds.every((id: string) => parentAssetIds.includes(id))) {
      return { hasLineage: false, sources: [] };
    }
    const permittedEntries = entries
      .filter((entry: any) => parentAssetIds.includes(entry?.sourceAssetId)
        && (entry?.permissionSnapshot === 'allow_with_attribution'
          || (entry?.permissionSnapshot === 'owner_remix' && entry?.creatorUid === derivativeOwnerUid)))
      .slice(0, MAX_PUBLIC_SOURCES);
    if (permittedEntries.length === 0) return { hasLineage: false, sources: [] };

    const sources = await Promise.all(permittedEntries.map(async (entry: any, index: number) => {
      const sourceAssetId = typeof entry?.sourceAssetId === 'string' ? entry.sourceAssetId : '';
      const sourceOwnerUid = typeof entry?.creatorUid === 'string' ? entry.creatorUid : '';
      if (!SAFE_ID.test(sourceAssetId) || !SAFE_ID.test(sourceOwnerUid)) return { index, available: false };

      const [sourceOrigin, sourceAsset, primaryPosts, arrayPosts, sourceSettings, sourceAccount] = await Promise.all([
        db.collection('mediaOrigins').doc(sourceAssetId).get(),
        db.collection('mediaAssets').doc(sourceAssetId).get(),
        db.collection('posts').where('mediaAssetId', '==', sourceAssetId).limit(2).get(),
        db.collection('posts').where('mediaAssetIds', 'array-contains', sourceAssetId).limit(2).get(),
        readSettings(sourceOwnerUid),
        readAccount(sourceOwnerUid),
      ]);

      const sourcePostMap = new Map<string, QueryDocumentSnapshot>();
      for (const doc of [...primaryPosts.docs, ...arrayPosts.docs]) sourcePostMap.set(doc.id, doc);
      if (!isOriginAccountActive(sourceAccount)
        || !sourceOrigin.exists
        || !sourceAsset.exists
        || sourceAsset.get('ownerId') !== sourceOwnerUid
        || !['uploaded', 'ready'].includes(String(sourceAsset.get('status') || ''))
        || sourceOrigin.get('ownerUid') !== sourceOwnerUid
        || sourcePostMap.size !== 1) {
        return { index, available: false };
      }

      const sourcePostDoc = [...sourcePostMap.values()][0];
      const sourcePost = sourcePostDoc.data();
      if (!canExposeOriginSource({
        viewerUid,
        derivativeOwnerUid,
        sourceOwnerUid,
        viewerSettings,
        derivativeSettings,
        sourceSettings,
        sourcePost,
      })) {
        return { index, available: false };
      }

      return {
        index,
        available: true,
        creatorProfileId: sourceOwnerUid,
        username: typeof sourcePost.username === 'string' ? sourcePost.username.slice(0, 64) : 'creator',
        displayName: typeof sourcePost.name === 'string' ? sourcePost.name.slice(0, 80) : 'NEXORA creator',
        avatar: typeof sourcePost.avatar === 'string' ? sourcePost.avatar.slice(0, 2048) : '',
      };
    }));

    return { hasLineage: true, sources };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error('[NEXORA Origin] Public attribution projection failed.', error);
    throw new HttpsError('unavailable', 'Origin attribution is temporarily unavailable.');
  }
}

export const getPublicOriginAttribution = onCall({ maxInstances: 10 }, async request => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to view NEXORA Origin attribution.');
  return getPublicOriginAttributionForViewer(db, request.auth.uid, request.data?.postId);
});
