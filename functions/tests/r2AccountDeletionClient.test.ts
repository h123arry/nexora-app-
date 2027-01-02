import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanupR2AccountMediaViaRender,
  getGoogleServiceIdentityToken,
  resolveR2AccountDeletionEndpoint,
} from '../src/r2AccountDeletionClient.js';

test('Google service identity token is requested from the metadata server for the configured audience', async () => {
  let requestedUrl = '';
  let metadataFlavor = '';
  const fetcher: typeof fetch = async (input, init) => {
    requestedUrl = String(input);
    metadataFlavor = new Headers(init?.headers).get('Metadata-Flavor') || '';
    return new Response('header.payload.signature', { status: 200 });
  };
  const token = await getGoogleServiceIdentityToken('https://nexoraapp.com.ng', fetcher);
  const url = new URL(requestedUrl);
  assert.equal(token, 'header.payload.signature');
  assert.equal(url.hostname, 'metadata.google.internal');
  assert.equal(url.searchParams.get('audience'), 'https://nexoraapp.com.ng');
  assert.equal(url.searchParams.get('format'), 'full');
  assert.equal(metadataFlavor, 'Google');
});

test('R2 cleanup endpoint defaults only in production and requires HTTPS', () => {
  assert.deepEqual(resolveR2AccountDeletionEndpoint({ GCLOUD_PROJECT: 'nexora-prod-voiceharrison' } as NodeJS.ProcessEnv), {
    endpoint: 'https://nexoraapp.com.ng/api/internal/account-deletion/r2-cleanup',
    audience: 'https://nexoraapp.com.ng',
  });
  assert.throws(
    () => resolveR2AccountDeletionEndpoint({ GCLOUD_PROJECT: 'nexora-staging-edd1c' } as NodeJS.ProcessEnv),
    /not configured/,
  );
  assert.throws(
    () => resolveR2AccountDeletionEndpoint({ NEXORA_INTERNAL_API_URL: 'http://localhost:3000/internal' } as NodeJS.ProcessEnv),
    /must use HTTPS/,
  );
});

test('account deletion client forwards only the leased request with a Google bearer identity', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.startsWith('http://metadata.google.internal/')) {
      return new Response('header.payload.signature', { status: 200 });
    }
    return new Response(JSON.stringify({ deletedObjects: 17 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const result = await cleanupR2AccountMediaViaRender({
    requestId: 'request_123',
    userId: 'user_123',
    leaseId: '123e4567-e89b-12d3-a456-426614174000',
  }, {
    endpoint: 'https://nexoraapp.com.ng/api/internal/account-deletion/r2-cleanup',
    audience: 'https://nexoraapp.com.ng',
    fetcher,
  });
  assert.deepEqual(result, { deletedObjects: 17 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].init?.method, 'POST');
  assert.equal(new Headers(calls[1].init?.headers).get('authorization'), 'Bearer header.payload.signature');
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), {
    requestId: 'request_123',
    userId: 'user_123',
    leaseId: '123e4567-e89b-12d3-a456-426614174000',
  });
});

test('account deletion client fails closed for invalid identifiers', async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    return new Response('header.payload.signature', { status: 200 });
  };
  await assert.rejects(
    cleanupR2AccountMediaViaRender({
      requestId: 'request_123',
      userId: 'bad/uid',
      leaseId: '123e4567-e89b-12d3-a456-426614174000',
    }, { endpoint: 'https://nexoraapp.com.ng/internal', audience: 'https://nexoraapp.com.ng', fetcher }),
    /Invalid R2 account-deletion request/,
  );
  assert.equal(calls, 0);
});
