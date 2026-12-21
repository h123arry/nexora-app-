import assert from 'node:assert/strict';
import { test, after } from 'node:test';

(globalThis as typeof globalThis & { __NEXORA_FIREBASE_EMULATORS__?: boolean }).__NEXORA_FIREBASE_EMULATORS__ = true;

const { auth, db } = await import('../src/lib/firebase.ts');
const { AuthService } = await import('../src/services/firebase/authService.ts');
const { EmailService } = await import('../src/services/firebase/emailService.ts');
const { isPhoneAuthAvailable } = await import('../src/utils/authMethodAvailability.ts');
const { normalizeE164PhoneNumber } = await import('../src/utils/phoneNumber.ts');
const { getAuthSessionIdentityKey, shouldHydrateAuthSession } = await import('../src/services/firebase/authSessionPolicy.ts');
const { persistProfileWithBestEffortProjection, withProfileProvisioningRetry } = await import('../src/services/firebase/profileProvisioningPolicy.ts');
const {
  browserLocalPersistence,
  deleteUser,
  signInAnonymously,
  signOut,
} = await import('firebase/auth');
const { doc, getDoc, updateDoc } = await import('firebase/firestore');
const { ProfileService } = await import('../src/services/firebase/profileService.ts');

const email = `nexora-auth-${Date.now()}@example.test`;
const password = 'Nexora-Test-Password-42!';

async function cleanUp() {
  if (auth.currentUser) {
    await deleteUser(auth.currentUser).catch(() => undefined);
  }
  await signOut(auth).catch(() => undefined);
}





test('email verification template presents a six-digit code without a dead action link', () => {
  const email = EmailService.generateEmailHTML('VERIFY_EMAIL', {
    toEmail: 'member@example.test',
    userName: 'NEXORA Member',
    verificationCode: '482916',
  });
  assert.match(email.html, /482916/);
  assert.match(email.text, /482916/);
  assert.match(email.html, /Expires in <strong>10 minutes<\/strong>/);
  assert.doesNotMatch(email.html, /Verify Email Address/);
});

test('retries transient Firestore profile failures with bounded backoff', async () => {
  let attempts = 0;
  const result = await withProfileProvisioningRetry(async () => {
    attempts += 1;
    if (attempts === 1) throw Object.assign(new Error('temporary quota pressure'), { code: 'firestore/resource-exhausted' });
    if (attempts === 2) throw Object.assign(new Error('temporary quota pressure'), { code: 'resource-exhausted' });
    return 'profile-ready';
  }, [0, 0]);
  assert.equal(result, 'profile-ready');
  assert.equal(attempts, 3);
});

test('does not retry permanent Firestore profile authorization failures', async () => {
  let attempts = 0;
  await assert.rejects(
    () => withProfileProvisioningRetry(async () => {
      attempts += 1;
      throw Object.assign(new Error('denied'), { code: 'permission-denied' });
    }, [0, 0]),
    (error: { code?: string }) => error.code === 'permission-denied',
  );
  assert.equal(attempts, 1);
});

test('private profile persistence succeeds even when public projection synchronization is deferred', async () => {
  const completed = [];
  let projectionError;
  await persistProfileWithBestEffortProjection(
    async () => { completed.push('private'); },
    async () => { completed.push('public'); throw Object.assign(new Error('denied'), { code: 'permission-denied' }); },
    (error) => { projectionError = error; },
  );
  assert.deepEqual(completed, ['private', 'public']);
  assert.equal(projectionError.code, 'permission-denied');
});

test('private profile persistence failure is never swallowed by projection fallback', async () => {
  const privateError = Object.assign(new Error('private denied'), { code: 'permission-denied' });
  let projectionAttempted = false;
  await assert.rejects(
    () => persistProfileWithBestEffortProjection(
      async () => { throw privateError; },
      async () => { projectionAttempted = true; },
      () => {},
    ),
    (error) => error === privateError,
  );
  assert.equal(projectionAttempted, false);
});

test('session hydration identity ignores token refreshes but detects account and beta-claim changes', () => {
  const user = { uid: 'member-1', isAnonymous: false };
  const first = getAuthSessionIdentityKey(user, false);
  assert.equal(getAuthSessionIdentityKey(user, false), first);
  assert.equal(shouldHydrateAuthSession(first, first), false);
  assert.equal(shouldHydrateAuthSession(first, getAuthSessionIdentityKey(user, true)), true);
  assert.equal(shouldHydrateAuthSession(first, getAuthSessionIdentityKey({ uid: 'member-2', isAnonymous: false }, false)), true);
  assert.equal(shouldHydrateAuthSession(first, getAuthSessionIdentityKey({ uid: 'member-1', isAnonymous: true }, false)), true);
  assert.equal(shouldHydrateAuthSession(null, first), true);
  assert.equal(shouldHydrateAuthSession(first, null), false);
});

test('phone number input normalizes Nigerian national and international forms to E.164', () => {
  assert.equal(normalizeE164PhoneNumber('08012345678', '+234'), '+2348012345678');
  assert.equal(normalizeE164PhoneNumber('8012345678', '+234'), '+2348012345678');
  assert.equal(normalizeE164PhoneNumber('+234 801 234 5678', '+234'), '+2348012345678');
  assert.equal(normalizeE164PhoneNumber('23408012345678', '+234'), '+2348012345678');
  assert.equal(normalizeE164PhoneNumber('123', '+234'), null);
});

test('phone sign-in remains staging-only until production verification is complete', () => {
  assert.equal(isPhoneAuthAvailable({ VITE_NEXORA_ENV: 'production', VITE_NEXORA_PHONE_AUTH_ENABLED: 'true' }), false);
  assert.equal(isPhoneAuthAvailable({ VITE_NEXORA_ENV: 'staging', VITE_NEXORA_PHONE_AUTH_ENABLED: 'true' }), true);
  assert.equal(isPhoneAuthAvailable({ VITE_NEXORA_ENV: 'production', VITE_NEXORA_PHONE_AUTH_ENABLED: 'false' }), false);
  assert.equal(isPhoneAuthAvailable({ VITE_NEXORA_ENV: 'local', VITE_NEXORA_PHONE_AUTH_ENABLED: 'true' }), false);
  assert.equal(isPhoneAuthAvailable({ VITE_NEXORA_ENV: 'emulator', VITE_NEXORA_PHONE_AUTH_ENABLED: 'true' }), false);
  assert.equal(isPhoneAuthAvailable({ VITE_NEXORA_ENV: 'production' }), false);
});

test('maps Firebase configuration and credential failures without exposing provider details', () => {
  assert.match(AuthService.mapFirebaseError({ code: 'auth/operation-not-allowed' }), /sign-in method is not enabled/);
  assert.match(AuthService.mapFirebaseError({ code: 'auth/unauthorized-domain' }), /not authorized/);
  assert.match(AuthService.mapFirebaseError({ code: 'auth/invalid-phone-number' }), /Invalid phone number/);
  assert.match(AuthService.mapFirebaseError({ code: 'auth/captcha-check-failed' }), /Phone verification could not be completed/);
  assert.doesNotMatch(AuthService.mapFirebaseError({ code: 'auth/email-already-in-use' }), /already exists/i);
  assert.equal(
    AuthService.mapFirebaseError({ code: 'auth/internal-error', message: 'secret provider stack' }),
    'Firebase could not complete this request (auth/internal-error). Please contact Nexora support with this error code.'
  );
  assert.doesNotMatch(
    AuthService.mapFirebaseError({ code: 'auth/internal-error', message: 'secret provider stack' }),
    /secret provider stack/
  );
});

test('all sign-ins use durable persistence across refreshes and browser restarts', () => {
  assert.equal(AuthService.getLoginPersistence(true), browserLocalPersistence);
  assert.equal(AuthService.getLoginPersistence(false), browserLocalPersistence);
});

test('registers, restores, and signs in an email account through Firebase Auth', async () => {
  await cleanUp();
  const registered = await AuthService.registerWithEmail(email, password, 'Emulator User', 'emulator_user');
  assert.equal(registered.firebaseUser.email, email);
  assert.equal(registered.user.id, registered.firebaseUser.uid);
  assert.equal(registered.user.name, 'Emulator User');

  await signOut(auth);
  const loggedIn = await AuthService.loginWithEmail(email, password);
  assert.equal(loggedIn.firebaseUser.uid, registered.firebaseUser.uid);
  assert.equal(loggedIn.user.id, registered.firebaseUser.uid);
});

test('keeps a successful Firebase login successful when Firestore profile hydration is temporarily unavailable', async () => {
  // The preceding auth test leaves its account signed out for the following
  // duplicate-registration assertion; do not delete that fixture here.
  await signOut(auth);
  const recoveryEmail = `nexora-profile-recovery-${Date.now()}@example.test`;
  const created = await AuthService.registerWithEmail(recoveryEmail, password, 'Recovery Member', `recovery_${Date.now().toString().slice(-8)}`);
  const uid = created.firebaseUser.uid;
  await signOut(auth);

  const originalGetOrCreateProfile = ProfileService.getOrCreateProfile;
  ProfileService.getOrCreateProfile = async () => {
    throw Object.assign(new Error('temporary Firestore quota pressure'), { code: 'resource-exhausted' });
  };
  try {
    const restored = await AuthService.loginWithEmail(recoveryEmail, password);
    assert.equal(restored.firebaseUser.uid, uid);
    assert.equal(restored.user.id, uid);
    assert.equal(auth.currentUser?.uid, uid);
    assert.equal(restored.user.email, recoveryEmail);
  } finally {
    ProfileService.getOrCreateProfile = originalGetOrCreateProfile;
    await cleanUp();
  }
});

test('email signup upgrades an anonymous account without changing its Firebase UID or losing its profile', async () => {
  await signOut(auth);
  const anonymous = await signInAnonymously(auth);
  const originalUid = anonymous.user.uid;
  await ProfileService.getOrCreateProfile(anonymous.user);

  const upgradeEmail = `nexora-upgrade-${Date.now()}@example.test`;
  const originalUpdateProfile = ProfileService.updateProfile;
  ProfileService.updateProfile = async (_uid, updates) => ({
    name: updates.name,
    username: updates.username,
  });
  let upgraded;
  try {
    upgraded = await AuthService.registerWithEmail(
      upgradeEmail,
      password,
      'Upgraded NEXORA Member',
      'upgraded_member',
    );
  } finally {
    ProfileService.updateProfile = originalUpdateProfile;
  }

  assert.equal(upgraded.firebaseUser.uid, originalUid);
  assert.equal(upgraded.user.id, originalUid);
  assert.equal(upgraded.user.name, 'Upgraded NEXORA Member');
  const persisted = await ProfileService.getOrCreateProfile(upgraded.firebaseUser);
  assert.equal(persisted.email, upgradeEmail);
  assert.equal(persisted.name, 'NEXORA Member');
  await cleanUp();
});

test('rejects duplicate registration and invalid credentials without creating a second account', async () => {
  await signOut(auth);
  await assert.rejects(
    () => AuthService.registerWithEmail(email, password, 'Duplicate User', 'duplicate_user'),
    (error: { code?: string; message?: string }) => error.code === 'auth/email-already-in-use' && /unable to create an account/i.test(error.message || '')
  );

  await signOut(auth);
  await assert.rejects(
    () => AuthService.loginWithEmail(email, 'wrong-password'),
    (error: { code?: string; message?: string }) =>
      ['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password'].includes(error.code || '')
      && /incorrect/.test(error.message || '')
  );
});

test('password reset returns an enumeration-safe acknowledgement for unknown accounts', async () => {
  await signOut(auth);
  assert.equal(await AuthService.sendPasswordReset('missing-account@example.test'), true);
});

test('account deletion reauthentication rejects an incorrect current password before queuing', async () => {
  await AuthService.loginWithEmail(email, password);
  await assert.rejects(
    () => AuthService.reauthenticateForAccountDeletion('incorrect-password'),
    (error: { code?: string; message?: string }) =>
      ['auth/invalid-credential', 'auth/wrong-password'].includes(error.code || '')
      || /email or password/i.test(error.message || '')
  );
});


test('refuses to link a second email/password provider to the same Firebase account', async () => {
  await AuthService.loginWithEmail(email, password);
  await assert.rejects(
    () => AuthService.linkEmailAccount(email, password),
    /email and password sign-in method is already connected/i,
  );
});

test('password changes require the current Firebase credential and persist through a new sign-in', async () => {
  const updatedPassword = 'Nexora-Updated-Test-Password-43!';
  await AuthService.loginWithEmail(email, password);
  await assert.rejects(() => AuthService.updateAccountPassword('incorrect-password', updatedPassword));
  await AuthService.updateAccountPassword(password, updatedPassword);
  await signOut(auth);
  const restored = await AuthService.loginWithEmail(email, updatedPassword);
  assert.equal(restored.firebaseUser.email, email);
});


test('repairs a stale public profile projection during authenticated account restoration', async () => {
  const recoveryEmail = `nexora-public-projection-recovery-${Date.now()}@example.test`;
  const created = await AuthService.registerWithEmail(
    recoveryEmail,
    password,
    'Projection Recovery',
    `projection_${Date.now().toString().slice(-8)}`,
  );
  const uid = created.firebaseUser.uid;
  const publicProfileRef = doc(db, 'publicProfiles', uid);
  try {
    await updateDoc(publicProfileRef, { bio: 'stale public projection' });
    const restored = await ProfileService.getOrCreateProfile(created.firebaseUser);
    const projection = await getDoc(publicProfileRef);
    assert.equal(projection.exists(), true);
    assert.equal(projection.data()?.username, restored.username);
    assert.equal(projection.data()?.name, restored.name);
    assert.equal(projection.data()?.bio, restored.bio);
    assert.equal(projection.data()?.email, undefined, 'private email must not leak into the public projection');
  } finally {
    await cleanUp();
  }
});

test('profile media and creator details survive a fresh authenticated session', async () => {
  await cleanUp();
  const profileEmail = `nexora-profile-roundtrip-${Date.now()}@example.test`;
  const updatedUsername = `prof_${Date.now().toString().slice(-8)}`;
  try {
    const created = await AuthService.registerWithEmail(profileEmail, password, 'Profile Before Edit', `before_${Date.now().toString().slice(-8)}`);
    const uid = created.firebaseUser.uid;
    const profilePatch = {
      avatar: 'https://media.example.test/profile-avatar.webp',
      coverImage: 'https://media.example.test/profile-cover.jpg',
      bio: 'This profile must remain the same after signing in again.',
      website: 'https://example.test',
      pronouns: 'they/them',
      profileCategory: 'Digital Creator',
      creatorType: 'Video Creator',
      socialTwitter: 'https://x.com/nexora_member',
      socialInstagram: 'https://instagram.com/nexora_member',
      profileFrameId: 'frame-aurora',
      profileBadgeId: 'badge-regalia',
      pinnedMusicSong: 'Original Song',
      pinnedMusicArtist: 'NEXORA Creator',
      pinnedMusicUrl: 'https://example.test/music',
      pinnedPosts: ['post-roundtrip'],
    };
    await ProfileService.updateProfile(uid, profilePatch);

    const savedPrivate = await ProfileService.getProfile(uid);
    const savedPublic = await ProfileService.getPublicProfile(uid);
    assert.equal(savedPrivate?.coverImage, profilePatch.coverImage);
    assert.equal(savedPublic?.coverImage, profilePatch.coverImage);
    assert.equal(savedPublic?.bio, profilePatch.bio);

    await signOut(auth);
    const restored = await AuthService.loginWithEmail(profileEmail, password);
    assert.equal(restored.firebaseUser.uid, uid);

    const restoredPrivate = await ProfileService.getProfile(uid);
    const restoredPublic = await ProfileService.getPublicProfile(uid);
    for (const [field, value] of Object.entries(profilePatch)) {
      assert.deepEqual((restoredPrivate as any)?.[field], value, `private profile field ${field} must survive sign-in`);
      assert.deepEqual((restoredPublic as any)?.[field], value, `public profile field ${field} must stay synchronized`);
    }
  } finally {
    await cleanUp();
  }
});

after(async () => {
  await cleanUp();
});
