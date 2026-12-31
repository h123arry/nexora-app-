import test from 'node:test';
import assert from 'node:assert/strict';
import { createR2WorkerUrl, downloadR2Object, resolveR2WorkerConfig, uploadR2Object } from '../src/r2Storage.js';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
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
    R2_ACCESS_KEY_ID: 'legacy-access-key-must-be-ignored',
    R2_SECRET_ACCESS_KEY: 'legacy-secret-must-be-ignored',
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

test('R2 worker exchanges a short-lived GitHub identity for a scoped source URL', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'nexora-r2-oidc-'));
  const destination = path.join(directory, 'source.mp4');
  const config = resolveR2WorkerConfig({
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_BUCKET_NAME: 'nexora-media',
    R2_SIGNING_API_URL: 'https://nexora-o3od.onrender.com/api/internal/r2-worker/sign',
  });
  const originalFetch = globalThis.fetch;
  const originalRequestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const originalRequestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://token.actions.githubusercontent.com/oidc?existing=1';
  process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'github-request-token';
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    if (String(url).startsWith('https://token.actions.githubusercontent.com/oidc?')) {
      return Response.json({ value: 'short-lived-github-identity' });
    }
    if (String(url) === 'https://nexora-o3od.onrender.com/api/internal/r2-worker/sign') {
      return Response.json({ url: 'https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com/nexora-media/users/user_1/media/asset_1?signature=test' });
    }
    if (String(url).startsWith('https://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.r2.cloudflarestorage.com/nexora-media/users/user_1/media/asset_1?')) {
      return new Response(Buffer.from('nexora-source-bytes'));
    }
    throw new Error('Unexpected fetch target');
  };
  try {
    await downloadR2Object(config, 'users/user_1/media/asset_1', destination);
    assert.equal(requests.length, 3);
    const identityUrl = new URL(requests[0].url);
    assert.equal(identityUrl.searchParams.get('audience'), 'nexora-r2-media-worker');
    assert.equal(requests[0].options.headers.authorization, 'Bearer github-request-token');
    assert.equal(requests[0].options.redirect, 'error');
    assert.equal(requests[1].options.redirect, 'error');
    assert.equal(requests[1].options.headers.authorization, 'Bearer short-lived-github-identity');
    assert.equal(requests[2].options.redirect, 'error');
    assert.deepEqual(JSON.parse(requests[1].options.body), {
      method: 'GET',
      objectKey: 'users/user_1/media/asset_1',
      expiresSeconds: 900,
    });
    assert.equal(await readFile(destination, 'utf8'), 'nexora-source-bytes');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalRequestUrl === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
    else process.env.ACTIONS_ID_TOKEN_REQUEST_URL = originalRequestUrl;
    if (originalRequestToken === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    else process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = originalRequestToken;
    await rm(directory, { recursive: true, force: true });
  }
});


test('R2 worker rejects broker URLs outside the configured bucket', async () => {
  const config = resolveR2WorkerConfig({
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_BUCKET_NAME: 'nexora-media',
    R2_SIGNING_API_URL: 'https://nexora-o3od.onrender.com/api/internal/r2-worker/sign',
  });
  const originalFetch = globalThis.fetch;
  const originalRequestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const originalRequestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  process.env.ACTIONS_ID_TOKEN_REQUEST_URL = 'https://token.actions.githubusercontent.com/oidc';
  process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'github-request-token';
  globalThis.fetch = async url => {
    if (String(url).startsWith('https://token.actions.githubusercontent.com/oidc?')) return Response.json({ value: 'short-lived-token' });
    if (String(url) === 'https://nexora-o3od.onrender.com/api/internal/r2-worker/sign') {
      return Response.json({ url: 'https://attacker.example/steal' });
    }
    throw new Error('The worker must reject the URL before requesting it.');
  };
  try {
    await assert.rejects(downloadR2Object(config, 'users/user_1/media/asset_1', '/tmp/unused-r2-file'), /outside the configured bucket/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalRequestUrl === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
    else process.env.ACTIONS_ID_TOKEN_REQUEST_URL = originalRequestUrl;
    if (originalRequestToken === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    else process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = originalRequestToken;
  }
});
