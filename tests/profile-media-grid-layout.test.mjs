import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [profile, styles] = await Promise.all([
  readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
]);

test('profile media grid shows sparks, comments and views beneath each media tile', () => {
  const stats = profile.slice(profile.indexOf('function ProfileMediaStats'), profile.indexOf('interface MediaGridProps'));
  assert.match(stats, /label: 'Sparks'/);
  assert.match(stats, /label: 'Comments'/);
  assert.match(stats, /label: 'Views'/);
  assert.match(profile, /<ProfileMediaStats post=\{post\} \/>/);
});

test('video tiles keep engagement counts outside the video frame', () => {
  const grid = profile.slice(profile.indexOf('const MediaGrid ='), profile.indexOf('interface ProfileViewProps'));
  assert.doesNotMatch(grid, /Consistent Bottom overlays for video count/);
  assert.match(grid, /nx-profile-media-item/);
  assert.match(styles, /\.nx-profile-media-item > button[\s\S]*?aspect-ratio: 3 \/ 4/);
  assert.match(styles, /\.nx-profile-media-stats/);
});


test('an open profile-grid viewer resolves its post from the latest Spark-aware projection', () => {
  assert.match(profile, /const selectedGridPostForViewer = selectedGridPost/);
  assert.match(profile, /myPosts\.find\(post => post\.id === selectedGridPost\.id\) \|\| selectedGridPost/);
  assert.match(profile, /initialPost=\{selectedGridPostForViewer\}/);
  assert.match(profile, /isLikedByUser: userSparks\.includes\(post\.id\)/);
});

test('profile video tiles retain a saved poster when the video source cannot load', () => {
  const grid = profile.slice(profile.indexOf('const MediaGrid ='), profile.indexOf('interface ProfileViewProps'));
  assert.match(grid, /data-profile-video-poster-fallback/);
  assert.match(grid, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(thumbnail\)\)/);
  assert.match(grid, /video\.style\.display = 'none'/);
  assert.doesNotMatch(grid, /video\.removeAttribute\('poster'\)/);
});


test('profile grid thumbnails retry transient delivery failures before hiding media', () => {
  const grid = profile.slice(profile.indexOf('const MediaGrid ='), profile.indexOf('interface ProfileViewProps'));
  assert.match(grid, /onError=\{retryProfileMediaLoad\}/);
  assert.match(profile, /function retryProfileMediaLoad\(/);
});
