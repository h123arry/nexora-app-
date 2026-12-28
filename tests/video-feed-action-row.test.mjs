import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const feedCard = readFileSync(new URL('../src/components/FeedPostCard.tsx', import.meta.url), 'utf8');
const videoPlayer = readFileSync(new URL('../src/components/NexoraVideoPlayer.tsx', import.meta.url), 'utf8');

test('video engagement actions render horizontally below the feed media', () => {
  assert.match(feedCard, /post\.isLikedByUser\s*\?\s*'Un-spark'\s*:\s*'Spark'/);
assert.match(feedCard, /\{post\.videoUrl && \(/);
  assert.match(feedCard, /Comments;/);
  assert.match(feedCard, /Share video/);
  assert.match(feedCard, /Repost video;/);
  assert.match(feedCard, /Bookmark video;/);
  assert.match(feedCard, /More video options/);
  assert.match(feedCard, /video views/);
  assert.match(feedCard, /post\.bookmarksCount \|\| post\.saves/);
  assert.match(feedCard, /nx-video-feed-actions[^\n]*!mt-0/);
  const actionBlockStart = feedCard.indexOf('nx-video-feed-actions');
  const sparkAction = feedCard.indexOf('onClick={() => onSpark(post.id)}', actionBlockStart);
  const viewLabel = feedCard.indexOf('video views', actionBlockStart);
  assert.ok(actionBlockStart >= 0 && sparkAction > actionBlockStart && viewLabel > sparkAction, 'video actions should sit directly below media before the secondary view label');
});

test('video player no longer overlays the engagement rail or view totals on the video', () => {
  assert.doesNotMatch(videoPlayer, /nx-video-action-rail/);
  assert.doesNotMatch(videoPlayer, /Creators can see the current view total/);
  assert.doesNotMatch(feedCard, /pointer-events-none absolute bottom-3 left-3 z-30/);
});

test('existing video playback, caption and fullscreen behavior remains present', () => {
  assert.match(videoPlayer, /handleOpenFullscreenWithSync/);
  assert.match(videoPlayer, /Caption & Read More Toggle/);
  assert.match(videoPlayer, /finalVideoUrl/);
});
