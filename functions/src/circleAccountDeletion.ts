import { FieldPath, FieldValue, type Firestore, type Query, type QueryDocumentSnapshot } from 'firebase-admin/firestore';

const PAGE_SIZE = 200;

async function deleteMatching(db: Firestore, query: Query, onBatch?: () => Promise<void>): Promise<number> {
  let deleted = 0;
  while (true) {
    const rows = await query.limit(PAGE_SIZE).get();
    if (rows.empty) return deleted;
    const batch = db.batch();
    rows.docs.forEach(row => batch.delete(row.ref));
    await batch.commit();
    deleted += rows.size;
    await onBatch?.();
    if (rows.size < PAGE_SIZE) return deleted;
  }
}

async function recursiveDeleteWithHeartbeat(
  db: Firestore,
  ref: FirebaseFirestore.DocumentReference,
  onBatch?: () => Promise<void>,
): Promise<number> {
  const writer = db.bulkWriter();
  let deleted = 0;
  let heartbeat = Promise.resolve();
  writer.onWriteResult(() => {
    deleted += 1;
    if (onBatch && deleted % PAGE_SIZE === 0) heartbeat = heartbeat.then(onBatch);
  });
  try {
    await db.recursiveDelete(ref, writer);
    await writer.close();
    await heartbeat;
    return deleted;
  } catch (error) {
    await writer.close().catch(() => undefined);
    await heartbeat.catch(() => undefined);
    throw error;
  }
}

async function deleteMatchingRecursively(
  db: Firestore,
  query: Query,
  onBatch?: () => Promise<void>,
  parentArrayField?: string,
): Promise<number> {
  let deleted = 0;
  let lastHeartbeat = 0;
  while (true) {
    const rows = await query.limit(PAGE_SIZE).get();
    if (rows.empty) return deleted;
    if (parentArrayField) {
      const parentRef = rows.docs[0].ref.parent.parent;
      const parent = parentRef ? await parentRef.get() : null;
      const parentValues = parent?.get(parentArrayField);
      const ids = rows.docs.map(row => row.id);
      const staleIds = Array.isArray(parentValues) ? ids.filter(id => parentValues.includes(id)) : [];
      if (staleIds.length && parentRef) {
        await parentRef.update({ [parentArrayField]: FieldValue.arrayRemove(...staleIds) });
      }
    }
    for (const row of rows.docs) {
      deleted += await recursiveDeleteWithHeartbeat(db, row.ref, onBatch);
      if (onBatch && deleted - lastHeartbeat >= PAGE_SIZE) {
        await onBatch();
        lastHeartbeat = deleted;
      }
    }
    if (rows.size < PAGE_SIZE) return deleted;
  }
}

async function redactMatching(
  db: Firestore,
  query: Query,
  field: string,
  onBatch?: () => Promise<void>,
): Promise<number> {
  let changed = 0;
  while (true) {
    const rows = await query.limit(PAGE_SIZE).get();
    if (rows.empty) return changed;
    const batch = db.batch();
    rows.docs.forEach(row => batch.update(row.ref, {
      [field]: FieldValue.delete(),
      accountDeleted: true,
      reason: FieldValue.delete(),
      reviewReason: FieldValue.delete(),
    }));
    await batch.commit();
    changed += rows.size;
    await onBatch?.();
    if (rows.size < PAGE_SIZE) return changed;
  }
}

async function cleanCircleEvents(
  db: Firestore,
  communityRef: FirebaseFirestore.DocumentReference,
  userId: string,
  onBatch?: () => Promise<void>,
): Promise<number> {
  let changed = 0;
  let cursor: QueryDocumentSnapshot | undefined;
  while (true) {
    let query = communityRef.collection('events').orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const events = await query.get();
    if (events.empty) break;

    for (const event of events.docs) {
      if (event.get('createdBy') === userId) {
        changed += await recursiveDeleteWithHeartbeat(db, event.ref, onBatch);
        continue;
      }
      const rsvpRef = event.ref.collection('rsvps').doc(userId);
      const removedRsvp = await db.runTransaction(async transaction => {
        const [currentEvent, rsvp] = await Promise.all([
          transaction.get(event.ref),
          transaction.get(rsvpRef),
        ]);
        if (!rsvp.exists) return false;
        transaction.delete(rsvpRef);
        if (currentEvent.exists) {
          const count = Math.max(0, Number(currentEvent.get('attendeeCount')) || 0);
          transaction.update(event.ref, { attendeeCount: Math.max(0, count - 1) });
        }
        return true;
      });
      if (removedRsvp) changed += 1;
    }
    cursor = events.docs[events.docs.length - 1];
    await onBatch?.();
    if (events.size < PAGE_SIZE) break;
  }
  return changed;
}

async function cleanCirclePolls(
  db: Firestore,
  communityRef: FirebaseFirestore.DocumentReference,
  userId: string,
  onBatch?: () => Promise<void>,
): Promise<number> {
  let changed = 0;
  let cursor: QueryDocumentSnapshot | undefined;
  while (true) {
    let query = communityRef.collection('polls').orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const polls = await query.get();
    if (polls.empty) break;

    for (const poll of polls.docs) {
      if (poll.get('createdBy') === userId) {
        changed += await recursiveDeleteWithHeartbeat(db, poll.ref, onBatch);
        continue;
      }
      const voteRef = poll.ref.collection('votes').doc(userId);
      const removedVote = await db.runTransaction(async transaction => {
        const [currentPoll, vote] = await Promise.all([
          transaction.get(poll.ref),
          transaction.get(voteRef),
        ]);
        if (!vote.exists) return false;
        const optionId = String(vote.get('optionId') || '');
        const options = currentPoll.get('options');
        transaction.delete(voteRef);
        if (currentPoll.exists && Array.isArray(options)) {
          transaction.update(poll.ref, {
            options: options.map((option: Record<string, unknown>) => option.id === optionId
              ? { ...option, votes: Math.max(0, (Number(option.votes) || 0) - 1) }
              : option),
          });
        }
        return true;
      });
      if (removedVote) changed += 1;
    }
    cursor = polls.docs[polls.docs.length - 1];
    await onBatch?.();
    if (polls.size < PAGE_SIZE) break;
  }
  return changed;
}

function isCircleSubcollectionRecord(ref: FirebaseFirestore.DocumentReference, collection: string): boolean {
  const segments = ref.path.split('/');
  return segments.length === 4 && segments[0] === 'communities' && segments[2] === collection;
}

async function deleteCircleCollectionGroup(
  db: Firestore,
  collection: 'members' | 'mutes' | 'bans',
  field: string,
  userId: string,
  onBatch?: () => Promise<void>,
): Promise<number> {
  const baseQuery = db.collectionGroup(collection).where(field, '==', userId);
  let cursor: QueryDocumentSnapshot | undefined;
  let deleted = 0;
  while (true) {
    let query = baseQuery.limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const rows = await query.get();
    if (rows.empty) return deleted;
    for (const row of rows.docs) {
      if (!isCircleSubcollectionRecord(row.ref, collection)) continue;
      deleted += await recursiveDeleteWithHeartbeat(db, row.ref, onBatch);
    }
    cursor = rows.docs[rows.docs.length - 1];
    await onBatch?.();
    if (rows.size < PAGE_SIZE) return deleted;
  }
}

async function cleanupCircleInvites(
  db: Firestore,
  userId: string,
  communityIds: string[],
  onBatch?: () => Promise<void>,
): Promise<number> {
  let deleted = await deleteMatching(db, db.collection('communityInvites').where('createdBy', '==', userId), onBatch);
  deleted += await redactMatching(db, db.collection('communityInvites').where('revokedBy', '==', userId), 'revokedBy', onBatch);
  for (let offset = 0; offset < communityIds.length; offset += 30) {
    const ids = communityIds.slice(offset, offset + 30);
    deleted += await deleteMatching(db, db.collection('communityInvites').where('communityId', 'in', ids), onBatch);
  }
  return deleted;
}

/**
 * Removes a deleted account from every Circle without disturbing other members.
 * Owner deletion recursively removes the Circle and all nested records; member
 * deletion removes membership, moderation, RSVP and vote state, deletes the
 * account's own Circle content, and anonymizes retained moderation history.
 */
export async function cleanupCircleAccountData(
  db: Firestore,
  userId: string,
  onBatch?: () => Promise<void>,
): Promise<number> {
  if (!userId || userId.includes('/') || userId.includes('\\')) {
    throw new Error('A valid account ID is required for Circle cleanup.');
  }

  let changed = 0;
  // Collection-group scans cover every Circle and remain bounded even as the network grows.
  changed += await deleteCircleCollectionGroup(db, 'members', 'userId', userId, onBatch);
  changed += await deleteCircleCollectionGroup(db, 'mutes', 'userId', userId, onBatch);
  changed += await deleteCircleCollectionGroup(db, 'bans', 'userId', userId, onBatch);
  const ownerCommunityIds: string[] = [];
  let cursor: QueryDocumentSnapshot | undefined;

  while (true) {
    let query = db.collection('communities').orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const communities = await query.get();
    if (communities.empty) break;

    for (const community of communities.docs) {
      const communityRef = community.ref;
      if (community.get('ownerId') === userId) {
        ownerCommunityIds.push(community.id);
        changed += await recursiveDeleteWithHeartbeat(db, communityRef, onBatch);
        await onBatch?.();
        continue;
      }

      const memberRef = communityRef.collection('members').doc(userId);
      const muteRef = communityRef.collection('mutes').doc(userId);
      const banRef = communityRef.collection('bans').doc(userId);
      const [member, mute, ban] = await Promise.all([memberRef.get(), muteRef.get(), banRef.get()]);
      if (member.exists) changed += await recursiveDeleteWithHeartbeat(db, memberRef, onBatch);
      if (mute.exists) changed += await recursiveDeleteWithHeartbeat(db, muteRef, onBatch);
      if (ban.exists) changed += await recursiveDeleteWithHeartbeat(db, banRef, onBatch);

      const arrayFields = ['admins', 'moderators', 'bannedUsers', 'mutedUsers', 'pendingMembers'];
      const updates: Record<string, unknown> = {};
      for (const field of arrayFields) {
        const value = community.get(field);
        if (Array.isArray(value) && value.includes(userId)) updates[field] = FieldValue.arrayRemove(userId);
      }
      if (community.get('creatorId') === userId) updates.creatorId = FieldValue.delete();
      if (Object.keys(updates).length) {
        await communityRef.update(updates);
        changed += 1;
        await onBatch?.();
      }

      changed += await cleanCircleEvents(db, communityRef, userId, onBatch);
      changed += await cleanCirclePolls(db, communityRef, userId, onBatch);

      for (const [collection, field] of [
        ['posts', 'authorId'],
        ['messages', 'senderId'],
        ['announcements', 'createdBy'],
      ] as const) {
        changed += await deleteMatchingRecursively(
          db,
          communityRef.collection(collection).where(field, '==', userId),
          onBatch,
          collection === 'posts' ? 'pinnedPosts' : undefined,
        );
      }

      changed += await deleteMatching(db, communityRef.collection('reports').where('reporterUid', '==', userId), onBatch);
      for (const field of ['reviewedBy', 'targetId'] as const) {
        changed += await redactMatching(db, communityRef.collection('reports').where(field, '==', userId), field, onBatch);
      }

      for (const [collection, field] of [['mutes', 'mutedBy'], ['bans', 'bannedBy']] as const) {
        changed += await redactMatching(db, communityRef.collection(collection).where(field, '==', userId), field, onBatch);
      }
      for (const field of ['actorUid', 'targetUid', 'mutedBy', 'bannedBy', 'reviewedBy', 'previousOwnerId', 'newOwnerId'] as const) {
        changed += await redactMatching(db, communityRef.collection('auditEvents').where(field, '==', userId), field, onBatch);
      }
      await onBatch?.();
    }

    cursor = communities.docs[communities.docs.length - 1];
    if (communities.size < PAGE_SIZE) break;
  }

  changed += await cleanupCircleInvites(db, userId, ownerCommunityIds, onBatch);
  return changed;
}
