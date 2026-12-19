import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('failed visible post-view writes retry with bounded exponential backoff', async () => {
  const source = await readFile(new URL('../src/components/FeedPostCard.tsx', import.meta.url), 'utf8');
  assert.match(source, /qualifiedTextViewRetryTimerRef/);
  assert.match(source, /qualifiedTextViewAttemptRef\.current >= 5/);
  assert.match(source, /Math\.min\(1000 \* \(2 \*\* Math\.max\(0, qualifiedTextViewAttemptRef\.current - 1\)\), 15000\)/);
  assert.match(source, /scheduleQualifiedViewRetry\(\)/);
});

test('post-view retries stop when the card leaves the visible area or unmounts', async () => {
  const source = await readFile(new URL('../src/components/FeedPostCard.tsx', import.meta.url), 'utf8');
  assert.match(source, /qualifiedTextViewVisibleRef\.current = false/);
  assert.match(source, /window\.clearTimeout\(qualifiedTextViewRetryTimerRef\.current\)/);
  assert.match(source, /qualifiedTextViewAttemptRef\.current = 0/);
  assert.match(source, /document.addEventListener\('visibilitychange', handleDocumentVisibility\)/);
  assert.match(source, /document.removeEventListener\('visibilitychange', handleDocumentVisibility\)/);
  assert.ok(source.indexOf('if (!onQualifiedPostView') < source.indexOf("document.addEventListener('visibilitychange', handleDocumentVisibility)"), 'foreground listener belongs to the qualified-view effect');
});

test('video views count once per qualified viewing session and allow a later re-open', async () => {
  const player = await readFile(new URL('../src/components/NexoraVideoPlayer.tsx', import.meta.url), 'utf8');
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const feed = await readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8');
  assert.match(feed, /if \(isVideo\) return true/);
  assert.match(player, /viewSessionIdRef/);
  assert.match(player, /viewSessionId: requestViewSessionId/);
  assert.match(player, /if \(!active\)[\s\S]*?viewSessionIdRef\.current = ''/);
  assert.match(server, /viewSessionId/);
  assert.match(server, /lastViewSessionId/);
  assert.match(server, /sameVideoSession/);
  assert.match(server, /!alreadyCountedToday \? \{ uniqueViewers: FieldValue\.increment\(1\) \} : \{\}/);
});

test('profile-grid video previews use the same qualified video player view counter', async () => {
  const profile = await readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8');
  assert.match(profile, /<ImmersiveVideoViewer/);
  assert.match(profile, /selectedGridPost/);
  const viewer = await readFile(new URL('../src/components/ImmersiveVideoViewer.tsx', import.meta.url), 'utf8');
  assert.match(viewer, /<NexoraVideoPlayer/);
  assert.match(viewer, /isActive=\{isCurrent\}/);
  const player = await readFile(new URL('../src/components/NexoraVideoPlayer.tsx', import.meta.url), 'utf8');
  assert.match(player, /apiRequestUrl\('api\/social\/post-view'\)/);
});

test('new private voice messages omit the legacy audio URL field that rejects R2 media paths', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(inbox, /voiceAudioUrl: undefined/);
  assert.match(inbox, /mediaStoragePath: mediaData\?\.type === 'sticker' \? undefined : \(mediaData\?\.url \|\| undefined\)/);
  assert.match(rules, /voiceAudioUrl\.matches\('\^chats\/\' \+ chatId \+ '\/audio\//);
});

test('chat image and video attachments render without the old coloured media card frame', async () => {
  const bubble = await readFile(new URL('../src/components/MessageBubble.tsx', import.meta.url), 'utf8');
  assert.match(bubble, /max-w-\[min\(72vw,420px\)\]/);
  assert.match(bubble, /block h-auto max-h-\[520px\] w-full object-contain/);
  assert.doesNotMatch(bubble, /max-w-\[320px\] overflow-hidden rounded-xl border border-white\/10 bg-black\/25/);
});
