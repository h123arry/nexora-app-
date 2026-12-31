import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';
import { doc, setDoc, Timestamp } from 'firebase/firestore';

const projectId = 'demo-nexora-storage-rules';
let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
    storage: { rules: await readFile(new URL('../storage.rules', import.meta.url), 'utf8') }
  });
});
after(async () => env?.cleanup());
const ctx = (uid) => env.authenticatedContext(uid);
const ctxWithAuthTime = (uid, authTime) => env.authenticatedContext(uid, { auth_time: authTime });
const audio = () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' });

describe('Firebase Storage authorization regression tests', () => {
  it('blocks Storage access for ID tokens issued before the account session cutoff', async () => {
    const cutoffSeconds = Math.ceil(Date.now() / 1000);
    const oldStorage = ctxWithAuthTime('revocation-test-user', cutoffSeconds - 10).storage();
    const objectPath = 'users/revocation-test-user/media/revocation-test';
    await assertSucceeds(uploadBytes(ref(oldStorage, objectPath), audio(), {
      contentType: 'audio/webm',
      customMetadata: { ownerId: 'revocation-test-user', mediaId: 'revocation-test' }
    }));
    await env.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'accountStatus', 'revocation-test-user'), {
        accountId: 'revocation-test-user',
        sessionsRevokedAfter: Timestamp.fromMillis(cutoffSeconds * 1000),
        sessionRevocationPending: true
      });
    });
    await assertFails(getBytes(ref(oldStorage, objectPath)));
    const boundaryStorage = ctxWithAuthTime('revocation-test-user', cutoffSeconds).storage();
    const freshStorage = ctxWithAuthTime('revocation-test-user', cutoffSeconds + 1).storage();
    await assertFails(getBytes(ref(boundaryStorage, objectPath)));
    await assertFails(getBytes(ref(freshStorage, objectPath)));
    await env.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'accountStatus', 'revocation-test-user'), {
        sessionRevocationPending: false
      }, { merge: true });
    });
    await assertFails(getBytes(ref(boundaryStorage, objectPath)));
    await assertSucceeds(getBytes(ref(freshStorage, objectPath)));
  });

  it('allows owner-scoped anonymous sessions without opening another user media', async () => {
    const anonymousStorage = env.authenticatedContext('anonymous-creator', {
      firebase: { sign_in_provider: 'anonymous' }
    }).storage();
    const path = 'users/anonymous-creator/media/anonymous-media';
    await assertSucceeds(uploadBytes(ref(anonymousStorage, path), audio(), {
      contentType: 'audio/webm',
      customMetadata: { ownerId: 'anonymous-creator', mediaId: 'anonymous-media' }
    }));
    await assertFails(getBytes(ref(ctx('other-user').storage(), path)));
  });

  it('binds uploaded user media metadata to the exact object path ID', async () => {
    const storage = ctx('alice').storage();
    await assertSucceeds(uploadBytes(ref(storage, 'users/alice/media/media-1'), audio(), {
      contentType: 'audio/webm', customMetadata: { ownerId: 'alice', mediaId: 'media-1' }
    }));
    await assertFails(uploadBytes(ref(storage, 'users/alice/media/media-2'), audio(), {
      contentType: 'audio/webm', customMetadata: { ownerId: 'alice', mediaId: 'not-media-2' }
    }));
    await assertFails(uploadBytes(ref(ctx('bob').storage(), 'users/alice/media/media-3'), audio(), {
      contentType: 'audio/webm', customMetadata: { ownerId: 'alice', mediaId: 'media-3' }
    }));
    await assertSucceeds(getBytes(ref(storage, 'users/alice/media/media-1')));
    await assertFails(getBytes(ref(ctx('bob').storage(), 'users/alice/media/media-1')));
    await assertFails(uploadBytes(ref(storage, 'users/alice/media/bad-type'), new Blob(['not image'], { type: 'text/plain' }), {
      contentType: 'text/plain', customMetadata: { ownerId: 'alice', mediaId: 'bad-type' }
    }));
    await assertFails(deleteObject(ref(ctx('bob').storage(), 'users/alice/media/media-1')));
    await assertSucceeds(deleteObject(ref(storage, 'users/alice/media/media-1')));
  });

  it('keeps Studio source assets private and separate from published media paths', async () => {
    const aliceStorage = ctx('alice').storage();
    const path = 'users/alice/studio-drafts/active/assets/studio-asset-1';
    await assertSucceeds(uploadBytes(ref(aliceStorage, path), audio(), {
      contentType: 'audio/webm',
      customMetadata: { ownerId: 'alice', draftId: 'active', assetId: 'studio-asset-1', purpose: 'nexora-studio-draft' }
    }));
    await assertSucceeds(getBytes(ref(aliceStorage, path)));
    await assertFails(getBytes(ref(ctx('bob').storage(), path)));
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/studio-drafts/active/assets/forged'), audio(), {
      contentType: 'audio/webm',
      customMetadata: { ownerId: 'bob', draftId: 'active', assetId: 'forged' }
    }));
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/studio-drafts/other/assets/wrong-draft'), audio(), {
      contentType: 'audio/webm',
      customMetadata: { ownerId: 'alice', draftId: 'active', assetId: 'wrong-draft' }
    }));
    await assertFails(uploadBytes(ref(aliceStorage, 'users/alice/studio-drafts/active/assets/unsupported'), new Blob(['text'], { type: 'text/plain' }), {
      contentType: 'text/plain',
      customMetadata: { ownerId: 'alice', draftId: 'active', assetId: 'unsupported' }
    }));
    await assertFails(deleteObject(ref(ctx('bob').storage(), path)));
    await assertSucceeds(deleteObject(ref(aliceStorage, path)));
  });

  it('keeps reusable sounds private until published and then allows signed-in community playback', async () => {
    await env.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'sounds', 'sound-1'), {
        ownerId: 'alice', creatorUsername: 'alice', creatorName: 'Alice', creatorAvatar: '',
        title: 'Original loop', audioPath: '', contentType: 'audio/webm', size: 4,
        durationSeconds: 12, tags: ['original'], status: 'draft',
        rightsConfirmedAt: Timestamp.now(), createdAt: Timestamp.now(), updatedAt: Timestamp.now()
      });
    });
    const path = 'sounds/alice/sound-1/original';
    const alice = ctx('alice').storage();
    const bob = ctx('bob').storage();
    await assertSucceeds(uploadBytes(ref(alice, path), audio(), {
      contentType: 'audio/webm', customMetadata: { ownerId: 'alice', soundId: 'sound-1' }
    }));
    await assertSucceeds(getBytes(ref(alice, path)));
    await assertFails(getBytes(ref(bob, path)));
    await assertFails(uploadBytes(ref(ctx('mallory').storage(), 'sounds/alice/sound-2/original'), audio(), {
      contentType: 'audio/webm', customMetadata: { ownerId: 'alice', soundId: 'sound-2' }
    }));
    await env.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'sounds', 'sound-1'), {
        audioPath: path, status: 'published', updatedAt: Timestamp.now()
      }, { merge: true });
    });
    await assertSucceeds(getBytes(ref(bob, path)));
    await assertFails(deleteObject(ref(bob, path)));
    await assertSucceeds(deleteObject(ref(alice, path)));
  });

  it('denies direct client access to chat audio so membership is checked against the named database by the server', async () => {
    const path = 'chats/chat-1/audio/alice/voice-1';
    await assertFails(uploadBytes(ref(ctx('alice').storage(), path), audio(), {
      contentType: 'audio/webm', customMetadata: { ownerId: 'alice', mediaId: 'voice-1', chatId: 'chat-1' }
    }));
    await assertFails(getBytes(ref(ctx('mallory').storage(), path)));
    await assertFails(getBytes(ref(ctx('bob').storage(), path)));
    await assertFails(uploadBytes(ref(ctx('mallory').storage(), 'chats/chat-1/audio/mallory/voice-2'), audio(), {
      contentType: 'audio/webm', customMetadata: { ownerId: 'mallory', mediaId: 'voice-2', chatId: 'chat-1' }
    }));
    await assertFails(uploadBytes(ref(ctx('alice').storage(), 'chats/chat-1/audio/alice/not-audio'), new Blob(['image'], { type: 'image/png' }), {
      contentType: 'image/png', customMetadata: { ownerId: 'alice', mediaId: 'not-audio', chatId: 'chat-1' }
    }));
    await assertFails(deleteObject(ref(ctx('bob').storage(), path)));
    await assertFails(deleteObject(ref(ctx('alice').storage(), path)));
  });
});
