import {
  doc,
  getDoc,
  setDoc,
  deleteField,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';
import { db, auth } from './config';
import { buildFeedSettingsPatch, normalizeRecommendationSignals, type FeedPreferences } from '../discovery/feedPreferences';
import { normalizeChatPreferences, type ChatPreferences } from '../messaging/chatPreferences';
import { clearBlockedUserLists, updateBlockedUserLists } from './blockListPolicy';

export interface NexoraSettings {
  privacy: {
    isPrivateAccount: boolean;
    allowDms: boolean;
    showActivityStatus: boolean;
    discoverableByEmail: boolean;
    discoverableByUsername: boolean;
    recommendationsPersonalization: boolean;
    searchIndexing: boolean;
    allowFollowRequests: boolean;
    profileVisibility: Record<string, 'everyone' | 'followers' | 'following' | 'mutual_friends' | 'contacts' | 'close_friends' | 'nobody' | 'custom'>;
  };
  notifications: {
    pushEnabled: boolean;
    emailDigests: boolean;
    sparksAlerts: boolean;
    commentsAlerts: boolean;
    followsAlerts: boolean;
    securityAlerts: boolean;
  };
  appearance: {
    theme: string;
    fontSize: string;
    reducedMotion: boolean;
  };
  content: {
    contentPreferences: string[];
    sensitiveContentFilter: boolean;
  };
  feed: FeedPreferences;
  security: {
    twoFactorEnabled: boolean;
  };
  messaging: ChatPreferences;
  updatedAt?: unknown;
}

export const DEFAULT_SETTINGS: NexoraSettings = {
  privacy: {
    isPrivateAccount: false,
    allowDms: true,
    showActivityStatus: true,
    discoverableByEmail: true,
    discoverableByUsername: true,
    recommendationsPersonalization: true,
    searchIndexing: true,
    allowFollowRequests: true,
    profileVisibility: {},
  },
  notifications: {
    pushEnabled: true,
    emailDigests: false,
    sparksAlerts: true,
    commentsAlerts: true,
    followsAlerts: true,
    securityAlerts: true,
  },
  appearance: {
    theme: 'neon-cyber',
    fontSize: 'md',
    reducedMotion: false,
  },
  content: {
    contentPreferences: ['Technology', 'AI', 'Architecture', 'Startups'],
    sensitiveContentFilter: true,
  },
  feed: {
    tab: 'posts',
    notInterestedTags: [],
    blockedCreatorIds: [],
    mutedCreatorIds: [],
    hiddenPostIds: [],
    seenPostIds: [],
    recommendationSignals: { tags: {}, creators: {}, communities: {} },
  },
  security: {
    twoFactorEnabled: false,
  },
  messaging: { mutedChatIds: [], blockedUserIds: [] },
};

const MAX_FEED_ITEMS = 500;

function boundedStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map(item => item.trim().slice(0, 160)))].slice(0, MAX_FEED_ITEMS);
}

const SETTINGS_CACHE_PREFIX = 'nexora_settings_v1_';

function mergeSettings(data: Partial<NexoraSettings>): NexoraSettings {
  const feed = (data.feed || {}) as Partial<FeedPreferences>;
  return {
    privacy: { ...DEFAULT_SETTINGS.privacy, ...(data.privacy || {}) },
    notifications: { ...DEFAULT_SETTINGS.notifications, ...(data.notifications || {}) },
    appearance: { ...DEFAULT_SETTINGS.appearance, ...(data.appearance || {}) },
    content: { ...DEFAULT_SETTINGS.content, ...(data.content || {}) },
    feed: {
      ...DEFAULT_SETTINGS.feed,
      ...feed,
      notInterestedTags: boundedStrings(feed.notInterestedTags),
      blockedCreatorIds: boundedStrings(feed.blockedCreatorIds),
      mutedCreatorIds: boundedStrings(feed.mutedCreatorIds),
      hiddenPostIds: boundedStrings(feed.hiddenPostIds),
      seenPostIds: boundedStrings(feed.seenPostIds),
      recommendationSignals: normalizeRecommendationSignals(feed.recommendationSignals),
    },
    security: { ...DEFAULT_SETTINGS.security, ...(data.security || {}) },
    messaging: normalizeChatPreferences(data.messaging as Partial<ChatPreferences> | undefined),
    updatedAt: data.updatedAt,
  };
}

export class SettingsService {
  private static readCachedSettings(uid: string): NexoraSettings | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(`${SETTINGS_CACHE_PREFIX}${uid}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<NexoraSettings>;
      return mergeSettings(parsed);
    } catch {
      return null;
    }
  }

  private static cacheSettings(uid: string, settings: NexoraSettings): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(`${SETTINGS_CACHE_PREFIX}${uid}`, JSON.stringify(settings));
    } catch {
      // The Firestore record remains canonical when browser storage is full or unavailable.
    }
  }

  static async getSettings(uid?: string): Promise<NexoraSettings> {
    const userId = uid || auth.currentUser?.uid;
    if (!userId) return DEFAULT_SETTINGS;

    try {
      const settingsRef = doc(db, 'users', userId, 'settings', 'preferences');
      const snap = await getDoc(settingsRef);
      if (!snap.exists()) {
        await setDoc(settingsRef, { ...DEFAULT_SETTINGS, updatedAt: serverTimestamp() });
        this.cacheSettings(userId, DEFAULT_SETTINGS);
        return DEFAULT_SETTINGS;
      }
      const settings = mergeSettings(snap.data() as Partial<NexoraSettings>);
      this.cacheSettings(userId, settings);
      return settings;
    } catch (error) {
      console.error('Error fetching settings from Firestore:', error);
      const cached = this.readCachedSettings(userId);
      if (cached) return cached;
      throw error;
    }
  }

  static async updateSettings(uid: string, updates: Partial<NexoraSettings>): Promise<void> {
    if (!uid || auth.currentUser?.uid !== uid) throw new Error('Only the signed-in owner can update settings.');
    await setDoc(doc(db, 'users', uid, 'settings', 'preferences'), {
      ...updates,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    const cached = this.readCachedSettings(uid) || DEFAULT_SETTINGS;
    this.cacheSettings(uid, mergeSettings({ ...cached, ...updates }));
  }

  static async updatePrivacy(uid: string, privacyUpdates: Partial<NexoraSettings['privacy']>): Promise<void> {
    if (!uid || auth.currentUser?.uid !== uid) throw new Error('Only the signed-in owner can update settings.');
    const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
    const locationAudience = privacyUpdates.profileVisibility?.location;
    const shouldSyncPublicLocation = typeof locationAudience === 'string';
    const privateProfileRef = doc(db, 'users', uid);
    const publicProfileRef = doc(db, 'publicProfiles', uid);
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(settingsRef);
      const stored = snapshot.exists() ? snapshot.data() as Partial<NexoraSettings> : DEFAULT_SETTINGS;
      const currentPrivacy = { ...DEFAULT_SETTINGS.privacy, ...(stored.privacy || {}) };
      let privateProfileSnapshot;
      if (shouldSyncPublicLocation) {
        privateProfileSnapshot = await transaction.get(privateProfileRef);
      }
      const nextPrivacy = {
        ...currentPrivacy,
        ...privacyUpdates,
        profileVisibility: {
          ...(currentPrivacy.profileVisibility || {}),
          ...(privacyUpdates.profileVisibility || {}),
        },
      };
      transaction.set(settingsRef, snapshot.exists()
        ? { privacy: nextPrivacy, updatedAt: serverTimestamp() }
        : { ...DEFAULT_SETTINGS, privacy: nextPrivacy, updatedAt: serverTimestamp() }, { merge: true });
      if (shouldSyncPublicLocation) {
        const location = privateProfileSnapshot?.get('location');
        transaction.set(publicProfileRef, {
          location: locationAudience === 'everyone' && typeof location === 'string' && location.trim()
            ? location
            : deleteField(),
        }, { merge: true });
      }
    });
    const cached = this.readCachedSettings(uid) || DEFAULT_SETTINGS;
    const nextPrivacy = {
      ...cached.privacy,
      ...privacyUpdates,
      profileVisibility: { ...cached.privacy.profileVisibility, ...(privacyUpdates.profileVisibility || {}) },
    };
    this.cacheSettings(uid, mergeSettings({ ...cached, privacy: nextPrivacy }));
  }

  static async updateNotifications(uid: string, updates: Partial<NexoraSettings['notifications']>): Promise<void> {
    const current = await this.getSettings(uid);
    await this.updateSettings(uid, { notifications: { ...current.notifications, ...updates } });
  }

  static async updateAppearance(uid: string, updates: Partial<NexoraSettings['appearance']>): Promise<void> {
    const current = await this.getSettings(uid);
    await this.updateSettings(uid, { appearance: { ...current.appearance, ...updates } });
  }

  static async updateContent(uid: string, updates: Partial<NexoraSettings['content']>): Promise<void> {
    const current = await this.getSettings(uid);
    await this.updateSettings(uid, { content: { ...current.content, ...updates } });
  }

  static async updateFeed(uid: string, updates: Partial<FeedPreferences>): Promise<void> {
    if (!uid || auth.currentUser?.uid !== uid) throw new Error('Only the signed-in owner can update settings.');
    const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
    let nextFeed: FeedPreferences | null = null;
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(settingsRef);
      const current = snapshot.exists()
        ? mergeSettings(snapshot.data() as Partial<NexoraSettings>)
        : DEFAULT_SETTINGS;
      const next = {
        ...current.feed,
        ...updates,
        notInterestedTags: boundedStrings(updates.notInterestedTags ?? current.feed.notInterestedTags),
        blockedCreatorIds: boundedStrings(updates.blockedCreatorIds ?? current.feed.blockedCreatorIds),
        mutedCreatorIds: boundedStrings(updates.mutedCreatorIds ?? current.feed.mutedCreatorIds),
        hiddenPostIds: boundedStrings(updates.hiddenPostIds ?? current.feed.hiddenPostIds),
        seenPostIds: boundedStrings(updates.seenPostIds ?? current.feed.seenPostIds),
        recommendationSignals: normalizeRecommendationSignals(updates.recommendationSignals ?? current.feed.recommendationSignals),
      };
      // Merge only the feed namespace. Writing DEFAULT_SETTINGS here would silently
      // reset existing privacy, notification, appearance, content, and security choices.
      nextFeed = next;
      transaction.set(settingsRef, buildFeedSettingsPatch(next, serverTimestamp()), { merge: true });
    });
    if (nextFeed) {
      const cached = this.readCachedSettings(uid) || DEFAULT_SETTINGS;
      this.cacheSettings(uid, mergeSettings({ ...cached, feed: nextFeed }));
    }
  }


  static async updateMessagingPreferences(uid: string, updates: Partial<ChatPreferences>): Promise<void> {
    if (!uid || auth.currentUser?.uid !== uid) throw new Error('Only the signed-in owner can update messaging preferences.');
    const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
    let nextMessaging: ChatPreferences | null = null;
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(settingsRef);
      const current = snapshot.exists()
        ? mergeSettings(snapshot.data() as Partial<NexoraSettings>)
        : DEFAULT_SETTINGS;
      const next = normalizeChatPreferences({
        mutedChatIds: updates.mutedChatIds ?? current.messaging.mutedChatIds,
        blockedUserIds: updates.blockedUserIds ?? current.messaging.blockedUserIds,
      });
      nextMessaging = next;
      transaction.set(settingsRef, snapshot.exists()
        ? { messaging: next, updatedAt: serverTimestamp() }
        : { ...DEFAULT_SETTINGS, messaging: next, updatedAt: serverTimestamp() }, { merge: true });
    });
    if (nextMessaging) {
      const cached = this.readCachedSettings(uid) || DEFAULT_SETTINGS;
      this.cacheSettings(uid, mergeSettings({ ...cached, messaging: nextMessaging }));
    }
  }

  static async toggleBlockedUser(uid: string, targetId: string) {
    return this.writeBlockedUser(uid, targetId);
  }

  static async setBlockedUser(uid: string, targetId: string, blocked: boolean) {
    return this.writeBlockedUser(uid, targetId, blocked);
  }

  private static async writeBlockedUser(uid: string, targetId: string, blocked?: boolean) {
    if (!uid || auth.currentUser?.uid !== uid) throw new Error('Only the signed-in owner can update blocked accounts.');
    const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
    const lists = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(settingsRef);
      const current = snapshot.exists()
        ? mergeSettings(snapshot.data() as Partial<NexoraSettings>)
        : DEFAULT_SETTINGS;
      const nextLists = updateBlockedUserLists({
        ownerId: uid,
        targetId,
        blockedUserIds: current.messaging.blockedUserIds,
        blockedCreatorIds: current.feed.blockedCreatorIds,
        blocked,
      });
      const messaging = normalizeChatPreferences({
        ...current.messaging,
        blockedUserIds: nextLists.blockedUserIds,
      });
      const feed = { ...current.feed, blockedCreatorIds: nextLists.blockedCreatorIds };
      const feedPatch = buildFeedSettingsPatch(feed, serverTimestamp());
      transaction.set(settingsRef, snapshot.exists()
        ? { messaging, ...feedPatch }
        : { ...DEFAULT_SETTINGS, messaging, ...feedPatch }, { merge: true });
      return nextLists;
    });
    const cached = this.readCachedSettings(uid) || DEFAULT_SETTINGS;
    this.cacheSettings(uid, mergeSettings({
      ...cached,
      messaging: { ...cached.messaging, blockedUserIds: lists.blockedUserIds },
      feed: { ...cached.feed, blockedCreatorIds: lists.blockedCreatorIds },
    }));
    return lists;
  }

  static async clearBlockedUsers(uid: string) {
    if (!uid || auth.currentUser?.uid !== uid) throw new Error('Only the signed-in owner can update blocked accounts.');
    const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
    const lists = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(settingsRef);
      const current = snapshot.exists()
        ? mergeSettings(snapshot.data() as Partial<NexoraSettings>)
        : DEFAULT_SETTINGS;
      const nextLists = clearBlockedUserLists();
      const messaging = normalizeChatPreferences({
        ...current.messaging,
        blockedUserIds: nextLists.blockedUserIds,
      });
      const feed = { ...current.feed, blockedCreatorIds: nextLists.blockedCreatorIds };
      const feedPatch = buildFeedSettingsPatch(feed, serverTimestamp());
      transaction.set(settingsRef, snapshot.exists()
        ? { messaging, ...feedPatch }
        : { ...DEFAULT_SETTINGS, messaging, ...feedPatch }, { merge: true });
      return nextLists;
    });
    const cached = this.readCachedSettings(uid) || DEFAULT_SETTINGS;
    this.cacheSettings(uid, mergeSettings({
      ...cached,
      messaging: { ...cached.messaging, blockedUserIds: lists.blockedUserIds },
      feed: { ...cached.feed, blockedCreatorIds: lists.blockedCreatorIds },
    }));
    return lists;
  }

  static async updateSecurity(uid: string, updates: Partial<NexoraSettings['security']>): Promise<void> {
    const current = await this.getSettings(uid);
    await this.updateSettings(uid, { security: { ...current.security, ...updates } });
  }
}
