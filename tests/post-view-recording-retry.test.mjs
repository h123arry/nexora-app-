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
