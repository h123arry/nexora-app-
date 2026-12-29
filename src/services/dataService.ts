import { db, auth } from './firebase/config';
import { handleFirestoreError, OperationType } from './firebase/errors';
import { 
  doc, 
  addDoc, 
  setDoc,
  updateDoc,
  runTransaction,
  FieldPath,
  deleteDoc,
  collection, orderBy, limit, 
  getDocs, 
  getDoc,
  query, 
  where, 
  serverTimestamp,
  FirestoreError,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import { PrivacySettings, User, Post, Comment, Circle as Community, Page, Notification, Message, Chat } from '../types';
import { functions } from '../lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { apiRequestUrl } from '../lib/apiBaseUrl';
import { cacheManager } from './cache/cacheService';
import { shouldAdvanceMessageReceipt } from '../utils/messageReceipts';
import { mergePendingActions, PendingAction, retainFailedAction } from './syncQueue';

// ... (rest of the file content)

// ==========================================
// 3. OFFLINE QUEUE & SYNC ENGINE
// ==========================================
class BackgroundSyncEngine {
  private readonly queueKeyPrefix = 'nexora_offline_sync_queue';
  private processing = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  private queueKeyFor(uid: string): string {
    return `${this.queueKeyPrefix}_${uid}`;
  }

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        console.log('[Sync Engine] Client back online, flushing queue...');
        this.processQueue();
      });
    }
  }

  public getQueue(uid = auth.currentUser?.uid): PendingAction[] {
    if (!uid) return [];
    try {
      const saved = localStorage.getItem(this.queueKeyFor(uid));
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  }

  private saveQueue(queue: PendingAction[], uid = auth.currentUser?.uid) {
    if (!uid) return;
    try {
      localStorage.setItem(this.queueKeyFor(uid), JSON.stringify(queue));
    } catch (e) {
      console.error('[Sync Engine] Failed to persist sync queue:', e);
    }
  }

  public async enqueue(action: PendingAction['action'], payload: any) {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Sign in before queueing an account action.');
    const newAction: PendingAction = {
      id: `act-${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
      action,
      payload,
      timestamp: Date.now(),
      retryCount: 0
    };

    const currentQueue = this.getQueue(uid);
    
    // De-duplicate: If exactly same user/post write is pending, merge or overwrite with latest payload
    const isDuplicate = currentQueue.findIndex(item => 
      item.action === action && 
      ((payload.id && item.payload.id === payload.id) || 
       (payload.userId && item.payload.userId === payload.userId && payload.chatId === item.payload.chatId))
    );

    if (isDuplicate > -1) {
      currentQueue[isDuplicate].payload = { ...currentQueue[isDuplicate].payload, ...payload };
      currentQueue[isDuplicate].timestamp = Date.now();
    } else {
      currentQueue.push(newAction);
    }

    this.saveQueue(currentQueue, uid);
    console.log(`[Sync Engine] Enqueued background event: ${action}`);

    if (navigator.onLine) {
      this.processQueue();
    }
  }

  public async processQueue() {
    if (this.processing) return;
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const queue = this.getQueue(uid);
    if (queue.length === 0) return;

    this.processing = true;
    const initialCount = queue.length;
    console.log(`[Sync Engine] Processing ${initialCount} background operations...`);

    const failedActions: PendingAction[] = [];

    for (const item of queue) {
      if (auth.currentUser?.uid !== uid) {
        this.processing = false;
        return;
      }
      try {
        await this.executeAction(item);
        console.log(`[Sync Engine] Successfully executed pending action: ${item.action}`);
      } catch {
        console.error(`[Sync Engine] Error executing pending action: ${item.action}; details redacted.`);
        // Keep failed work until Firestore confirms it. A temporary outage or
        // expired session must never silently erase a user's pending action.
        failedActions.push(retainFailedAction(item));
      }
    }

    // An action may be enqueued while the snapshot above is being flushed.
    // Never replace those newer entries with the failed-action list.
    if (auth.currentUser?.uid !== uid) {
      this.processing = false;
      return;
    }
    const latestQueue = this.getQueue(uid);
    this.saveQueue(mergePendingActions(queue, failedActions, latestQueue), uid);
    this.processing = false;

    if (failedActions.length > 0 && typeof navigator !== 'undefined' && navigator.onLine && !this.retryTimer) {
      const maxRetryCount = Math.max(...failedActions.map(item => item.retryCount));
      const retryDelay = Math.min(300_000, 2 ** Math.min(8, Math.max(0, maxRetryCount - 1)) * 1_000);
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        void this.processQueue();
      }, retryDelay);
    }

    // Dispatch dedicated sync complete event for the UI and toast notifications
    const syncedCount = initialCount - failedActions.length;
    if (typeof window !== 'undefined' && syncedCount > 0) {
      window.dispatchEvent(new CustomEvent('nexora-sync-complete', {
        detail: {
          syncedCount,
          failedCount: failedActions.length,
          message: `${syncedCount} saved item${syncedCount === 1 ? '' : 's'} synced.`
        }
      }));
    }
  }

  private async executeAction(item: PendingAction) {
    const { action, payload } = item;

    switch (action) {
      case 'saveUser':
        await saveUserToDbDirect(payload);
        break;
      case 'savePost':
        await savePostToDbDirect(payload);
        break;
      case 'addFollow':
        await addFollowDirect(payload.followerId, payload.followingId);
        break;
      case 'removeFollow':
        await removeFollowDirect(payload.followerId, payload.followingId);
        break;
      case 'addNotification':
        await addNotificationDirect(payload.userId, payload.type, payload.content);
        break;
      case 'createPage':
        await createPageDirect(payload as Page);
        break;
      case 'createCommunity':
        await createCommunityDirect(payload as Community);
        break;
      case 'report':
        await reportContentDirect(payload.reporterId, payload.targetType, payload.targetId, payload.reason);
        break;
      case 'saveDraft':
        await saveDraftDirect(payload.userId, payload.caption, payload.videoUrl, payload.type, payload.tags);
        break;
      case 'logActivity':
        await logActivityDirect(payload.userId, payload.type, payload.targetId);
        break;
      case 'updatePrivacy':
        await updatePrivacySettingsDirect(payload.userId, payload.settings);
        break;
      case 'sendMessage':
        const { setDoc } = await import('firebase/firestore');
        const path = `chats/${payload.chatId}/messages`;
        await setDoc(doc(db, path, payload.id), payload);
        break;
      default:
        console.warn(`[Sync Engine] Unknown background sync action: ${action}`);
    }
  }
}

export const syncEngine = new BackgroundSyncEngine();

// ==========================================
// 4. DIRECT FIRESTORE CRUD WRAPPERS
// ==========================================

async function saveUserToDbDirect(user: any) {
  const path = 'users';
  const cleanUser = JSON.parse(JSON.stringify(user));
  cacheManager.setUser(user.id, cleanUser);
  try {
    return await updateDoc(doc(db, path, user.id), cleanUser).catch(async () => {
       const { setDoc } = await import('firebase/firestore');
       return await setDoc(doc(db, path, user.id), cleanUser);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, auth);
  }
}

async function savePostToDbDirect(post: any) {
  const path = 'posts';
  const sanitizedPost = JSON.parse(JSON.stringify(post));
  delete sanitizedPost.isVerified;
  if (sanitizedPost.audience && sanitizedPost.audience !== 'public') {
    throw new Error('Only public posts can be published until secure private-audience access is implemented.');
  }
  sanitizedPost.audience = 'public';
  cacheManager.setPost(post.id, sanitizedPost);
  try {
    const { setDoc } = await import('firebase/firestore');
    return await setDoc(doc(db, path, post.id), sanitizedPost);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, auth);
  }
}

async function setFollowStateDirect(followerId: string, followingId: string, following: boolean) {
  const user = auth.currentUser;
  if (!user || user.uid !== followerId) {
    throw new Error('Only the signed-in account can change its follow relationships.');
  }
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('/api/social/follow-state'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ creatorId: followingId, following }),
  });
  const payload = await response.json().catch(() => ({})) as {
    following?: boolean;
    changed?: boolean;
    followerCount?: number | null;
    error?: string;
  };
  if (!response.ok) throw new Error(payload.error || 'NEXORA could not save this follow change. Please retry.');
  if (payload.following !== following || typeof payload.changed !== 'boolean') {
    throw new Error('The follow service returned an invalid confirmation.');
  }
  return { data: payload };
}

async function addFollowDirect(followerId: string, followingId: string) {
  return setFollowStateDirect(followerId, followingId, true);
}

async function removeFollowDirect(followerId: string, followingId: string) {
  return setFollowStateDirect(followerId, followingId, false);
}

async function addNotificationDirect(userId: string, type: string, content: string) {
  const path = 'notifications';
  try {
    return await addDoc(collection(db, path), {
      userId,
      type,
      content,
      read: false,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

async function createPageDirect(page: Page) {
  const path = 'pages';
  try {
    return await setDoc(doc(db, path, page.id), {
      ...page,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

async function createCommunityDirect(community: Community) {
  const path = 'communities';
  try {
    const storedCommunity: Record<string, unknown> = { ...community };
    delete storedCommunity.isJoinedByMe;
    delete storedCommunity.membersCount;
    delete storedCommunity.onlineCount;
    if (community.type === 'public') {
      delete storedCommunity.bannedUsers;
      delete storedCommunity.mutedUsers;
      delete storedCommunity.pendingMembers;
      delete storedCommunity.reports;
      delete storedCommunity.activityLog;
    }
    if (!auth.currentUser || auth.currentUser.uid !== community.ownerId) {
      throw new Error('Only the signed-in Circle owner can create this community.');
    }
    const communityRef = doc(db, path, community.id);
    const ownerMembershipRef = doc(db, path, community.id, 'members', auth.currentUser.uid);
    const batch = writeBatch(db);
    batch.set(communityRef, {
      ...storedCommunity,
      createdAt: serverTimestamp()
    });
    batch.set(ownerMembershipRef, {
      userId: auth.currentUser.uid,
      role: 'owner',
      status: 'active',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

async function reportContentDirect(reporterId: string, targetType: string, targetId: string, reason: string) {
  const path = 'moderationReports';
  try {
    return await addDoc(collection(db, path), {
      reporterId,
      targetType,
      targetId,
      reason: reason.slice(0, 80),
      status: 'pending',
      policyVersion: '2026-10',
      source: 'client-report',
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

async function saveDraftDirect(userId: string, caption: string, videoUrl: string, type = 'text', tags: string[] = []) {
  const path = 'drafts';
  try {
    return await addDoc(collection(db, path), {
      userId,
      caption: caption.slice(0, 10000),
      videoUrl: videoUrl.slice(0, 1000),
      type: ['video', 'image', 'text'].includes(type) ? type : 'text',
      tags: tags.slice(0, 30).map(tag => String(tag).replace(/^#/, '').slice(0, 40)),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

async function logActivityDirect(userId: string, type: string, targetId: string) {
  const path = 'activities';
  try {
    return await addDoc(collection(db, path), {
      userId,
      type,
      targetId,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

async function updatePrivacySettingsDirect(userId: string, settings: Partial<PrivacySettings>) {
  const path = 'privacySettings';
  try {
    const docRef = doc(db, path, userId);
    return await updateDoc(docRef, { ...settings });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path, auth);
  }
}

// ==========================================
// 5. PUBLIC API MAPPED TO BACKGROUND ENGINE
// ==========================================

export async function saveUserToDb(user: any) {
  // Save in memory cache immediately for zero latency
  cacheManager.setUser(user.id, user);
  await syncEngine.enqueue('saveUser', user);
}

export async function savePostToDb(post: any) {
  // Save in memory cache immediately for zero latency
  cacheManager.setPost(post.id, post);
  await syncEngine.enqueue('savePost', post);
}

/**
 * Publish a post synchronously from the user's point of view.
 * Unlike the background sync queue, this resolves only after Firestore confirms
 * the write, so the composer never reports success for a merely queued post.
 */
export async function publishPostNow(post: any, signal?: AbortSignal): Promise<void> {
  const signedInUser = auth.currentUser;
  if (!signedInUser || signedInUser.uid !== post?.userId) {
    throw new Error('Your account session changed. Sign in again before sharing.');
  }
  if (!post?.id || typeof post.id !== 'string') {
    throw new Error('This post is missing its ID. Please try again.');
  }
  const sanitizedPost = JSON.parse(JSON.stringify(post));
  delete sanitizedPost.isVerified; // Verification is sourced from the trusted public profile, never from a post.
  if (sanitizedPost.audience && sanitizedPost.audience !== 'public') {
    throw new Error('Only public posts can be shared right now.');
  }
  sanitizedPost.audience = 'public';
  const { setDoc } = await import('firebase/firestore');
  if (signal?.aborted) throw new Error('The post save was stopped before confirmation. Try sharing again.');
  const write = setDoc(doc(db, 'posts', sanitizedPost.id), sanitizedPost);
  if (signal) {
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => reject(new Error('NEXORA could not confirm the save in time. Retry safely; your post will not be duplicated.'));
      signal.addEventListener('abort', onAbort, { once: true });
      write.then(
        () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
        error => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        },
      );
    });
  } else {
    await write;
  }
  cacheManager.setPost(sanitizedPost.id, sanitizedPost);
}

export async function setPostSparkState(uid: string, postId: string, liked: boolean): Promise<{ liked: boolean; likes: number; changed?: boolean; postId?: string }> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error('Sign in to this account before sending a Spark.');
  if (typeof postId !== 'string' || !postId.trim() || postId.length > 150 || typeof liked !== 'boolean') {
    throw new Error('This Spark request is invalid.');
  }
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('/api/social/post-spark-state'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ postId, liked }),
  });
  const payload = await response.json().catch(() => ({})) as { liked?: boolean; likes?: number; changed?: boolean; postId?: string; error?: string };
  if (!response.ok) throw new Error(payload.error || 'NEXORA could not save this Spark right now. Please try again.');
  if (payload.liked !== liked || !Number.isSafeInteger(payload.likes) || (payload.likes as number) < 0) {
    throw new Error('The Spark service returned an invalid confirmation.');
  }
  return { liked: payload.liked, likes: payload.likes as number, changed: payload.changed, postId: payload.postId };
}

export async function addFollow(followerId: string, followingId: string) {
  await addFollowDirect(followerId, followingId);
}

export async function removeFollow(followerId: string, followingId: string) {
  await removeFollowDirect(followerId, followingId);
}

export async function addPublicPostCommentDb(
  uid: string,
  postId: string,
  content: string,
  commentId: string,
): Promise<{ comment: Comment; created: boolean; commentsCount: number }> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Only the signed-in account can comment.');
  }
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(apiRequestUrl('api/social/post-comment'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ postId, commentId, content }),
  });
  const result = await response.json().catch(() => ({})) as {
    comment?: Comment; created?: boolean; commentsCount?: number; error?: string;
  };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not save your comment. Please retry.');
  if (!result.comment || !Number.isSafeInteger(result.commentsCount)) {
    throw new Error('NEXORA returned an incomplete comment confirmation. Please retry.');
  }
  return {
    comment: result.comment,
    created: result.created === true,
    commentsCount: result.commentsCount as number,
  };
}

export async function addNotification(userId: string, type: string, content: string) {
  await syncEngine.enqueue('addNotification', { userId, type, content });
}

export async function createPage(page: Page) {
  await syncEngine.enqueue('createPage', page);
}

export async function createCommunity(community: Community) {
  await syncEngine.enqueue('createCommunity', community);
}

export async function reportContent(reporterId: string, targetType: string, targetId: string, reason: string) {
  if (!auth.currentUser || auth.currentUser.uid !== reporterId) {
    throw new Error('Sign in to submit a report.');
  }
  const [category, ...explanationParts] = reason.split(':');
  const submitReport = httpsCallable(functions, 'submitModerationReport');
  await submitReport({
    targetType,
    targetId,
    category: category.trim().toLowerCase().replaceAll(' ', '_'),
    explanation: explanationParts.join(':').trim(),
  });
}

export async function submitModerationAppeal(userId: string, targetType: 'post' | 'account' | 'comment', targetId: string, reason: string) {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('Sign in to submit a moderation appeal.');
  }
  const submitAppeal = httpsCallable(functions, 'submitModerationAppeal');
  await submitAppeal({
    targetType,
    targetId: targetId.slice(0, 200),
    reason: reason.trim().slice(0, 1000),
  });
}

export async function reviewModerationReport(reportId: string, action: 'dismiss' | 'warn' | 'restrict_posting' | 'restrict_messaging' | 'suspend' | 'ban', decisionNote = '') {
  const reviewReport = httpsCallable(functions, 'reviewModerationReport');
  await reviewReport({ reportId, action, decisionNote: decisionNote.trim().slice(0, 1000) });
}

export async function saveDraft(userId: string, caption: string, videoUrl: string, type = 'text', tags: string[] = []) {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('Only the signed-in account owner can save this draft.');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    return await saveDraftDirect(userId, caption, videoUrl, type, tags);
  }
  await syncEngine.enqueue('saveDraft', { userId, caption, videoUrl, type, tags });
  return null;
}

export async function deleteDraft(draftId: string, userId: string) {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('Only the signed-in account owner can delete this draft.');
  }
  const reference = doc(db, 'drafts', draftId);
  const snapshot = await getDoc(reference);
  if (!snapshot.exists()) return;
  if (snapshot.data().userId !== userId) throw new Error('This draft belongs to another account.');
  await deleteDoc(reference);
}

export async function logActivity(userId: string, type: string, targetId: string) {
  await syncEngine.enqueue('logActivity', { userId, type, targetId });
}

export async function updatePrivacySettings(userId: string, settings: Partial<PrivacySettings>) {
  await syncEngine.enqueue('updatePrivacy', { userId, settings });
}

export async function updateContent(contentId: string, updates: Partial<any>) {
  const path = 'content';
  try {
    return await updateDoc(doc(db, path, contentId), {
      ...updates,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path, auth);
  }
}

export async function logAutomationTask(taskName: string, status: string) {
  const path = 'automationLogs';
  try {
    return await addDoc(collection(db, path), {
      taskName,
      status,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path, auth);
  }
}

// ==========================================
// 6. READS & FETCHERS (WITH MEMORY CACHING)
// ==========================================

const DEFAULT_READ_LIMIT = 100;
const MAX_READ_LIMIT = 500;
const safeReadLimit = (requested = DEFAULT_READ_LIMIT) => Math.min(
  MAX_READ_LIMIT,
  Math.max(1, Math.floor(requested)),
);

export async function getFollowers(userId: string, limitCount = DEFAULT_READ_LIMIT) {
  const path = 'follows';
  try {
    const q = query(collection(db, path), where('followingId', '==', userId), limit(safeReadLimit(limitCount)));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function getFollowing(userId: string, limitCount = DEFAULT_READ_LIMIT) {
  const path = 'follows';
  try {
    const q = query(collection(db, path), where('followerId', '==', userId), limit(safeReadLimit(limitCount)));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function getActivities(userId: string, limitCount = DEFAULT_READ_LIMIT) {
  const path = 'activities';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(safeReadLimit(limitCount)));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function getDrafts(userId: string, limitCount = DEFAULT_READ_LIMIT) {
  const path = 'drafts';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(safeReadLimit(limitCount)));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function getCreatorAnalyticsDetailed(userId: string, limitCount = DEFAULT_READ_LIMIT) {
  const path = 'creatorAnalytics';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(safeReadLimit(limitCount)));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function getUserContent(userId: string, limitCount = DEFAULT_READ_LIMIT) {
  const path = 'content';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(safeReadLimit(limitCount)));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

/** Delete one notification from the signed-in owner's inbox. */
export async function deleteOwnNotification(userId: string, notificationId: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('You can only delete your own notifications.');
  }
  if (!notificationId || notificationId.length > 150) {
    throw new Error('Invalid notification identifier.');
  }
  await deleteDoc(doc(db, 'users', userId, 'notifications', notificationId));
}

/** Persist one notification's read state in the signed-in owner's notification record. */
export async function setNotificationReadState(userId: string, notificationId: string, isRead: boolean): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('You can only update your own notifications.');
  }
  if (!notificationId || notificationId.length > 150) {
    throw new Error('Invalid notification identifier.');
  }
  await updateDoc(doc(db, 'users', userId, 'notifications', notificationId), { isRead });
}

const MAX_NOTIFICATION_BATCH_SIZE = 100;

function validateNotificationBatch(userId: string, notificationIds: string[]): string[] {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('You can only manage your own notifications.');
  }
  const ids = [...new Set(notificationIds)];
  if (ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 150)) {
    throw new Error('One or more notification identifiers are invalid.');
  }
  if (ids.length > MAX_NOTIFICATION_BATCH_SIZE) {
    throw new Error(`A notification action can include at most ${MAX_NOTIFICATION_BATCH_SIZE} items.`);
  }
  return ids;
}

/** Atomically update a bounded set of notifications so bulk actions cannot partially succeed. */
export async function setNotificationsReadState(userId: string, notificationIds: string[], isRead: boolean): Promise<void> {
  if (typeof isRead !== 'boolean') throw new Error('Notification read state must be boolean.');
  const ids = validateNotificationBatch(userId, notificationIds);
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  ids.forEach(id => batch.update(doc(db, 'users', userId, 'notifications', id), { isRead }));
  await batch.commit();
}

/** Atomically delete a bounded set of notifications owned by the signed-in account. */
export async function deleteOwnNotifications(userId: string, notificationIds: string[]): Promise<void> {
  const ids = validateNotificationBatch(userId, notificationIds);
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  ids.forEach(id => batch.delete(doc(db, 'users', userId, 'notifications', id)));
  await batch.commit();
}

export async function getNotifications(userId: string, limitCount = DEFAULT_READ_LIMIT) {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('You can only read your own notifications.');
  }
  const path = `users/${userId}/notifications`;
  try {
    const q = query(collection(db, 'users', userId, 'notifications'), orderBy('timestamp', 'desc'), limit(safeReadLimit(limitCount)));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(snapshotDoc => ({ id: snapshotDoc.id, ...snapshotDoc.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

export async function getPages() {
  const path = 'pages';
  try {
    const q = query(collection(db, path), orderBy('timestamp', 'desc'), limit(150));
    const snapshot = await getDocs(q);
    const pages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Page[];
    pages.forEach(p => cacheManager.setPage(p.id, p));
    return pages;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  }
}

// ==========================================
// 7. REAL-TIME SUBSCRIPTION ENGINE (GLOBAL SYNC)
// ==========================================

import { getGlobalPostsPage } from './posts/postService';
import type { FeedPage } from './posts/postService';

export { getGlobalPostsPage };
export type { FeedPage };

/**
 * Public feed bootstrap is intentionally a one-shot bounded read. A global
 * realtime listener makes every anonymous browser pay for repeated full-page
 * reads whenever a visitor reconnects or posts change. Feed pagination remains
 * available through getGlobalPostsPage; active account-specific features keep
 * their own scoped listeners.
 */
let publicFeedBootstrapPromise: Promise<FeedPage> | null = null;

export function subscribeToPosts(callback: (posts: Post[], page?: FeedPage) => void) {
  let active = true;
  // React StrictMode mounts effects twice in development; share the same read.
  publicFeedBootstrapPromise ??= getGlobalPostsPage(null, 30);
  void publicFeedBootstrapPromise.then((page) => {
    if (active) callback(page.posts, page);
  }).catch((error) => {
    console.warn('[NEXORA] Public feed bootstrap unavailable; retaining locally cached feed.', {
      code: (error as { code?: string } | null)?.code || 'unknown',
    });
    if (active) callback([], undefined);
  });
  return () => { active = false; };
}

export function subscribeToNotifications(userId: string, callback: (notifications: Notification[]) => void) {
  if (!auth.currentUser || auth.currentUser.uid !== userId) {
    callback([]);
    return () => undefined;
  }
  const path = `users/${userId}/notifications`;
  const q = query(collection(db, 'users', userId, 'notifications'), orderBy('timestamp', 'desc'), limit(100));
  return onSnapshot(q, (snapshot) => {
    const notifications = snapshot.docs.map(snapshotDoc => ({ id: snapshotDoc.id, ...snapshotDoc.data() })) as Notification[];
    callback(notifications);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, path, auth);
  });
}

export function subscribeToUsers(callback: (users: User[]) => void) {
  // The shell needs a bounded directory window; profile lookup remains
  // on-demand, so a realtime listener never becomes a full user export.
  const q = query(collection(db, 'publicProfiles'), limit(250));
  return onSnapshot(q, (snapshot) => {
    const users = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as User[];
    users.forEach(u => cacheManager.setUser(u.id, u));
    callback(users);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'publicProfiles', auth);
  });
}

export function subscribeToCommunities(userId: string, callback: (communities: Community[]) => void) {
  let publicDocs: any[] | null = null;
  let ownedDocs: any[] = [];
  const emit = () => {
    if (!publicDocs) return;
    const docs = new Map<string, any>();
    [...publicDocs, ...ownedDocs].forEach((snapshotDoc) => docs.set(snapshotDoc.id, snapshotDoc));
    const communities = [...docs.values()].map((snapshotDoc) => {
      const data = snapshotDoc.data();
      const validTypes = ['public', 'private', 'invite-only'];
      const normalized: Record<string, any> = { ...data, id: snapshotDoc.id };
      // Membership belongs to an individual user; this app has no live presence/count service.
      delete normalized.isJoinedByMe;
      delete normalized.membersCount;
      delete normalized.onlineCount;
      normalized.name = typeof data.name === 'string' ? data.name : '';
      normalized.description = typeof data.description === 'string' ? data.description : '';
      normalized.bannerImage = typeof data.bannerImage === 'string' ? data.bannerImage : '';
      normalized.avatarImage = typeof data.avatarImage === 'string' ? data.avatarImage : '';
      normalized.creatorId = typeof data.creatorId === 'string' ? data.creatorId : (typeof data.ownerId === 'string' ? data.ownerId : '');
      normalized.rules = Array.isArray(data.rules) ? data.rules : [];
      normalized.tags = Array.isArray(data.tags) ? data.tags : [];
      normalized.type = validTypes.includes(data.type) ? data.type : 'unknown';
      normalized.moderators = Array.isArray(data.moderators) ? data.moderators : [];
      normalized.admins = Array.isArray(data.admins) ? data.admins : [];
      normalized.bannedUsers = Array.isArray(data.bannedUsers) ? data.bannedUsers : [];
      normalized.mutedUsers = Array.isArray(data.mutedUsers) ? data.mutedUsers : [];
      normalized.pendingMembers = Array.isArray(data.pendingMembers) ? data.pendingMembers : [];
      normalized.pinnedPosts = Array.isArray(data.pinnedPosts) ? data.pinnedPosts : [];
      normalized.reports = Array.isArray(data.reports) ? data.reports : [];
      normalized.activityLog = Array.isArray(data.activityLog) ? data.activityLog : [];
      normalized.events = Array.isArray(data.events) ? data.events : [];
      normalized.mediaLibrary = Array.isArray(data.mediaLibrary) ? data.mediaLibrary : [];
      return normalized as Community;
    });
    communities.forEach(c => cacheManager.setCommunity(c.id, c));
    callback(communities);
  };
  const publicQuery = query(collection(db, 'communities'), where('type', '==', 'public'), limit(100));
  const unsubPublic = onSnapshot(publicQuery, (snapshot) => {
    publicDocs = snapshot.docs;
    emit();
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'communities', auth);
  });
  const unsubOwned = userId
    ? onSnapshot(query(collection(db, 'communities'), where('ownerId', '==', userId), limit(100)), (snapshot) => {
        ownedDocs = snapshot.docs;
        emit();
      }, (error) => handleFirestoreError(error, OperationType.LIST, 'communities', auth))
    : () => undefined;
  return () => { unsubPublic(); unsubOwned(); };
}

export function subscribeToPages(callback: (pages: Page[]) => void) {
  const q = query(collection(db, 'pages'), limit(100));
  return onSnapshot(q, (snapshot) => {
    const pages = snapshot.docs.map((snapshotDoc) => {
      const data = snapshotDoc.data();
      const normalized: Record<string, any> = { ...data, id: snapshotDoc.id };
      normalized.name = typeof data.name === 'string' ? data.name : '';
      normalized.username = typeof data.username === 'string' ? data.username : '';
      normalized.avatar = typeof data.avatar === 'string' ? data.avatar : '';
      normalized.coverImage = typeof data.coverImage === 'string' ? data.coverImage : '';
      normalized.category = typeof data.category === 'string' ? data.category : 'Other';
      normalized.description = typeof data.description === 'string' ? data.description : '';
      normalized.website = typeof data.website === 'string' ? data.website : '';
      normalized.contactInfo = typeof data.contactInfo === 'string' ? data.contactInfo : '';
      normalized.ownerId = typeof data.ownerId === 'string' ? data.ownerId : '';
      delete normalized.followers;
      for (const key of ['isVerified', 'followersCount', 'postsCount', 'videosCount', 'sparksReceived', 'joinedDate']) {
        const value = data[key];
        const isValid = key === 'joinedDate'
            ? typeof value === 'string'
            : key === 'isVerified'
              ? typeof value === 'boolean'
              : typeof value === 'number' && Number.isFinite(value);
        if (!isValid) delete normalized[key];
      }
      return normalized as Page;
    });
    pages.forEach(p => cacheManager.setPage(p.id, p));
    callback(pages);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'pages', auth);
  });
}

export function subscribeToFollows(userId: string, callback: (follows: any[]) => void) {
  const outgoingQuery = query(collection(db, 'follows'), where('followerId', '==', userId), limit(250));
  const incomingQuery = query(collection(db, 'follows'), where('followingId', '==', userId), limit(250));
  let outgoing: any[] = [];
  let incoming: any[] = [];
  let outgoingReady = false;
  let incomingReady = false;
  const emit = () => {
    if (!outgoingReady || !incomingReady) return;
    const byId = new Map<string, any>();
    [...outgoing, ...incoming].forEach(follow => byId.set(follow.id, follow));
    callback([...byId.values()]);
  };
  const onError = (error: unknown) => handleFirestoreError(error, OperationType.LIST, 'follows', auth);
  const stopOutgoing = onSnapshot(outgoingQuery, snapshot => {
    outgoing = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    outgoingReady = true;
    emit();
  }, onError);
  const stopIncoming = onSnapshot(incomingQuery, snapshot => {
    incoming = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
    incomingReady = true;
    emit();
  }, onError);
  return () => {
    stopOutgoing();
    stopIncoming();
  };
}

export function subscribeToChats(userId: string, callback: (chats: Chat[]) => void) {
  const q = query(collection(db, 'chats'), where('participants', 'array-contains', userId), limit(100));
  return onSnapshot(q, (snapshot) => {
    const chats = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Chat[];
    callback(chats);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'chats', auth);
  });
}

export function subscribeToMessages(chatId: string, callback: (messages: Message[]) => void) {
  const q = query(collection(db, `chats/${chatId}/messages`), orderBy('timestamp', 'asc'), limit(200));
  return onSnapshot(q, (snapshot) => {
    const messages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Message[];
    callback(messages);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'messages', auth);
  });
}

/**
 * Real-time typing indicators
 */
export async function updateTypingState(chatId: string, userId: string, state: 'typing' | 'recording' | 'uploading' | null) {
  try {
    const docRef = doc(db, `chats/${chatId}/typing/${userId}`);
    await setDoc(docRef, {
      state,
      updatedAt: serverTimestamp()
    });
  } catch {
    console.warn('[dataService] Failed to update typing state; details redacted.');
  }
}

export function subscribeToTypingState(chatId: string, callback: (states: Record<string, 'typing' | 'recording' | 'uploading' | null>) => void) {
  const colRef = collection(db, `chats/${chatId}/typing`);
  return onSnapshot(colRef, (snapshot) => {
    const states: Record<string, 'typing' | 'recording' | 'uploading' | null> = {};
    const now = Date.now();
    snapshot.docs.forEach(typingDoc => {
      const data = typingDoc.data();
      const updatedAt = data.updatedAt?.toMillis?.() ?? 0;
      states[typingDoc.id] = updatedAt > 0 && now - updatedAt < 8_000 ? (data.state || null) : null;
    });
    callback(states);
  }, (error: any) => {
    if (error?.code === 'permission-denied') return;
    console.warn('[dataService] Typing state subscription error; details redacted.');
  });
}

/**
 * Real-time user online presence
 */
export async function updateOnlinePresence(userId: string, isOnline: boolean, chatIds: string[] = []) {
  try {
    const presence = {
      isOnline,
      lastActive: serverTimestamp()
    };
    await setDoc(doc(db, `presence/${userId}`), presence);
    await Promise.all(Array.from(new Set(chatIds)).filter(Boolean).slice(0, 30)
      .map(chatId => setDoc(doc(db, `chats/${chatId}/presence/${userId}`), presence)));
  } catch {
    console.warn('[dataService] Failed to update presence; details redacted.');
  }
}

export function subscribeToOnlinePresence(targets: Array<{ chatId: string; userId: string }>, callback: (presence: Record<string, boolean>) => void) {
  const presenceMap: Record<string, boolean> = {};
  const unsubs = targets.slice(0, 30).map(({ chatId, userId }) => onSnapshot(doc(db, `chats/${chatId}/presence/${userId}`), snapshot => {
    const data = snapshot.data();
    const lastActive = data?.lastActive?.toMillis?.() ?? 0;
    presenceMap[userId] = Boolean(data?.isOnline && lastActive > 0 && Date.now() - lastActive < 90_000);
    callback({ ...presenceMap });
  }, (error: any) => {
    if (error?.code !== 'permission-denied' && error?.code !== 'not-found') console.warn('[dataService] Presence subscription error; details redacted.');
  }));
  return () => unsubs.forEach(unsubscribe => unsubscribe());
}

/**
 * Real-time read receipts
 */
export async function updateMessageReadReceipt(
  chatId: string,
  messageId: string,
  status: 'delivered' | 'read',
  isGroup = false,
) {
  const uid = auth.currentUser?.uid;
  if (isGroup && !uid) throw new Error('Sign in to update message receipts.');
  const messageRef = doc(db, `chats/${chatId}/messages/${messageId}`);

  // Multiple devices and overlapping realtime snapshots can race. Read and
  // advance the receipt atomically so a late "delivered" write cannot regress
  // a message that has already been marked as read.
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(messageRef);
    if (!snapshot.exists()) return;
    if (isGroup) {
      const receipts = snapshot.get('recipientReceipts');
      const current = receipts && typeof receipts === 'object'
        ? (receipts as Record<string, { status?: unknown }>)[uid as string]?.status
        : undefined;
      if (!shouldAdvanceMessageReceipt(current, status)) return;
      transaction.update(
        messageRef,
        new FieldPath('recipientReceipts', uid as string, 'status'), status,
        new FieldPath('recipientReceipts', uid as string, 'updatedAt'), serverTimestamp(),
      );
      return;
    }
    if (!shouldAdvanceMessageReceipt(snapshot.get('status'), status)) return;
    transaction.update(messageRef, { status });
  });
}


export type NotificationPreferenceMap = {
  likes: boolean; comments: boolean; followers: boolean; reposts: boolean; mentions: boolean;
  communities: boolean; events: boolean; verification: boolean;
  creatorUploads: boolean; friendRequests: boolean; securityAlerts: boolean; push: boolean;
};

export async function getNotificationPreferences(userId: string): Promise<Partial<NotificationPreferenceMap>> {
  if (!auth.currentUser || auth.currentUser.uid !== userId) throw new Error('Only the signed-in account can read its notification preferences.');
  const snapshot = await getDoc(doc(db, 'users', userId, 'settings', 'preferences'));
  const value = snapshot.data()?.notifications;
  if (!value || typeof value !== 'object') return {};
  const allowed: (keyof NotificationPreferenceMap)[] = ['likes','comments','followers','reposts','mentions','communities','events','verification','creatorUploads','friendRequests','securityAlerts','push'];
  return Object.fromEntries(allowed.filter(key => typeof value[key] === 'boolean').map(key => [key, value[key]])) as Partial<NotificationPreferenceMap>;
}

export async function saveNotificationPreferences(userId: string, preferences: NotificationPreferenceMap): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== userId) throw new Error('Only the signed-in account can change its notification preferences.');
  const allowed: (keyof NotificationPreferenceMap)[] = ['likes','comments','followers','reposts','mentions','communities','events','verification','creatorUploads','friendRequests','securityAlerts','push'];
  const clean = Object.fromEntries(allowed.map(key => [key, preferences[key] === true])) as NotificationPreferenceMap;
  const preferencesRef = doc(db, 'users', userId, 'settings', 'preferences');
  const existing = await getDoc(preferencesRef);
  if (existing.exists()) {
    await updateDoc(preferencesRef, { notifications: clean, updatedAt: serverTimestamp() });
  } else {
    await setDoc(preferencesRef, {
      privacy: {}, notifications: clean, appearance: {}, content: {}, feed: {}, security: {},
      updatedAt: serverTimestamp(),
    });
  }
}
