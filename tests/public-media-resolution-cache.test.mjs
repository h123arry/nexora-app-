import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
const routeStart = server.indexOf("app.get('/api/media/:mediaId'");
const routeEnd = server.indexOf("\napp.use('/api/media', r2MediaRouter);", routeStart);
const route = server.slice(routeStart, routeEnd);
const cacheStart = server.indexOf('type PublicMediaResolutionCacheEntry');
const cacheEnd = server.indexOf("app.get('/api/media/:mediaId'", cacheStart);
const cache = server.slice(cacheStart, cacheEnd);

test('public media resolutions use a bounded short-lived cache', () => {
  assert.match(cache, /PUBLIC_MEDIA_CACHE_TTL_MS = 5 \* 60_000/);
  assert.match(cache, /PUBLIC_MEDIA_CACHE_STALE_MS = 30 \* 60_000/);
  assert.match(cache, /PUBLIC_MEDIA_CACHE_MAX_ENTRIES = 20_000/);
  assert.match(cache, /while \(publicMediaResolutionCache\.size > PUBLIC_MEDIA_CACHE_MAX_ENTRIES\)/);
});

test('only media proven public by the existing authorization checks is cached', () => {
  assert.match(route, /storyIsPublic \|\| linkedPublicPost \|\| isCurrentProfileMedia/);
  assert.match(route, /!linkedGroupPhoto/);
  assert.match(route, /isPrivateOwnerMedia/);
});

test('previously authorized public media can survive Firestore quota exhaustion briefly', () => {
  assert.match(route, /isResourceExhaustedError\(error\)/);
  assert.match(route, /cachedResolution\.staleUntil > Date\.now\(\)/);
  assert.match(route, /redirectPublicMedia\(res, cachedResolution\.playbackPath\)/);
});

test('public media redirects have bounded cache headers', () => {
  assert.match(cache, /public, max-age=60, s-maxage=300, stale-while-revalidate=120, stale-if-error=600/);
});
