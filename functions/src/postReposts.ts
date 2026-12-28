import { createHash, randomUUID } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';

export interface PostRepostResult {
  reposted: boolean;
  repostPostId: string;
  shares: number;
  quoteCount: number;
  post: Record<string, unknown>;
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 150 && !value.includes('/');
}

/** Convert legacy/rich-text post bodies into safe plain text without leaking object placeholders. */
function extractPostText(value: unknown, depth = 0): string {
  if (depth > 8 || value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(item => extractPostText(item, depth + 1)).filter(Boolean).join('\n');
  if (typeof value !== 'object') return '';
  const record = value as Record<string, unknown>;
  for (const key of ['text', 'plainText', 'content', 'children', 'blocks', 'value']) {
    if (record[key] !== undefined) {
      const text = extractPostText(record[key], depth + 1);
      if (text) return text;
    }
  }
  return '';
}

/** Create a durable, attributed repost and its private idempotency marker atomically. */
export async function createPublicPostRepost(
  db: Firestore,
  uid: string,
  postId: string,
  rawQuoteText?: string,
): Promise<PostRepostResult> {
  if (!uid || typeof uid !== 'string') throw new Error('Authentication is required.');
  if (!validId(postId)) throw new Error('Invalid post ID.');
  const quoteText = typeof rawQuoteText === 'string' ? rawQuoteText.trim() : '';
  if (quoteText.length > 500) throw new Error('Quote text cannot exceed 500 characters.');

  const sourceRef = db.collection('posts').doc(postId);
  const actionKey = quoteText ? 'quote' : 'repost';
  const markerCollection = quoteText ? 'postQuotes' : 'postReposts';
  const markerRef = db.collection('users').doc(uid).collection(markerCollection).doc(postId);
  const actorRef = db.collection('publicProfiles').doc(uid);
  const repostId = quoteText
    ? `quote_${createHash('sha256').update(uid + ':' + postId + ':quote').digest('hex').slice(0, 48)}`
    : `repost_${createHash('sha256').update(uid + ':' + postId).digest('hex').slice(0, 48)}`;
  const repostRef = db.collection('posts').doc(repostId);

  return db.runTransaction(async transaction => {
    const legacyQuoteMarkerRef = quoteText ? db.collection('users').doc(uid).collection('postReposts').doc(postId) : null;
    const [source, marker, actor, existingRepost, legacyQuoteMarker] = await Promise.all([
      transaction.get(sourceRef),
      transaction.get(markerRef),
      transaction.get(actorRef),
      transaction.get(repostRef),
      legacyQuoteMarkerRef ? transaction.get(legacyQuoteMarkerRef) : Promise.resolve(null),
    ]);
    if (!source.exists || source.get('audience') !== 'public') {
      throw new Error('This public post is unavailable.');
    }
    const sourceData = source.data() || {};
    const currentShares = Number.isSafeInteger(sourceData.shares) && sourceData.shares >= 0 ? sourceData.shares : 0;
    const currentQuoteCount = Number.isSafeInteger(sourceData.quoteCount) && sourceData.quoteCount >= 0 ? sourceData.quoteCount : 0;
    const legacyQuoteId = quoteText && legacyQuoteMarker?.exists ? String(legacyQuoteMarker.get('repostPostId') || '') : '';
    const legacyQuotePost = legacyQuoteId ? await transaction.get(db.collection('posts').doc(legacyQuoteId)) : null;
    if (legacyQuotePost?.exists && legacyQuotePost.get('isQuoteRepost') === true) {
      return {
        reposted: true,
        repostPostId: legacyQuotePost.id,
        shares: currentShares,
        quoteCount: currentQuoteCount,
        post: { id: legacyQuotePost.id, ...legacyQuotePost.data() },
      };
    }
    if (marker.exists) {
      if (!existingRepost.exists) throw new Error('The saved quote could not be loaded. Please refresh and try again.');
      return {
        reposted: true,
        repostPostId: String(marker.get('repostPostId') || repostId),
        shares: currentShares,
        quoteCount: currentQuoteCount,
        post: { id: existingRepost.id, ...existingRepost.data() },
      };
    }
    if (!actor.exists) throw new Error('Complete your public profile before reposting.');

    const profile = actor.data() || {};
    const originalPostId = validId(sourceData.sourcePostId) ? sourceData.sourcePostId : postId;
    const sourcePostText = extractPostText(sourceData.sourcePostContent) || extractPostText(sourceData.content);
    const repost = {
      id: repostId,
      userId: uid,
      authorId: uid,
      username: String(profile.username || 'member').slice(0, 80),
      name: String(profile.name || profile.username || 'NEXORA member').slice(0, 100),
      avatar: typeof profile.avatar === 'string' ? profile.avatar.slice(0, 1000) : '',
      isVerified: profile.isVerified === true,
      content: quoteText || sourcePostText.slice(0, 5000),
      sourcePostContent: sourcePostText.slice(0, 5000),
      sourceAuthorId: String(sourceData.sourceAuthorId || sourceData.userId || sourceData.authorId || ''),
      sourceAuthorUsername: String(sourceData.sourceAuthorUsername || sourceData.username || 'member').slice(0, 80),
      sourceAuthorName: String(sourceData.sourceAuthorName || sourceData.name || 'NEXORA member').slice(0, 100),
      sourceAuthorAvatar: String(sourceData.sourceAuthorAvatar || sourceData.avatar || '').slice(0, 1000),
      audience: 'public',
      tags: Array.isArray(sourceData.tags) ? sourceData.tags.filter((tag: unknown) => typeof tag === 'string').slice(0, 20) : [],
      // A repost is a reference to the original publication. Start with its live engagement
      // totals instead of presenting a fresh zero-count copy.
      likes: Number.isSafeInteger(sourceData.likes) && Number(sourceData.likes) >= 0 ? Number(sourceData.likes) : 0,
      commentsCount: Number.isSafeInteger(sourceData.commentsCount) && Number(sourceData.commentsCount) >= 0 ? Number(sourceData.commentsCount) : 0,
      shares: currentShares,
      views: Number.isSafeInteger(sourceData.views) && Number(sourceData.views) >= 0 ? Number(sourceData.views) : 0,
      saves: Number.isSafeInteger(sourceData.saves) && Number(sourceData.saves) >= 0 ? Number(sourceData.saves) : 0,
      comments: [],
      timestamp: new Date().toISOString(),
      isRepost: !quoteText,
      isQuoteRepost: Boolean(quoteText),
      quoteCount: 0,
      sourcePostId: originalPostId,
      repostedBy: uid,
      repostedAt: FieldValue.serverTimestamp(),
    } as Record<string, unknown>;

    if (quoteText) {
      repost.quoteText = quoteText;
    }

    for (const key of ['image', 'images', 'videoUrl', 'voiceAudioUrl', 'voiceTranscript', 'isVoice', 'voiceDuration', 'videoDuration', 'media', 'location']) {
      if (sourceData[key] !== undefined) repost[key] = sourceData[key];
    }
    transaction.create(repostRef, repost);
    transaction.create(markerRef, {
      postId,
      repostPostId: repostId,
      createdAt: FieldValue.serverTimestamp(),
    });
    if (quoteText) transaction.update(sourceRef, { quoteCount: currentQuoteCount + 1 });
    else transaction.update(sourceRef, { shares: currentShares + 1 });

    const authorId = String(sourceData.userId || sourceData.authorId || '');
    if (authorId && authorId !== uid) {
      const notificationRef = db.collection('users').doc(authorId).collection('notifications').doc(`${actionKey}_${randomUUID()}`);
      transaction.create(notificationRef, {
        id: notificationRef.id,
        type: quoteText ? 'quote' : 'repost',
        userId: uid,
        username: String(profile.username || 'A Nexora member').slice(0, 80),
        actorName: String(profile.name || profile.username || 'NEXORA member').slice(0, 100),
        avatar: typeof profile.avatar === 'string' ? profile.avatar.slice(0, 1000) : '',
        targetId: postId,
        content: quoteText ? 'quoted your public post' : 'reposted your public post',
        timestamp: new Date().toISOString(),
        isRead: false,
      });
    }
    return {
      reposted: true,
      repostPostId: repostId,
      shares: quoteText ? currentShares : currentShares + 1,
      quoteCount: quoteText ? currentQuoteCount + 1 : currentQuoteCount,
      post: { ...repost, repostedAt: new Date().toISOString() },
    };
  });
}
