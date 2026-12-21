import { doc, deleteField, getDoc, setDoc, serverTimestamp, query, collection, where, getDocs, runTransaction, limit } from 'firebase/firestore';
import { auth, db } from './config';
import { User } from '../../types';
import { User as FirebaseUser } from 'firebase/auth';
import { checkUsernameStatus, normalizeUsername } from '../../utils/username';
import { createPublicProfileProjection } from './publicProfileProjection';
import { persistProfileWithBestEffortProjection, withProfileProvisioningRetry } from './profileProvisioningPolicy';
import { getAnonymousMemberUsername } from './anonymousOnboardingPolicy';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

const PROFILE_IDENTITY_CHANGE_GRACE_END = Date.parse('2026-11-22T23:00:00.000Z');

export class ProfileService {
  static isIdentityChangeGraceActive(): boolean {
    return Date.now() < PROFILE_IDENTITY_CHANGE_GRACE_END;
  }

  static isIdentityChangeGraceAvailable(field: 'displayName' | 'username', user: User): boolean {
    if (!this.isIdentityChangeGraceActive()) return false;
    const graceStart = Date.parse('2026-11-21T23:00:00.000Z');
    const lastChange = Date.parse(field === 'displayName' ? user.lastDisplayNameChangeTime || '' : user.lastUsernameChangeTime || '');
    const changedDuringGraceWindow = Number.isFinite(lastChange) && lastChange >= graceStart;
    return field === 'displayName'
      ? !user.displayNameGraceUsedAt && !changedDuringGraceWindow
      : !user.usernameGraceUsedAt && !changedDuringGraceWindow;
  }

  private static profileLoads = new Map<string, Promise<User>>();
  /** Public projection deliberately excludes email, phone, role, moderation flags, balances and preferences. */
  private static toPublicProfile(user: User, includeLocation = false): Partial<User> {
    return createPublicProfileProjection(user, { includeLocation });
  }

  /** Retrieves the caller's private profile. Firestore rules restrict this to the owner. */
  static async getProfile(uid: string): Promise<User | null> {
    if (!db) return null;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      return snap.exists() ? (snap.data() as User) : null;
    } catch (error) {
      const code = (error as { code?: string } | null)?.code || 'unknown';
      console.error('[NEXORA] Private profile read failed', { code });
      throw error;
    }
  }

  /** Retrieves only the public projection, which contains no account credentials or private settings. */
  static async getPublicProfile(uid: string): Promise<User | null> {
    if (!db) return null;
    try {
      const snap = await getDoc(doc(db, 'publicProfiles', uid));
      return snap.exists() ? ({ ...snap.data(), id: uid } as User) : null;
    } catch {
      console.warn('Error fetching public user profile; details redacted.');
      return null;
    }
  }

  /** Resolve a public profile by its canonical username claim without exposing private user documents. */
  static async getPublicProfileByUsername(username: string): Promise<User | null> {
    if (!db) return null;
    const clean = normalizeUsername(username);
    if (!clean) return null;
    try {
      const claim = await getDoc(doc(db, 'usernames', clean));
      const uid = claim.exists() ? claim.data().userId : null;
      if (typeof uid !== 'string' || !uid) return null;
      return this.getPublicProfile(uid);
    } catch {
      return null;
    }
  }

  /** Public identity is exposed only after a server-authorized review approves the claim. */
  static async getPublicIdentityVerification(uid: string): Promise<{ identityType: 'individual' | 'creator' | 'public_figure' | 'organization'; displayName: string } | null> {
    if (!db || !uid) return null;
    try {
      const [verifiedIdentity, publicProfile] = await Promise.all([
        getDoc(doc(db, 'verifiedIdentities', uid)),
        getDoc(doc(db, 'publicProfiles', uid)),
      ]);
      if (verifiedIdentity.exists() && verifiedIdentity.data().status === 'verified') {
        const data = verifiedIdentity.data();
        if (['individual', 'creator', 'public_figure', 'organization'].includes(data.identityType) && typeof data.displayName === 'string') {
          return { identityType: data.identityType, displayName: data.displayName };
        }
      }

      // Legacy admin-awarded ticks were stored on the public account record.
      // The normal profile projection deliberately omits isVerified, so this
      // fallback only honors an explicit admin-maintained public flag and never
      // treats Firebase email verification as a creator identity badge.
      if (publicProfile.exists()) {
        const data = publicProfile.data();
        if (data.identityVerified === true || data.isVerified === true) {
          return {
            identityType: 'individual',
            displayName: typeof data.name === 'string' ? data.name : '',
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  static async createProfile(uid: string, data: Partial<User>, email: string): Promise<User> {
    const cleanEmail = email.toLowerCase().trim();
    const defaultUsername = (cleanEmail.split('@')[0] || `user_${uid.substring(0, 5)}`).toLowerCase().replace(/[^a-z0-9_]/g, '');
    const newUser: User = {
      id: uid,
      username: data.username || defaultUsername,
      name: data.name || 'Nexora User',
      avatar: data.avatar || '',
      bio: data.bio || '', location: data.location || 'Global', website: data.website || '',
      followers: data.followers || 0, following: data.following || 0, sparks: data.sparks || 0,
      isVerified: false, coverImage: data.coverImage || '',
      joinedDate: data.joinedDate || `Joined ${new Date().toLocaleString('default', { month: 'long' })} ${new Date().getFullYear()}`,
      reputationPoints: data.reputationPoints || 0,
      reputationBreakdown: data.reputationBreakdown || { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA: data.interestDNA || {}, skills: data.skills || [],
      ...(data.statusText ? { statusText: data.statusText } : {}),
      ...(data.statusEmoji ? { statusEmoji: data.statusEmoji } : {}),
      ...(data.pinnedMusicSong ? { pinnedMusicSong: data.pinnedMusicSong } : {}),
      ...(data.pinnedMusicArtist ? { pinnedMusicArtist: data.pinnedMusicArtist } : {}),
      ...(data.pinnedMusicUrl ? { pinnedMusicUrl: data.pinnedMusicUrl } : {}),
      ...(data.pinnedPosts ? { pinnedPosts: data.pinnedPosts } : {}),
    };

    if (db) {
      const { isVerified: _contactVerification, ...persistedUser } = newUser;
      await persistProfileWithBestEffortProjection(
        () => setDoc(doc(db, 'users', uid), {
          ...persistedUser,
          email: cleanEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }, { merge: true }),
        () => setDoc(doc(db, 'publicProfiles', uid), {
          ...this.toPublicProfile(newUser),
          location: deleteField(),
          interestDNA: deleteField(),
          dateOfBirth: deleteField(),
        }, { merge: true }),
        (error) => {
          const code = (error as { code?: string } | null)?.code || 'unknown';
          console.warn('[NEXORA] Public profile projection deferred after private profile creation', { code });
        },
      );
    }
    return newUser;
  }

  static async updateProfile(uid: string, updates: Partial<User>): Promise<Partial<User>> {
    if (!db) throw new Error('Profile storage is unavailable. Please try again.');
    if (!auth.currentUser || auth.currentUser.uid !== uid) throw new Error('Only the signed-in account owner can update this profile.');
    if (Object.prototype.hasOwnProperty.call(updates, 'isVerified')) {
      throw new Error('Contact verification status is managed by Firebase Authentication and cannot be changed from profile settings.');
    }
    updates = Object.fromEntries(Object.entries(updates).filter(([, value]) => value !== undefined)) as Partial<User>;
    const existingProfile = await getDoc(doc(db, 'users', uid));
    if (!existingProfile.exists()) throw new Error('Your profile could not be found. Please sign in again.');
    const existingUser = existingProfile.data() as User;
    const identityUpdates: { name?: string; username?: string } = {};
    if (updates.name !== undefined && updates.name !== existingUser.name) identityUpdates.name = updates.name;
    if (updates.username !== undefined && updates.username !== existingUser.username) identityUpdates.username = updates.username;
    let persistedIdentity: Partial<User> = {};
    if (Object.keys(identityUpdates).length) {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch(apiRequestUrl('/api/profile/identity'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(identityUpdates),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : 'NEXORA could not update your name or username. Please try again.');
      persistedIdentity = (result?.identity && typeof result.identity === 'object' ? result.identity : {}) as Partial<User>;
    }

    // Identity fields and cooldown timestamps are server-owned. Never send them
    // through client Firestore writes, which are denied by the security rules.
    const remainingUpdates = { ...updates };
    delete remainingUpdates.name;
    delete remainingUpdates.username;
    delete remainingUpdates.lastDisplayNameChangeTime;
    delete remainingUpdates.lastUsernameChangeTime;
    delete remainingUpdates.displayNameGraceUsedAt;
    delete remainingUpdates.usernameGraceUsedAt;
    if (!Object.keys(remainingUpdates).length) return persistedIdentity;

    const privateProfileRef = doc(db, 'users', uid);
    const publicProfileRef = doc(db, 'publicProfiles', uid);
    const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
    await runTransaction(db, async transaction => {
      const [privateSnapshot, settingsSnapshot] = await Promise.all([
        transaction.get(privateProfileRef),
        transaction.get(settingsRef),
      ]);
      if (!privateSnapshot.exists()) throw new Error('Your profile could not be found. Please sign in again.');
      const current = privateSnapshot.data() as User;
      const updatedProfile = { ...current, ...remainingUpdates, id: uid };
      const locationAudience = settingsSnapshot.get('privacy.profileVisibility.location');
      const publicProjection = this.toPublicProfile(updatedProfile);
      transaction.update(privateProfileRef, { ...remainingUpdates, updatedAt: serverTimestamp() });
      transaction.set(publicProfileRef, {
        ...publicProjection,
        location: locationAudience === 'everyone' && typeof updatedProfile.location === 'string' && updatedProfile.location.trim()
          ? updatedProfile.location.trim()
          : deleteField(),
        interestDNA: deleteField(),
        dateOfBirth: deleteField(),
      }, { merge: true });
    });
    return persistedIdentity;
  }

  static async getOrCreateProfile(firebaseUser: FirebaseUser, additionalData?: Partial<User>): Promise<User> {
    const existingLoad = this.profileLoads.get(firebaseUser.uid);
    if (existingLoad) return existingLoad;

    const load = withProfileProvisioningRetry(() => this.loadOrCreateProfile(firebaseUser, additionalData));
    this.profileLoads.set(firebaseUser.uid, load);
    try {
      return await load;
    } finally {
      if (this.profileLoads.get(firebaseUser.uid) === load) {
        this.profileLoads.delete(firebaseUser.uid);
      }
    }
  }

  private static async loadOrCreateProfile(firebaseUser: FirebaseUser, additionalData?: Partial<User>): Promise<User> {
    let profile = await this.getProfile(firebaseUser.uid);
    if (profile) {
      // Firebase Auth is authoritative for email and verification state; do not
      // write these protected fields from the client into the private profile.
      profile = {
        ...profile,
        ...(firebaseUser.email ? { email: firebaseUser.email } : {}),
        isVerified: firebaseUser.emailVerified,
      };
    }
    if (!profile) {
      // Reserve every new account's canonical handle before writing either
      // profile document. The username claim is the cross-device uniqueness
      // boundary; a profile must never be provisioned first and claimed later.
      const anonymousUsername = getAnonymousMemberUsername(firebaseUser.uid);
      const emailHandle = (firebaseUser.email?.split('@')[0] || '')
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 20);
      const requestedUsername = typeof additionalData?.username === 'string'
        ? normalizeUsername(additionalData.username)
        : firebaseUser.isAnonymous
          ? anonymousUsername
          : (emailHandle || `member_${firebaseUser.uid.slice(0, 10).toLowerCase()}`);

      if (db) {
        const claimRef = doc(db, 'usernames', requestedUsername);
        const existingClaim = await getDoc(claimRef);
        if (existingClaim.exists() && existingClaim.data().userId !== firebaseUser.uid) {
          throw new Error('This username is already connected to another NEXORA account. Sign in to that account or choose a different username.');
        }
        // Older accounts may have a public profile without a reservation
        // document. Check that legacy index before creating the atomic claim.
        if (!existingClaim.exists() && await this.checkUsernameExists(requestedUsername)) {
          throw new Error('This username is already in use by an existing NEXORA account. Please sign in to that account or choose another username.');
        }
        await this.reserveUsername(firebaseUser.uid, requestedUsername);
      }

      profile = await this.createProfile(firebaseUser.uid, {
        name: firebaseUser.isAnonymous ? 'NEXORA Member' : (firebaseUser.displayName || 'Nexora User'),
        username: requestedUsername,
        avatar: firebaseUser.photoURL || '',
        isVerified: firebaseUser.emailVerified,
        ...additionalData
      }, firebaseUser.email || '');
    }
    // Profile creation intentionally treats the public projection as best-effort.
    // Repair a missing or stale projection during later authenticated hydration,
    // without allowing a public-directory outage to invalidate the private session.
    try {
      await withProfileProvisioningRetry(() => this.ensurePublicProfileProjection(firebaseUser.uid, profile!));
    } catch (error) {
      const code = (error as { code?: string } | null)?.code || 'unknown';
      console.warn('[NEXORA] Public profile projection is still awaiting sync', { code });
    }
    return profile;
  }

  /**
   * Reconcile the public directory with the canonical private profile. This
   * repairs profiles whose first public projection write failed during signup
   * and keeps public identity fields convergent across later sign-ins.
   * Private fields are never copied into the public projection.
   */
  private static async ensurePublicProfileProjection(uid: string, profile: User): Promise<void> {
    if (!db || auth.currentUser?.uid !== uid) return;
    const publicRef = doc(db, 'publicProfiles', uid);
    const settingsRef = doc(db, 'users', uid, 'settings', 'preferences');
    const [publicSnapshot, settingsSnapshot] = await Promise.all([
      getDoc(publicRef),
      getDoc(settingsRef),
    ]);
    if (auth.currentUser?.uid !== uid) return;

    const projection = this.toPublicProfile(profile);
    const current = publicSnapshot.exists() ? publicSnapshot.data() : {};
    if (publicSnapshot.exists()) {
      // Engagement and reputation counters may be maintained by server-side
      // aggregation. Never roll them back from an older private profile copy.
      delete projection.followers;
      delete projection.following;
      delete projection.sparks;
      delete projection.hasStory;
      delete projection.reputationPoints;
      delete projection.reputationBreakdown;
    }
    const projectionChanged = !publicSnapshot.exists()
      || Object.entries(projection).some(([key, value]) => JSON.stringify(current[key]) !== JSON.stringify(value));
    const locationIsPublic = settingsSnapshot.get('privacy.profileVisibility.location') === 'everyone'
      && typeof profile.location === 'string'
      && !!profile.location.trim();
    const expectedLocation = locationIsPublic ? profile.location.trim() : undefined;
    const privacyProjectionChanged = current.interestDNA !== undefined
      || current.dateOfBirth !== undefined
      || (typeof current.location === 'string' ? current.location : undefined) !== expectedLocation;

    if (!projectionChanged && !privacyProjectionChanged) return;

    await setDoc(publicRef, {
      ...projection,
      location: locationIsPublic ? expectedLocation : deleteField(),
      interestDNA: deleteField(),
      dateOfBirth: deleteField(),
    }, { merge: true });
  }

  static async checkUsernameExists(username: string): Promise<boolean> {
    if (!db) return false;
    const clean = normalizeUsername(username);
    const claim = await getDoc(doc(db, 'usernames', clean));
    if (claim.exists()) return true;
    const q = query(collection(db, 'publicProfiles'), where('username', '==', clean), limit(1));
    const snap = await getDocs(q);
    return !snap.empty;
  }

  /** Atomically reserves a canonical username for the authenticated owner. */
  static async reserveUsername(uid: string, username: string): Promise<string> {
    const clean = normalizeUsername(username);
    const status = checkUsernameStatus(clean, uid);
    if (status.status !== 'available') {
      throw new Error(status.message);
    }
    if (!db) return clean;

    const claimRef = doc(db, 'usernames', clean);
    await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(claimRef);
      if (existing.exists() && existing.data().userId !== uid) {
        throw new Error('This username is already taken. Please choose another handle.');
      }
      if (existing.exists()) {
        transaction.update(claimRef, { updatedAt: serverTimestamp() });
      } else {
        transaction.set(claimRef, {
          userId: uid,
          username: clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
    });
    return clean;
  }
}
