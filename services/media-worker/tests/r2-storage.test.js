import test from 'node:test';
import assert from 'node:assert/strict';
import { createR2WorkerUrl, resolveR2WorkerConfig, uploadR2Object } from '../src/r2Storage.js';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const env = {
  R2_ACCOUNT_ID: 'a'.repeat(32),
  R2_ACCESS_KEY_ID: 'test-access-key',
  R2_SECRET_ACCESS_KEY: 'test-secret-key',
  R2_BUCKET_NAME: 'nexora-media',
};

test('R2 worker configuration is optional until R2 processing is selected', () => {
  assert.equal(resolveR2WorkerConfig({}), null);
  assert.equal(resolveR2WorkerConfig(env).bucket, 'nexora-media');
  assert.throws(() => resolveR2WorkerConfig({ ...env, R2_ACCOUNT_ID: 'bad' }), /configuration/);
  assert.throws(() => resolveR2WorkerConfig({ R2_ACCOUNT_ID: env.R2_ACCOUNT_ID }), /Incomplete/);
});

test('R2 worker signs immutable object GET and PUT URLs for the account bucket', () => {
  const config = resolveR2WorkerConfig(env);
  const now = new Date('2026-11-21T12:00:00.000Z');
  const get = new URL(createR2WorkerUrl(config, 'GET', 'users/user_1/media/asset_1', 900, now));
  const put = new URL(createR2WorkerUrl(config, 'PUT', 'processed/user_1/asset_1/720p/video.mp4', 900, now));
  assert.equal(get.hostname, `${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`);
  assert.equal(get.pathname, '/nexora-media/users/user_1/media/asset_1');
  assert.equal(get.searchParams.get('X-Amz-Expires'), '900');
  assert.match(get.searchParams.get('X-Amz-Signature') || '', /^[a-f0-9]{64}$/);
  assert.equal(put.pathname, '/nexora-media/processed/user_1/asset_1/720p/video.mp4');
  assert.match(put.searchParams.get('X-Amz-Signature') || '', /^[a-f0-9]{64}$/);
});

test('R2 worker rejects traversal and invalid expiry before signing', () => {
  const config = resolveR2WorkerConfig(env);
  assert.throws(() => createR2WorkerUrl(config, 'GET', '../private'), /Invalid R2 worker request/);
  assert.throws(() => createR2WorkerUrl(config, 'DELETE', 'users/user_1/media/asset_1'), /Invalid R2 worker request/);
  assert.throws(() => createR2WorkerUrl(config, 'GET', 'users/user_1/media/asset_1', 0), /expiry/);
});


test('R2 rendition uploads include the exact content length for streamed PUT bodies', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'nexora-r2-upload-'));
  const sourcePath = path.join(directory, 'rendition.mp4');
  const bytes = Buffer.from('nexora-r2-test-video');
  await writeFile(sourcePath, bytes);
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (_url, options) => {
    captured = options;
    for await (const _chunk of options.body) { /* consume the stream as a real fetch would */ }
    return new Response(null, { status: 200 });
  };
  try {
    await uploadR2Object(resolveR2WorkerConfig(env), sourcePath, 'processed/user_1/asset_1/360p/video.mp4', 'video/mp4', 'public,max-age=31536000,immutable');
    assert.equal(captured.headers['content-length'], String(bytes.length));
    assert.equal(captured.headers['content-type'], 'video/mp4');
    assert.equal(captured.method, 'PUT');
    assert.ok(captured.body);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(directory, { recursive: true, force: true });
  }
});


test('R2 worker accepts the production OIDC signing broker without long-lived R2 keys', () => {
  const config = resolveR2WorkerConfig({
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_BUCKET_NAME: 'nexora-media',
    R2_SIGNING_API_URL: 'https://nexora-o3od.onrender.com/api/internal/r2-worker/sign',
  });
  assert.equal(config.signingEndpoint, 'https://nexora-o3od.onrender.com/api/internal/r2-worker/sign');
  assert.equal(config.accessKeyId, undefined);
  assert.equal(config.secretAccessKey, undefined);
  assert.throws(() => resolveR2WorkerConfig({
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_BUCKET_NAME: 'nexora-media',
    R2_SIGNING_API_URL: 'https://attacker.example/sign',
  }), /NEXORA production HTTPS endpoint/);
});
