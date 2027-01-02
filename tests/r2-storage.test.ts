import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { isAllowedR2WorkerObject, resetGitHubActionsOidcJwksCacheForTests, verifyGitHubActionsOidcToken } from '../server/githubActionsOidc';
import { collectR2PrivateChatIds, deleteR2AccountMedia } from '../server/r2AccountDeletion';
import { assertAccountDeletionServiceIdentity } from '../server/accountDeletionServiceIdentity';
import {
  createR2ObjectKey,
  createR2PresignedUrl,
  deleteR2Prefix,
  deleteR2MediaAssetObjects,
  listR2ObjectKeys,
  buildR2OriginUploadRecords,
  resolveR2Config,
  validateR2Upload,
  isCurrentPublicProfileMedia,
  r2MediaGatewayUrl,
  selectR2VideoPlaybackPath,
  selectR2MediaDeliveryPath,
} from '../server/r2Storage';

const env = {
  R2_ACCOUNT_ID: 'a169d97ea553f4ff19622a3e3932d0d7',
  R2_ACCESS_KEY_ID: 'test-access-key',
  R2_SECRET_ACCESS_KEY: 'test-secret-key',
  R2_BUCKET_NAME: 'nexora-media',
};

test('internal R2 cleanup accepts only Google service-account identity tokens for the exact audience', () => {
  const payload = {
    iss: 'https://accounts.google.com',
    aud: 'https://nexoraapp.com.ng',
    email: 'firebase-worker@nexora-prod-voiceharrison.iam.gserviceaccount.com',
    sub: '12345678901234567890',
    iat: 1,
    exp: 2,
  };
  assert.deepEqual(assertAccountDeletionServiceIdentity(payload, 'https://nexoraapp.com.ng'), {
    email: payload.email,
    subject: payload.sub,
  });
  assert.throws(() => assertAccountDeletionServiceIdentity({ ...payload, email: 'attacker@gmail.com' }, payload.aud), /not trusted/);
  assert.throws(() => assertAccountDeletionServiceIdentity({ ...payload, aud: 'https://attacker.example' }, payload.aud), /not trusted/);
  assert.throws(() => assertAccountDeletionServiceIdentity({ ...payload, iss: 'https://evil.example' }, payload.aud), /not trusted/);
  assert.throws(() => assertAccountDeletionServiceIdentity({ ...payload, sub: '' }, payload.aud), /not trusted/);
});

test('R2 configuration is optional when no credentials are supplied', () => {
  assert.equal(resolveR2Config({} as NodeJS.ProcessEnv), null);
});

test('R2 configuration rejects partial or unsafe credentials', () => {
  assert.throws(() => resolveR2Config({ R2_ACCOUNT_ID: env.R2_ACCOUNT_ID } as NodeJS.ProcessEnv), /Incomplete R2 configuration/);
  assert.throws(() => resolveR2Config({ ...env, R2_ENDPOINT: 'https://attacker.example' } as NodeJS.ProcessEnv), /Cloudflare R2 S3 endpoint/);
});

test('R2 configuration resolves the account endpoint', () => {
  const config = resolveR2Config(env as NodeJS.ProcessEnv);
  assert.ok(config);
  assert.equal(config.endpoint, 'https://a169d97ea553f4ff19622a3e3932d0d7.r2.cloudflarestorage.com');
  assert.equal(config.bucket, 'nexora-media');
});

test('R2 object keys are bound to validated owner and asset IDs', () => {
  assert.equal(createR2ObjectKey('user_123', 'asset-456'), 'users/user_123/media/asset-456');
  assert.throws(() => createR2ObjectKey('../other', 'asset-456'), /Invalid R2 media owner/);
});

test('R2 media policy enforces MIME allowlists and size limits', () => {
  assert.equal(validateR2Upload('image/webp', 1024).kind, 'image');
  assert.equal(validateR2Upload('video/mp4', 1000).kind, 'video');
  assert.equal(validateR2Upload('application/pdf', 1000).kind, 'document');
  assert.equal(validateR2Upload('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 1000).kind, 'document');
  assert.equal(validateR2Upload('audio/mpeg', 1000).kind, 'audio');
  assert.equal(validateR2Upload('audio/3gpp', 1000).kind, 'audio');
  assert.equal(validateR2Upload('application/zip', 1000).kind, 'document');
  assert.equal(validateR2Upload('application/vnd.oasis.opendocument.text', 1000).kind, 'document');
  assert.equal(validateR2Upload('application/json', 1000).kind, 'document');
  assert.throws(() => validateR2Upload('application/x-msdownload', 1000), /unsupported/);
  assert.throws(() => validateR2Upload('image/jpeg', 13 * 1024 * 1024), /size limit/);
});

test('R2 presigned PUT binds the content type and has a bounded expiry', () => {
  const config = resolveR2Config(env as NodeJS.ProcessEnv)!;
  const url = new URL(createR2PresignedUrl(config, 'PUT', 'users/user_123/media/asset-456', 900, 'image/webp', new Date('2026-11-19T12:00:00.000Z'), true));
  assert.equal(url.hostname, 'a169d97ea553f4ff19622a3e3932d0d7.r2.cloudflarestorage.com');
  assert.equal(url.pathname, '/nexora-media/users/user_123/media/asset-456');
  assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'content-type;host;if-none-match');
  assert.equal(url.searchParams.get('X-Amz-Expires'), '900');
  assert.match(url.searchParams.get('X-Amz-Signature') || '', /^[a-f0-9]{64}$/);
  assert.throws(() => createR2PresignedUrl(config, 'GET', 'users/user_123/media/asset-456', 604801), /between 1 second and 7 days/);
});

test('R2 ListObjectsV2 uses a signed bucket request and decodes owner-scoped keys', async () => {
  const config = resolveR2Config(env as NodeJS.ProcessEnv)!;
  let requestedUrl = '';
  const fetcher: typeof fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(
      '<ListBucketResult><Contents><Key>users%2Fuser_123%2Fmedia%2Fasset-456</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>',
      { status: 200, headers: { 'content-type': 'application/xml' } },
    );
  };
  const page = await listR2ObjectKeys(config, 'users/user_123/media/', null, fetcher, new Date('2026-11-19T12:00:00.000Z'));
  const url = new URL(requestedUrl);
  assert.equal(url.pathname, '/nexora-media');
  assert.equal(url.searchParams.get('list-type'), '2');
  assert.equal(url.searchParams.get('prefix'), 'users/user_123/media/');
  assert.equal(url.searchParams.get('max-keys'), '1000');
  assert.match(url.searchParams.get('X-Amz-Signature') || '', /^[a-f0-9]{64}$/);
  assert.deepEqual(page.keys, ['users/user_123/media/asset-456']);
  assert.equal(page.isTruncated, false);
});

test('R2 prefix deletion follows continuation tokens and deletes every listed object', async () => {
  const config = resolveR2Config(env as NodeJS.ProcessEnv)!;
  const deleted: string[] = [];
  const listedTokens: Array<string | null> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (init?.method === 'DELETE') {
      deleted.push(decodeURIComponent(url.pathname.split('/').slice(2).join('/')));
      return new Response(null, { status: deleted.length === 2 ? 404 : 204 });
    }
    listedTokens.push(url.searchParams.get('continuation-token'));
    if (!url.searchParams.has('continuation-token')) {
      return new Response(
        '<ListBucketResult><Contents><Key>users%2Fuser_123%2Fmedia%2Fone</Key></Contents><Contents><Key>users%2Fuser_123%2Fmedia%2Ftwo</Key></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>next%2Bpage%3D</NextContinuationToken></ListBucketResult>',
        { status: 200 },
      );
    }
    return new Response(
      '<ListBucketResult><Contents><Key>users%2Fuser_123%2Fmedia%2Fthree</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>',
      { status: 200 },
    );
  };
  const deletedCount = await deleteR2Prefix(config, 'users/user_123/media/', fetcher);
  assert.equal(deletedCount, 3);
  assert.deepEqual(listedTokens, [null, 'next+page=']);
  assert.deepEqual(deleted.sort(), [
    'users/user_123/media/one',
    'users/user_123/media/three',
    'users/user_123/media/two',
  ]);
  assert.throws(() => deleteR2Prefix(config, 'users/../other/', fetcher), /Invalid R2 object prefix/);
  assert.throws(() => deleteR2Prefix(config, '/users/user_123/media/', fetcher), /Invalid R2 object prefix/);
});

test('single-media deletion removes processed renditions before the original object', async () => {
  const config = resolveR2Config(env as NodeJS.ProcessEnv)!;
  const calls: Array<{ method: string; path: string }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method || 'GET';
    calls.push({ method, path: decodeURIComponent(url.pathname.split('/').slice(2).join('/')) });
    if (method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(
      '<ListBucketResult><Contents><Key>processed%2Fuser_123%2Fasset-456%2F1795090000000%2Fimage-480.webp</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>',
      { status: 200 },
    );
  };
  const deletedCount = await deleteR2MediaAssetObjects(config, 'user_123', 'asset-456', fetcher);
  assert.equal(deletedCount, 2);
  assert.deepEqual(calls.map(call => call.method), ['GET', 'DELETE', 'DELETE']);
  assert.match(calls[1].path, /^processed\/user_123\/asset-456\//);
  assert.equal(calls[2].path, 'users/user_123/media/asset-456');
});

test('R2 account cleanup deletes owner, processed and private-chat prefixes without touching other users', async () => {
  const config = resolveR2Config(env as NodeJS.ProcessEnv)!;
  const listedPrefixes: string[] = [];
  const deletedKeys: string[] = [];
  const mockDb = {
    collection(name: string) {
      return {
        where(field: string, operator: string, ownerId: string) {
          assert.equal(operator, name === 'privateChatMediaAssets' ? '==' : 'array-contains');
          assert.equal(field, name === 'privateChatMediaAssets' ? 'ownerId' : 'participants');
          assert.equal(ownerId, 'user_123');
          const query = {
            limit() { return query; },
            startAfter() { return query; },
            async get() {
              if (name === 'privateChatMediaAssets') {
                return { docs: [{ get: (key: string) => key === 'chatId' ? 'chat_from_asset' : undefined }], empty: false, size: 1 };
              }
              return { docs: [{ id: 'chat_from_membership' }, { id: 'chat_from_asset' }], empty: false, size: 2 };
            },
          };
          return query;
        },
      };
    },
  } as unknown as import('firebase-admin/firestore').Firestore;
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (init?.method === 'DELETE') {
      deletedKeys.push(decodeURIComponent(url.pathname.split('/').slice(2).join('/')));
      return new Response(null, { status: 204 });
    }
    const prefix = url.searchParams.get('prefix') || '';
    listedPrefixes.push(prefix);
    const key = prefix === 'chats/chat_from_asset/media/user_123/'
      ? 'chats/chat_from_asset/media/user_123/asset-private'
      : '';
    return new Response(
      key
        ? `<ListBucketResult><Contents><Key>${encodeURIComponent(key).replace(/%2F/g, '%2F')}</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`
        : '<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>',
      { status: 200 },
    );
  };
  const chatIds = await collectR2PrivateChatIds(mockDb, 'user_123');
  assert.deepEqual(chatIds, ['chat_from_asset', 'chat_from_membership']);
  const heartbeats: number[] = [];
  const deleted = await deleteR2AccountMedia(mockDb, config, 'user_123', fetcher, async count => { heartbeats.push(count); });
  assert.equal(deleted, 1);
  assert.deepEqual(listedPrefixes, [
    'users/user_123/media/',
    'processed/user_123/',
    'chats/chat_from_asset/media/user_123/',
    'chats/chat_from_membership/media/user_123/',
  ]);
  assert.deepEqual(deletedKeys, ['chats/chat_from_asset/media/user_123/asset-private']);
  assert.ok(heartbeats.includes(1));
});

test('R2 completion produces the same verified Origin record shape as Firebase ingestion', () => {
  const records = buildR2OriginUploadRecords({
    assetId: 'asset-456',
    ownerUid: 'user_123',
    mediaGeneration: '1795090000000',
    contentDigest: 'a'.repeat(64),
    contentType: 'image/webp',
    byteSize: 2048,
    studioExport: false,
  });
  assert.equal(records.origin.ownerUid, 'user_123');
  assert.equal(records.origin.digestAlgorithm, 'sha256');
  assert.equal(records.origin.lineageState, 'unlinked');
  assert.equal(records.event.eventType, 'uploaded_to_nexora');
  assert.equal(records.event.eventId, 'generation_1795090000000');
  assert.throws(() => buildR2OriginUploadRecords({
    assetId: 'asset-456', ownerUid: 'user_123', mediaGeneration: 'not-a-generation',
    contentDigest: 'a'.repeat(64), contentType: 'image/webp', byteSize: 2048, studioExport: false,
  }), /immutable media generation/);
});


test('public profile media is delivered only while the profile points to the exact current asset', () => {
  const avatarUrl = r2MediaGatewayUrl('avatar-123');
  const coverUrl = r2MediaGatewayUrl('cover-456');

  assert.equal(isCurrentPublicProfileMedia('profile-avatar', 'avatar-123', { avatar: avatarUrl }), true);
  assert.equal(isCurrentPublicProfileMedia('profile-cover', 'cover-456', { coverImage: coverUrl }), true);

  // Replaced assets, mismatched purposes, absent projections and post media
  // must not gain public access through the profile-media exception.
  assert.equal(isCurrentPublicProfileMedia('profile-avatar', 'avatar-123', { avatar: r2MediaGatewayUrl('new-avatar') }), false);
  assert.equal(isCurrentPublicProfileMedia('profile-cover', 'cover-456', { coverImage: avatarUrl }), false);
  assert.equal(isCurrentPublicProfileMedia('post', 'avatar-123', { avatar: avatarUrl }), false);
  assert.equal(isCurrentPublicProfileMedia('profile-avatar', 'avatar-123', null), false);
});



test('R2 image delivery selects only a generation-matched optimized WebP rendition', () => {
  const original = 'users/user_123/media/image-456';
  const asset = {
    storagePath: original, kind: 'image', status: 'ready', generation: '1795090000000',
    imageVariants: [
      { width: 480, path: 'processed/user_123/image-456/1795090000000/image-480.webp' },
      { width: 1280, path: 'processed/user_123/image-456/1795090000000/image-1280.webp' },
      { width: 1920, path: 'processed/user_123/image-456/1795090000000/image-1920.webp' },
      { width: 2048, path: 'processed/other/image-456/1795090000000/image-2048.webp' },
    ],
  };
  assert.equal(selectR2MediaDeliveryPath(asset, 'user_123', 'image-456'),
    'processed/user_123/image-456/1795090000000/image-1280.webp');
  assert.equal(selectR2MediaDeliveryPath({ ...asset, imageVariants: [] }, 'user_123', 'image-456'), original);
  assert.equal(selectR2MediaDeliveryPath({ ...asset, generation: 'bad' }, 'user_123', 'image-456'), original);
  assert.equal(selectR2MediaDeliveryPath(asset, 'other-user', 'image-456'), null);
});


test('R2 playback prefers a valid 720p rendition and falls back to the immutable original', () => {
  const original = 'users/user_123/media/asset-456';
  assert.equal(selectR2VideoPlaybackPath({ storagePath: original, kind: 'video', status: 'uploaded' }, 'user_123', 'asset-456'), original);
  assert.equal(selectR2VideoPlaybackPath({ storagePath: original, kind: 'video', status: 'processing' }, 'user_123', 'asset-456'), original);
  assert.equal(selectR2VideoPlaybackPath({
    storagePath: original, kind: 'video', status: 'ready',
    renditions: [
      { height: 360, mp4Path: 'processed/user_123/asset-456/1795090000000/360p/video.mp4' },
      { height: 720, mp4Path: 'processed/user_123/asset-456/1795090000000/720p/video.mp4' },
      { height: 1080, mp4Path: 'processed/other/asset-456/1795090000000/1080p/video.mp4' },
    ],
  }, 'user_123', 'asset-456'), 'processed/user_123/asset-456/1795090000000/720p/video.mp4');
  assert.equal(selectR2VideoPlaybackPath({
    storagePath: original, kind: 'video', status: 'ready',
    renditions: [{ height: 720, mp4Path: 'processed/user_123/asset-456/1795090000000/../../private.mp4' }],
  }, 'user_123', 'asset-456'), original);
  assert.equal(selectR2VideoPlaybackPath({
    storagePath: original, kind: 'video', status: 'ready',
    renditions: [{ height: 720, mp4Path: 'processed/user_123/asset-456/not-a-generation/720p/video.mp4' }],
  }, 'user_123', 'asset-456'), original);
  assert.equal(selectR2VideoPlaybackPath({ storagePath: 'users/other/media/asset-456', kind: 'video', status: 'ready' }, 'user_123', 'asset-456'), null);
});


test('R2 playback selects quality matched to the viewer connection preference', () => {
  const asset = { storagePath: 'users/user_123/media/asset-789', kind: 'video', status: 'ready', renditions: [
    { height: 360, mp4Path: 'processed/user_123/asset-789/1795090000000/360p/video.mp4' },
    { height: 720, mp4Path: 'processed/user_123/asset-789/1795090000000/720p/video.mp4' },
    { height: 1080, mp4Path: 'processed/user_123/asset-789/1795090000000/1080p/video.mp4' },
  ] };
  assert.match(selectR2VideoPlaybackPath(asset, 'user_123', 'asset-789', 'low') || '', /360p/);
  assert.match(selectR2VideoPlaybackPath(asset, 'user_123', 'asset-789', 'balanced') || '', /720p/);
  assert.match(selectR2VideoPlaybackPath(asset, 'user_123', 'asset-789', 'high') || '', /1080p/);
  assert.match(selectR2MediaDeliveryPath(asset, 'user_123', 'asset-789', 'low') || '', /360p/);
});


test('GitHub Actions OIDC signer accepts only the NEXORA production restoration workflow', async () => {
  const nowMs = Date.now();
  const nowSeconds = Math.floor(nowMs / 1000);
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'nexora-oidc-test-key', use: 'sig' };
  const fetchImpl: typeof fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const claims = {
    iss: 'https://token.actions.githubusercontent.com',
    aud: 'nexora-r2-media-worker',
    sub: 'repo:h123arry/nexora-app-:environment:nexora-production',
    repository: 'h123arry/nexora-app-',
    ref: 'refs/heads/main',
    workflow_ref: 'h123arry/nexora-app-/.github/workflows/restore-r2-videos-no-cloud-run.yml@refs/heads/main',
    environment: 'nexora-production',
    event_name: 'push',
    iat: nowSeconds,
    nbf: nowSeconds - 1,
    exp: nowSeconds + 300,
  };
  const makeToken = (payload: Record<string, unknown>, corruptSignature = false) => {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'nexora-oidc-test-key' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signingInput = `${header}.${body}`;
    const signature = sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url');
    return `${signingInput}.${corruptSignature ? Buffer.alloc(256).toString('base64url') : signature}`;
  };

  resetGitHubActionsOidcJwksCacheForTests();
  const verified = await verifyGitHubActionsOidcToken(makeToken(claims), { fetchImpl, nowMs });
  assert.equal(verified.repository, 'h123arry/nexora-app-');

  await assert.rejects(
    verifyGitHubActionsOidcToken(makeToken({ ...claims, repository: 'attacker/other-repo' }), { fetchImpl, nowMs }),
    /not authorized/,
  );
  await assert.rejects(
    verifyGitHubActionsOidcToken(makeToken({ ...claims, ref: 'refs/heads/feature' }), { fetchImpl, nowMs }),
    /not authorized/,
  );
  await assert.rejects(
    verifyGitHubActionsOidcToken(makeToken({ ...claims, aud: ['nexora-r2-media-worker', 'other-audience'] }), { fetchImpl, nowMs }),
    /not authorized/,
  );
  await assert.rejects(
    verifyGitHubActionsOidcToken(makeToken({ ...claims, exp: nowSeconds + 1200 }), { fetchImpl, nowMs }),
    /not authorized/,
  );
  await assert.rejects(
    verifyGitHubActionsOidcToken(makeToken({ ...claims, nbf: 'not-a-timestamp' }), { fetchImpl, nowMs }),
    /not authorized/,
  );
  await assert.rejects(
    verifyGitHubActionsOidcToken(makeToken(claims, true), { fetchImpl, nowMs }),
    /signature is invalid/,
  );
});

test('R2 worker signer allows only owner-scoped user source reads and processed rendition writes', () => {
  assert.equal(isAllowedR2WorkerObject('GET', 'users/user_1/media/asset_1'), true);
  assert.equal(isAllowedR2WorkerObject('GET', 'chats/dm/media/user_1/asset_1'), false);
  assert.equal(isAllowedR2WorkerObject('GET', 'processed/user_1/asset_1/123/720p/video.mp4'), false);
  assert.equal(isAllowedR2WorkerObject('PUT', 'processed/user_1/asset_1/123/720p/video.mp4', 'video/mp4'), true);
  assert.equal(isAllowedR2WorkerObject('PUT', 'processed/user_1/asset_1/123/720p/index.m3u8', 'application/vnd.apple.mpegurl'), true);
  assert.equal(isAllowedR2WorkerObject('PUT', 'processed/user_1/asset_1/123/720p/video.mp4', 'text/plain'), false);
  assert.equal(isAllowedR2WorkerObject('PUT', 'processed/user_1/asset_1/123/720p/video.mp4', 'image/jpeg'), false);
  assert.equal(isAllowedR2WorkerObject('PUT', 'processed/user_1/asset_1/123/720p/index.m3u8', 'video/mp4'), false);
  assert.equal(isAllowedR2WorkerObject('PUT', 'users/user_1/media/asset_1', 'video/mp4'), false);
  assert.equal(isAllowedR2WorkerObject('PUT', 'processed/user_1/asset_1/123/../../private.mp4', 'video/mp4'), false);
});



test('GitHub Actions OIDC verifier refreshes JWKS once after a signing-key rotation', async () => {
  const nowMs = Date.now();
  const nowSeconds = Math.floor(nowMs / 1000);
  const oldPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const newPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const oldJwk = { ...oldPair.publicKey.export({ format: 'jwk' }), kid: 'old-key', use: 'sig' };
  const newJwk = { ...newPair.publicKey.export({ format: 'jwk' }), kid: 'rotated-key', use: 'sig' };
  let fetchCount = 0;
  const fetchImpl: typeof fetch = async () => {
    fetchCount += 1;
    return Response.json({ keys: fetchCount === 1 ? [oldJwk] : [newJwk] });
  };
  const claims = {
    iss: 'https://token.actions.githubusercontent.com',
    aud: 'nexora-r2-media-worker',
    sub: 'repo:h123arry/nexora-app-:environment:nexora-production',
    repository: 'h123arry/nexora-app-',
    ref: 'refs/heads/main',
    workflow_ref: 'h123arry/nexora-app-/.github/workflows/restore-r2-videos-no-cloud-run.yml@refs/heads/main',
    environment: 'nexora-production',
    event_name: 'schedule',
    iat: nowSeconds,
    exp: nowSeconds + 300,
  };
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'rotated-key' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const signature = sign('RSA-SHA256', Buffer.from(signingInput), newPair.privateKey).toString('base64url');
  resetGitHubActionsOidcJwksCacheForTests();
  const result = await verifyGitHubActionsOidcToken(`${signingInput}.${signature}`, { fetchImpl, nowMs });
  assert.equal(result.event_name, 'schedule');
  assert.equal(fetchCount, 2);
});
