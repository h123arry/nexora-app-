import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('direct-message profile identities open the existing visitor-profile route', async () => {
  const [app, inbox, bubble] = await Promise.all([
    read('../src/App.tsx'),
    read('../src/components/NewInboxView.tsx'),
    read('../src/components/MessageBubble.tsx'),
  ]);
  assert.match(app, /onViewProfile=\{handleViewProfile\}/);
  assert.match(inbox, /onViewProfile\?\.\(activeChat\.partnerId\)/);
  assert.match(inbox, /View \$\{activeChat\.partnerName\}'s profile/);
  assert.match(bubble, /onViewProfile\?: \(\) => void/);
  assert.match(bubble, /onClick=\{onViewProfile\}/);
});

test('post option menus dismiss when any feed scroll container scrolls', async () => {
  const feed = await read('../src/components/FeedView.tsx');
  assert.match(feed, /document\.addEventListener\('scroll', closeMenuOnScroll, true\)/);
  assert.match(feed, /document\.removeEventListener\('scroll', closeMenuOnScroll, true\)/);
});

test('video source changes cancel stale playback retries before resetting state', async () => {
  const player = await read('../src/components/NexoraVideoPlayer.tsx');
  const resetStart = player.indexOf('A retry scheduled for the previous post/source');
  const resetEnd = player.indexOf('}, [finalVideoUrl, post.id]);', resetStart);
  assert.ok(resetStart >= 0 && resetEnd > resetStart, 'source reset effect should exist');
  const resetEffect = player.slice(resetStart, resetEnd);
  assert.match(resetEffect, /clearTimeout\(playbackRetryTimerRef\.current\)/);
  assert.match(resetEffect, /playbackRetryTimerRef\.current = null/);
  assert.match(resetEffect, /wasPlayingBeforeFailureRef\.current = false/);
});

test('video exports stay non-blocking and use source-aware branded rendering', async () => {
  const [player, downloadStatus, downloadManager] = await Promise.all([
    read('../src/components/NexoraVideoPlayer.tsx'),
    read('../src/components/GlobalVideoDownloadStatus.tsx'),
    read('../src/services/videoDownloadStatus.ts'),
  ]);
  assert.match(player, /context\.drawImage\(exportVideo, 0, 0, width, height\)/);
  assert.match(player, /drawCreatorWatermark/);
  assert.match(player, /typeof MediaRecorder === 'undefined'/);
  assert.ok(player.indexOf("typeof canvas.captureStream !== 'function'") < player.indexOf("const canvasStream = canvas.captureStream(30)"), 'capability guard must run before captureStream');
  assert.match(player, /Math\.min\(x \+ labelWidth - 10/);
  assert.match(player, /drawOutroFrame/);
  assert.match(player, /videoSaveProgress/);
  assert.match(player, /reader\.onprogress/);
  assert.doesNotMatch(player, /fixed inset-0 z-\[200\]/);
  assert.match(player, /beginVideoDownload\(post\.id/);
  assert.match(player, /updateVideoDownload\(/);
  assert.match(downloadStatus, /createPortal\(/);
  assert.match(downloadStatus, /fixed inset-x-0 bottom-/);
  assert.match(downloadManager, /snapshot\?\.status === 'downloading'/);
});

test('Android MediaStore saves stream bytes and publish real write progress', async () => {
  const plugin = await read('../android/app/src/main/java/com/voiceofharrison/nexora/NexoraMediaPlugin.java');
  assert.match(plugin, /new Base64InputStream/);
  assert.match(plugin, /byte\[\] buffer = new byte\[64 \* 1024\]/);
  assert.match(plugin, /notifyListeners\("videoSaveProgress", progress\)/);
  assert.doesNotMatch(plugin, /byte\[\] bytes = Base64\.decode\(encoded/);
});
