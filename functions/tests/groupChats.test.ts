import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createGroupChat } from '../src/groupChats.js';

const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-nexora-engagement' }, 'group-chat-tests');
const db = getFirestore(app);
const owner = db.collection('users').doc('group-owner');
const members = ['group-member-a', 'group-member-b', 'group-member-c'];

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Group chat tests require the Firestore Emulator.');
  await db.collection('mediaAssets').doc('group-photo-test').delete();
  await db.recursiveDelete(owner);
  await db.recursiveDelete(db.collection('users').doc('group-rate-owner'));
  await db.collection('groupChatRateLimits').doc('group-owner').delete();
  await db.collection('groupChatRateLimits').doc('group-rate-owner').delete();
  await Promise.all(members.map(id => db.recursiveDelete(db.collection('users').doc(id))));
  await owner.set({ id: 'group-owner', name: 'Group Owner', username: 'group_owner', avatar: '' });
  await db.collection('mediaAssets').doc('group-photo-test').set({ ownerId: 'group-owner', storagePath: 'users/group-owner/media/group-photo-test', purpose: 'group-photo', contentType: 'image/jpeg' });
  for (const id of members) {
    await db.collection('users').doc(id).set({ id, name: id, username: id });
    await db.collection('users').doc(id).collection('settings').doc('preferences').set({
      privacy: { allowDms: true }, messaging: { blockedUserIds: [] },
    });
  }
});

after(async () => {
  const chats = await db.collection('chats').where('ownerId', 'in', ['group-owner', 'group-rate-owner']).get();
  for (const chat of chats.docs) {
    await db.recursiveDelete(chat.ref);
    await Promise.all(members.map(id => db.collection('users').doc(id).collection('notifications').doc('group_' + chat.id).delete()));
  }
  await db.recursiveDelete(owner);
  await Promise.all(members.map(id => db.recursiveDelete(db.collection('users').doc(id))));
  await deleteApp(app);
});

describe('trusted group conversations', () => {
  it('creates a server-owned group with validated members and invitation notifications', async () => {
    const result = await createGroupChat(db, 'group-owner', 'NEXORA Builders', 'A real group space.', members.slice(0, 2), 'https://firebasestorage.googleapis.com/v0/b/demo/o/users%2Fgroup-owner%2Fmedia%2Fgroup-photo-test?alt=media&token=group-photo-token');
    const chat = await db.collection('chats').doc(result.chatId).get();
    assert.equal(result.participantCount, 3);
    assert.equal(chat.get('isGroup'), true);
    assert.equal(chat.get('ownerId'), 'group-owner');
    assert.equal(chat.get('groupPhotoUrl'), 'https://firebasestorage.googleapis.com/v0/b/demo/o/group.jpg?alt=media');
    assert.equal(chat.get('partnerAvatar'), 'https://firebasestorage.googleapis.com/v0/b/demo/o/group.jpg?alt=media');
    assert.deepEqual(chat.get('participants'), ['group-owner']);
    for (const [memberId, role] of [['group-owner', 'owner'], ...members.slice(0, 2).map(id => [id, 'member'])] as Array<[string, string]>) {
      const membership = await db.collection('chats').doc(result.chatId).collection('members').doc(memberId).get();
      const inboxIndex = await db.collection('users').doc(memberId).collection('groupMemberships').doc(result.chatId).get();
      assert.equal(membership.get('role'), role);
      assert.equal(inboxIndex.get('role'), role);
      assert.equal(inboxIndex.get('chatId'), result.chatId);
    }
    const notification = await db.collection('users').doc(members[0]).collection('notifications').doc('group_' + result.chatId).get();
    assert.equal(notification.get('targetId'), result.chatId);
    assert.equal(notification.get('isRead'), false);
  });

  it('rejects duplicate members and invalid group sizes', async () => {
    await assert.rejects(createGroupChat(db, 'group-owner', 'Builders', '', [members[0], members[0]]), /valid, unique/);
    await assert.rejects(createGroupChat(db, 'group-owner', 'A', '', members.slice(0, 2)), /needs a name/);
    await assert.rejects(createGroupChat(db, 'group-owner', 'Builders', '', [members[0]]), /needs a name/);
  });

  it('rate-limits group creation per owner', async () => {
    await db.collection('users').doc('group-rate-owner').set({ id: 'group-rate-owner', name: 'Rate Owner', username: 'rate_owner' });
    for (let index = 0; index < 5; index += 1) {
      await createGroupChat(db, 'group-rate-owner', 'Rate Group ' + index, '', members.slice(0, 2));
    }
    await assert.rejects(
      createGroupChat(db, 'group-rate-owner', 'Rate Group 6', '', members.slice(0, 2)),
      /Too many groups/,
    );
  });

  it('respects blocks and recipient message privacy before adding members', async () => {
    await db.collection('users').doc(members[0]).collection('settings').doc('preferences').set({
      privacy: { allowDms: false }, messaging: { blockedUserIds: [] },
    });
    await assert.rejects(createGroupChat(db, 'group-owner', 'Private group', '', members.slice(0, 2)), /does not accept/);
    await db.collection('users').doc(members[0]).collection('settings').doc('preferences').set({
      privacy: { allowDms: true }, messaging: { blockedUserIds: ['group-owner'] },
    });
    await assert.rejects(createGroupChat(db, 'group-owner', 'Private group', '', members.slice(0, 2)), /privacy restriction/);
  });
});
