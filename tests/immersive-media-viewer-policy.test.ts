import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getNearestMediaIndex, resolvePreservedMediaIndex } from '../src/utils/immersiveMediaViewerPolicy';

test('preserves the currently viewed post when creator posts reorder', () => {
  const posts = [{ id: 'c' }, { id: 'a' }, { id: 'b' }];
  assert.equal(resolvePreservedMediaIndex(posts, 'b', 'a', 'a'), 2);
});

test('uses the newly selected initial post when the viewer is opened for another post', () => {
  const posts = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(resolvePreservedMediaIndex(posts, 'a', 'c', 'a'), 2);
});

test('falls back to the first available post when the active post was removed', () => {
  const posts = [{ id: 'a' }, { id: 'c' }];
  assert.equal(resolvePreservedMediaIndex(posts, 'missing', 'a', 'a'), 0);
});

test('snaps to the nearest full-screen page and clamps to available posts', () => {
  assert.equal(getNearestMediaIndex(0, 800, 4), 0);
  assert.equal(getNearestMediaIndex(430, 800, 4), 1);
  assert.equal(getNearestMediaIndex(399, 800, 4), 0);
  assert.equal(getNearestMediaIndex(9000, 800, 4), 3);
  assert.equal(getNearestMediaIndex(200, 0, 4), 0);
});


test('profile immersive viewer uses restrained violet instead of pink for like actions', async () => {
  const viewer = await readFile(new URL('../src/components/ImmersiveVideoViewer.tsx', import.meta.url), 'utf8');
  assert.ok(viewer.includes("c.isLikedByUser ? 'text-violet-200' : 'text-violet-400/50'"));
  assert.ok(!viewer.includes('hover:text-pink-400'));
});


test('profile-grid video posts inherit the authoritative Spark state', async () => {
  const profile = await readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8');
  const projectionStart = profile.indexOf('const myPosts = useMemo');
  const projectionEnd = profile.indexOf('const [, setMetricsUpdateTick]', projectionStart);
  assert.ok(projectionStart >= 0 && projectionEnd > projectionStart, 'profile post projection should exist');
  const projection = profile.slice(projectionStart, projectionEnd);
  assert.match(projection, /isLikedByUser: userSparks\.includes\(post\.id\)/);
  assert.match(projection, /identityVerification, userSparks\]\)/);
});

test('video uploader identity displays the verified badge for canonical and legacy verified flags', async () => {
  const player = await readFile(new URL('../src/components/NexoraVideoPlayer.tsx', import.meta.url), 'utf8');
  assert.match(player, /\(post\.identityVerified \|\| post\.isVerified\) && <PurpleVerifiedBadge/);
});
