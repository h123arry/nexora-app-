import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { cleanupCircleAccountData } from '../src/circleAccountDeletion.js';

const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-nexora-circle-delete' }, 'circle-account-deletion-tests');
const db = getFirestore(app);
const deletedUid = 'circle-delete-member';
const otherUid = 'circle-delete-other';
const ownerUid = 'circle-delete-owner';

async function clearFixtures(): Promise<void> {
  await db.recursiveDelete(db.collection('chats').doc('circle-delete-chat'));
  for (const id of ['circle-delete-member-a', 'circle-delete-member-b', 'circle-delete-owner-a']) {
    await db.recursiveDelete(db.collection('communities').doc(id));
  }
  const invites = await db.collection('communityInvites').where('communityId', 'in', [
    'circle-delete-member-a', 'circle-delete-member-b', 'circle-delete-owner-a',
  ]).get();
  for (const invite of invites.docs) await invite.ref.delete();
  const createdInvites = await db.collection('communityInvites').where('createdBy', 'in', [
    deletedUid, ownerUid,
  ]).get();
  for (const invite of createdInvites.docs) await invite.ref.delete();
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Circle account deletion tests require the Firestore Emulator.');
  await clearFixtures();
});

after(async () => {
  await clearFixtures();
  await deleteApp(app);
});

describe('Circle account deletion cleanup', () => {
  it('removes member state across Circles while preserving other members and anonymizing moderation history', async () => {
    const circle = db.collection('communities').doc('circle-delete-member-a');
    await circle.set({
      ownerId: ownerUid,
      creatorId: deletedUid,
      pinnedPosts: ['post-owned', 'post-other'],
      admins: [deletedUid, otherUid],
      moderators: [deletedUid],
      bannedUsers: [deletedUid],
      mutedUsers: [deletedUid],
      pendingMembers: [deletedUid, otherUid],
    });
    await circle.collection('members').doc(deletedUid).set({ userId: deletedUid, role: 'admin', status: 'active' });
    await circle.collection('members').doc(otherUid).set({ userId: otherUid, role: 'member', status: 'active' });
    await circle.collection('mutes').doc(deletedUid).set({ userId: deletedUid, mutedBy: otherUid, reason: 'target mute' });
    await circle.collection('mutes').doc(otherUid).set({ userId: otherUid, mutedBy: deletedUid, reason: 'moderator note' });
    await circle.collection('bans').doc(deletedUid).set({ userId: deletedUid, bannedBy: otherUid, reason: 'target ban' });
    await circle.collection('bans').doc(otherUid).set({ userId: otherUid, bannedBy: deletedUid, reason: 'moderator note' });

    const event = circle.collection('events').doc('event-kept');
    await event.set({ createdBy: otherUid, attendeeCount: 2, status: 'scheduled' });
    await event.collection('rsvps').doc(deletedUid).set({ userId: deletedUid, attending: true });
    await event.collection('rsvps').doc(otherUid).set({ userId: otherUid, attending: true });
    const ownedEvent = circle.collection('events').doc('event-owned');
    await ownedEvent.set({ createdBy: deletedUid, attendeeCount: 1 });
    await ownedEvent.collection('rsvps').doc(otherUid).set({ userId: otherUid, attending: true });

    const poll = circle.collection('polls').doc('poll-kept');
    await poll.set({ createdBy: otherUid, options: [{ id: 'option-a', text: 'A', votes: 2 }] });
    await poll.collection('votes').doc(deletedUid).set({ userId: deletedUid, optionId: 'option-a' });
    await poll.collection('votes').doc(otherUid).set({ userId: otherUid, optionId: 'option-a' });
    const ownedPoll = circle.collection('polls').doc('poll-owned');
    await ownedPoll.set({ createdBy: deletedUid, options: [{ id: 'option-b', text: 'B', votes: 1 }] });
    await ownedPoll.collection('votes').doc(otherUid).set({ userId: otherUid, optionId: 'option-b' });

    const ownedPost = circle.collection('posts').doc('post-owned');
    await ownedPost.set({ authorId: deletedUid, content: 'remove' });
    await ownedPost.collection('comments').doc('nested-comment').set({ authorId: otherUid, body: 'nested data must not orphan' });
    await circle.collection('posts').doc('post-other').set({ authorId: otherUid, content: 'preserve' });
    const ownedMessage = circle.collection('messages').doc('message-owned');
    await ownedMessage.set({ senderId: deletedUid, content: 'remove' });
    await ownedMessage.collection('reactions').doc(otherUid).set({ userId: otherUid, reaction: 'like' });
    await circle.collection('messages').doc('message-other').set({ senderId: otherUid, content: 'preserve' });
    await circle.collection('announcements').doc('announcement-owned').set({ createdBy: deletedUid, body: 'remove' });
    await circle.collection('reports').doc('report-by-deleted').set({ reporterUid: deletedUid, targetId: otherUid, reason: 'remove reporter data' });
    await circle.collection('reports').doc('report-reviewed-by-deleted').set({ reporterUid: otherUid, reviewedBy: deletedUid, reviewReason: 'private note', reason: 'private report note' });
    await circle.collection('reports').doc('report-target-deleted').set({ reporterUid: otherUid, targetType: 'member', targetId: deletedUid, reason: 'private target note' });
    await circle.collection('auditEvents').doc('audit-deleted-actor').set({ actorUid: deletedUid, targetUid: otherUid, action: 'member_muted', reason: 'private moderation note' });
    await circle.collection('auditEvents').doc('audit-deleted-target').set({ actorUid: otherUid, targetUid: deletedUid, action: 'member_banned' });

    const secondCircle = db.collection('communities').doc('circle-delete-member-b');
    await secondCircle.set({ ownerId: ownerUid, admins: [deletedUid], moderators: [], bannedUsers: [], mutedUsers: [], pendingMembers: [] });
    await secondCircle.collection('members').doc(deletedUid).set({ userId: deletedUid, role: 'member', status: 'active' });
    await secondCircle.collection('mutes').doc(deletedUid).set({ userId: deletedUid, mutedBy: otherUid });
    await db.collection('chats').doc('circle-delete-chat').collection('members').doc(deletedUid).set({ userId: deletedUid, role: 'member' });

    await db.collection('communityInvites').doc('invite-created-by-deleted').set({
      communityId: circle.id, createdBy: deletedUid, useCount: 0,
    });
    await db.collection('communityInvites').doc('invite-created-by-other').set({
      communityId: circle.id, createdBy: otherUid, useCount: 0,
    });
    await db.collection('communityInvites').doc('invite-revoked-by-deleted').set({
      communityId: circle.id, createdBy: otherUid, revokedBy: deletedUid, revokedAt: new Date(),
    });

    await cleanupCircleAccountData(db, deletedUid);

    const updatedCircle = await circle.get();
    assert.equal(updatedCircle.get('creatorId'), undefined);
    assert.deepEqual(updatedCircle.get('pinnedPosts'), ['post-other']);
    assert.deepEqual(updatedCircle.get('admins'), [otherUid]);
    assert.deepEqual(updatedCircle.get('moderators'), []);
    assert.deepEqual(updatedCircle.get('bannedUsers'), []);
    assert.deepEqual(updatedCircle.get('mutedUsers'), []);
    assert.deepEqual(updatedCircle.get('pendingMembers'), [otherUid]);
    assert.equal((await circle.collection('members').doc(deletedUid).get()).exists, false);
    assert.equal((await circle.collection('members').doc(otherUid).get()).exists, true);
    assert.equal((await circle.collection('mutes').doc(deletedUid).get()).exists, false);
    assert.equal((await circle.collection('bans').doc(deletedUid).get()).exists, false);
    const retainedMute = await circle.collection('mutes').doc(otherUid).get();
    assert.equal(retainedMute.get('mutedBy'), undefined);
    assert.equal(retainedMute.get('accountDeleted'), true);
    const retainedBan = await circle.collection('bans').doc(otherUid).get();
    assert.equal(retainedBan.get('bannedBy'), undefined);
    assert.equal(retainedBan.get('accountDeleted'), true);

    assert.equal((await event.collection('rsvps').doc(deletedUid).get()).exists, false);
    assert.equal((await event.collection('rsvps').doc(otherUid).get()).exists, true);
    assert.equal((await event.get()).get('attendeeCount'), 1);
    assert.equal((await ownedEvent.get()).exists, false);
    assert.equal((await ownedEvent.collection('rsvps').get()).size, 0);
    assert.equal((await poll.collection('votes').doc(deletedUid).get()).exists, false);
    assert.equal((await poll.collection('votes').doc(otherUid).get()).exists, true);
    assert.equal((await poll.get()).get('options')[0].votes, 1);
    assert.equal((await ownedPoll.get()).exists, false);
    assert.equal((await ownedPoll.collection('votes').get()).size, 0);

    assert.equal((await circle.collection('posts').doc('post-owned').get()).exists, false);
    assert.equal((await ownedPost.collection('comments').doc('nested-comment').get()).exists, false);
    assert.equal((await circle.collection('posts').doc('post-other').get()).exists, true);
    assert.equal((await circle.collection('messages').doc('message-owned').get()).exists, false);
    assert.equal((await ownedMessage.collection('reactions').doc(otherUid).get()).exists, false);
    assert.equal((await circle.collection('messages').doc('message-other').get()).exists, true);
    assert.equal((await circle.collection('announcements').doc('announcement-owned').get()).exists, false);
    assert.equal((await circle.collection('reports').doc('report-by-deleted').get()).exists, false);
    const reviewedReport = await circle.collection('reports').doc('report-reviewed-by-deleted').get();
    assert.equal(reviewedReport.get('reviewedBy'), undefined);
    assert.equal(reviewedReport.get('reviewReason'), undefined);
    assert.equal(reviewedReport.get('reason'), undefined);
    assert.equal(reviewedReport.get('accountDeleted'), true);
    const targetReport = await circle.collection('reports').doc('report-target-deleted').get();
    assert.equal(targetReport.get('targetId'), undefined);
    assert.equal(targetReport.get('accountDeleted'), true);
    const actorAudit = await circle.collection('auditEvents').doc('audit-deleted-actor').get();
    assert.equal(actorAudit.get('actorUid'), undefined);
    assert.equal(actorAudit.get('reason'), undefined);
    assert.equal(actorAudit.get('targetUid'), otherUid);
    const targetAudit = await circle.collection('auditEvents').doc('audit-deleted-target').get();
    assert.equal(targetAudit.get('targetUid'), undefined);
    assert.equal(targetAudit.get('actorUid'), otherUid);

    assert.equal((await secondCircle.collection('members').doc(deletedUid).get()).exists, false);
    assert.equal((await secondCircle.collection('mutes').doc(deletedUid).get()).exists, false);
    assert.equal((await db.collection('chats').doc('circle-delete-chat').collection('members').doc(deletedUid).get()).exists, true);
    assert.deepEqual((await secondCircle.get()).get('admins'), []);
    assert.equal((await db.collection('communityInvites').doc('invite-created-by-deleted').get()).exists, false);
    assert.equal((await db.collection('communityInvites').doc('invite-created-by-other').get()).exists, true);
    const revokedInvite = await db.collection('communityInvites').doc('invite-revoked-by-deleted').get();
    assert.equal(revokedInvite.exists, true);
    assert.equal(revokedInvite.get('revokedBy'), undefined);
    assert.equal(revokedInvite.get('accountDeleted'), true);
  });

  it('recursively removes an owned Circle, its nested records, and invitations', async () => {
    const circle = db.collection('communities').doc('circle-delete-owner-a');
    await circle.set({ ownerId: ownerUid, admins: [otherUid] });
    await circle.collection('members').doc(otherUid).set({ userId: otherUid, role: 'admin' });
    await circle.collection('events').doc('owner-event').set({ createdBy: otherUid });
    await circle.collection('events').doc('owner-event').collection('rsvps').doc(otherUid).set({ userId: otherUid });
    await circle.collection('auditEvents').doc('owner-audit').set({ actorUid: otherUid });
    await db.collection('communityInvites').doc('owner-circle-invite').set({
      communityId: circle.id, createdBy: otherUid, useCount: 0,
    });

    await cleanupCircleAccountData(db, ownerUid);

    assert.equal((await circle.get()).exists, false);
    assert.equal((await circle.collection('members').doc(otherUid).get()).exists, false);
    assert.equal((await circle.collection('events').doc('owner-event').collection('rsvps').doc(otherUid).get()).exists, false);
    assert.equal((await db.collection('communityInvites').doc('owner-circle-invite').get()).exists, false);
  });
});
