import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
const client = readFileSync(new URL('../src/services/firebase/directorySearchService.ts', import.meta.url), 'utf8');
const directory = readFileSync(new URL('../functions/src/directorySearch.ts', import.meta.url), 'utf8');

test('people directory search uses the authenticated Render API instead of an undeployed callable', () => {
  assert.match(server, /app\.post\('\/api\/search\/directory', requireFirebaseUser, directorySearchHttpLimiter/);
  assert.match(server, /searchPublicDirectory\(serverDb, uid, req\.body\?\.query, req\.body\?\.cursor\)/);
  assert.match(client, /apiRequestUrl\('api\/search\/directory'\)/);
  assert.match(client, /getIdToken\(\)/);
  assert.doesNotMatch(client, /httpsCallable/);
});

test('directory API keeps query validation, pagination, and rate limits on the server', () => {
  assert.match(server, /max: 60/);
  assert.match(directory, /decodeCursor\(rawCursor, term\)/);
  assert.match(directory, /viewerBlocks\.has\(candidate\.id\)/);
  assert.match(directory, /hasActiveAccountRestriction/);
  assert.doesNotMatch(directory, /doc\.get\('isBanned'\)|doc\.get\('isSuspended'\)/, 'authoritative accountStatus must be allowed to clear stale legacy flags');
});

test('public directory identity badges require an approved verifiedIdentities record', () => {
  assert.match(directory, /verifiedIdentities/);
  assert.match(directory, /verifiedIdentity\.exists && verifiedIdentity\.get\('status'\) === 'verified'/);
  assert.doesNotMatch(directory, /isVerified: data\.isVerified === true/);
});
