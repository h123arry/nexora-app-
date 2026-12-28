import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('home-feed video posts remove card gutters and render media edge-to-edge', async () => {
  const feedPost = await read('../src/components/FeedPostCard.tsx');
  const styles = await read('../src/index.css');
  const storyRail = await read('../src/components/StoryRail.tsx');

  assert.match(feedPost, /post\.videoUrl \? 'nx-feed-post-video'/);
  assert.match(feedPost, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.avatar\)\)/);
  assert.match(feedPost, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(\(post as any\)\.thumbnailUrl \|\| \(post as any\)\.posterUrl\)\)/);
  assert.match(feedPost, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.videoUrl\)\)/);
  assert.match(storyRail, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(story\.mediaUrl\)\)/);
  assert.match(styles, /\.nx-feed-stage \.nx-feed-post-video \{[\s\S]*?padding-top: 0 !important;[\s\S]*?padding-inline: 0 !important;/);
  assert.match(styles, /\.nx-feed-stage \.nx-feed-post-video > \.nx-feed-media \{[\s\S]*?width: 100vw !important;[\s\S]*?margin-inline: calc\(50% - 50vw\) !important;/);
  assert.match(styles, /\.nx-feed-stage \.nx-feed-post-video > \.nx-feed-media > \.nx-video-frame \{[\s\S]*?border: 0 !important;[\s\S]*?outline: 0 !important;/);
  assert.match(styles, /\.nx-feed-stage \.nx-feed-post-video > \.nx-feed-media \.nx-video-element,[\s\S]*?border-radius: 0 !important;/);
});
