import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { searchPublicDirectory } from '../src/directorySearch.js';

const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-nexora-engagement' }, 'directory-search-tests');
const db = getFirestore(app);

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Directory search tests require the Firestore Emulator.');
  await Promise.all([
    ...['viewer', 'public-person', 'private-person', 'blocked-person', 'private-account-person', 'blocks-viewer-person', 'status-restricted-person', 'legacy-flag-cleared', 'legacy-flag-blocked'].map(id => db.doc('users/' + id).delete().catch(() => undefined)),
    db.doc('verifiedIdentities/public-person').delete().catch(() => undefined),
    db.doc('accountStatus/legacy-flag-cleared').delete().catch(() => undefined),
    db.doc('accountStatus/legacy-flag-blocked').delete().catch(() => undefined),
  ]);
  await db.doc('users/viewer').set({ id: 'viewer', username: 'viewer' });
  await db.doc('users/public-person').set({ id: 'public-person', username: 'nexora_public', name: 'Public Person', isVerified: false });
  await db.doc('verifiedIdentities/public-person').set({ userId: 'public-person', status: 'verified', identityType: 'creator' });
  await db.doc('users/private-person').set({ id: 'private-person', username: 'nexora_private', name: 'Private Person' });
  await db.doc('users/blocked-person').set({ id: 'blocked-person', username: 'nexora_blocked', name: 'Blocked Person' });
  await db.doc('users/private-account-person').set({ id: 'private-account-person', username: 'nexora_private_account', name: 'Private Account Person' });
  await db.doc('users/blocks-viewer-person').set({ id: 'blocks-viewer-person', username: 'nexora_blocks_viewer', name: 'Blocks Viewer Person' });
  await db.doc('users/status-restricted-person').set({ id: 'status-restricted-person', username: 'nexora_status_restricted', name: 'Status Restricted Person' });
  await db.doc('users/legacy-flag-cleared').set({ id: 'legacy-flag-cleared', username: 'cleared_status_nexora', name: 'Cleared Status', isSuspended: true });
  await db.doc('accountStatus/legacy-flag-cleared').set({ suspended: false });
  await db.doc('users/legacy-flag-blocked').set({ id: 'legacy-flag-blocked', username: 'legacyblocked_nexora', name: 'Legacy Blocked', isBanned: true });
  await db.doc('accountStatus/status-restricted-person').set({ suspended: true, expiresAt: new Date(Date.now() + 60_000) });
  await db.doc('users/private-person/settings/preferences').set({ privacy: { isPrivate: true } });
  await db.doc('users/private-account-person/settings/preferences').set({ privacy: { isPrivateAccount: true } });
  await db.doc('users/blocks-viewer-person/settings/preferences').set({ feed: { blockedCreatorIds: ['viewer'] } });
  await db.doc('users/blocked-person/settings/preferences').set({ privacy: { blockedUserIds: ['viewer'] } });
  // A block-heavy prefix must not crowd eligible accounts out of the result cap.
  for (let index = 0; index < 8; index += 1) {
    const id = 'blocked-prefix-' + index;
    await db.doc('users/' + id).set({ id, username: 'nexora_0' + index + '_blocked' });
    await db.doc('users/' + id + '/settings/preferences').set({ privacy: { blockedUserIds: ['viewer'] } });
  }
  await db.doc('users/visible-late').set({ id: 'visible-late', username: 'nexora_zz_visible', name: 'Visible Late', isVerified: true });
  await db.doc('pages/nexora-business').set({ id: 'nexora-business', username: 'nexora_business', name: 'Nexora Business', category: 'Business' });
  await db.doc('pages/nexora-private-business').set({ id: 'nexora-private-business', username: 'nexora_private_business', name: 'Nexora Private Business', category: 'Business', isPrivate: true });
  for (let index = 0; index < 8; index += 1) {
    const id = 'nexora-business-' + index;
    await db.doc('pages/' + id).set({ id, username: 'nexora_business_' + index, name: 'Nexora Business ' + index, category: 'Business' });
  }
  await db.doc('communities/nexora-circle').set({ id: 'nexora-circle', name: 'Nexora Circle', type: 'public', bannedUsers: [] });
  await db.doc('communities/nexora-private-circle').set({ id: 'nexora-private-circle', name: 'Nexora Private Circle', type: 'public', isPrivate: true, bannedUsers: [] });
});

after(async () => {
  for (const path of ['users/viewer','users/public-person','users/private-person','users/blocked-person','users/private-account-person','users/blocks-viewer-person','users/status-restricted-person','users/visible-late','users/legacy-flag-cleared','users/legacy-flag-blocked','accountStatus/legacy-flag-cleared','accountStatus/legacy-flag-blocked','verifiedIdentities/public-person','pages/nexora-business','pages/nexora-private-business','communities/nexora-circle','communities/nexora-private-circle']) await db.doc(path).delete().catch(() => undefined);
  for (let index = 0; index < 8; index += 1) await db.doc('pages/nexora-business-' + index).delete().catch(() => undefined);
  for (let index = 0; index < 8; index += 1) {
    const id = 'blocked-prefix-' + index;
    await db.recursiveDelete(db.doc('users/' + id));
  }
  await db.doc('accountStatus/status-restricted-person').delete().catch(() => undefined);
  await deleteApp(app);
});

describe('server-backed directory search', () => {
  it('returns public people, Pages and public Circles while excluding private and blocking accounts', async () => {
    const firstPage = await searchPublicDirectory(db, 'viewer', 'nexora');
    assert.equal(firstPage.pages.length, 8);
    assert.ok(firstPage.pages.some(item => item.id === 'nexora-business'));
    assert.equal(firstPage.circles[0]?.id, 'nexora-circle');
    assert.ok(!firstPage.circles.some(item => item.id === 'nexora-private-circle'));
    assert.ok(![...firstPage.pages, ...(await searchPublicDirectory(db, 'viewer', 'nexora', firstPage.nextCursor)).pages].some(item => item.id === 'nexora-private-business'));
    assert.ok(firstPage.nextCursor, 'Full query pages should provide a continuation cursor');
    const secondPage = await searchPublicDirectory(db, 'viewer', 'nexora', firstPage.nextCursor);
    assert.deepEqual(secondPage.people.map(item => item.id), ['public-person', 'visible-late']);
    assert.equal(secondPage.people.find(item => item.id === 'public-person')?.isVerified, true, 'approved identity records grant the public badge');
    assert.equal(secondPage.people.find(item => item.id === 'visible-late')?.isVerified, false, 'legacy contact-verification flags never grant a public identity badge');
    const handleSearch = await searchPublicDirectory(db, 'viewer', '@nexora_public');
    assert.deepEqual(handleSearch.people.map(item => item.id), ['public-person']);
    assert.ok(![...firstPage.people, ...secondPage.people].some(item => ['private-account-person', 'blocks-viewer-person', 'status-restricted-person'].includes(item.id)));
    assert.equal(secondPage.pages.length, 1);
    assert.equal(secondPage.nextCursor, null);
  });
  it('treats accountStatus as authoritative over stale profile restriction flags', async () => {
    const cleared = await searchPublicDirectory(db, 'viewer', 'cleared');
    assert.deepEqual(cleared.people.map(item => item.id), ['legacy-flag-cleared']);
    const legacyBlocked = await searchPublicDirectory(db, 'viewer', 'legacyblocked');
    assert.deepEqual(legacyBlocked.people, []);
  });
  it('requires a bounded query and authenticated viewer', async () => {
    await assert.rejects(searchPublicDirectory(db, '', 'nexora'), /Sign in/);
    await assert.rejects(searchPublicDirectory(db, 'viewer', 'x'), /between 2 and 40/);
  });
  it('rejects stale or malformed continuation cursors', async () => {
    await assert.rejects(searchPublicDirectory(db, 'viewer', 'nexora', 'not-a-cursor'), /cursor is invalid/);
    const first = await searchPublicDirectory(db, 'viewer', 'nexora');
    await assert.rejects(searchPublicDirectory(db, 'viewer', 'different-term', first.nextCursor), /cursor is invalid/);
  });
  it('finds public people by display-name prefix as well as username', async () => {
    const result = await searchPublicDirectory(db, 'viewer', 'Public');
    assert.deepEqual(result.people.map(item => item.id), ['public-person']);
  });

});
