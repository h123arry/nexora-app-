import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('all major social media surfaces validate URLs before rendering media', async () => {
  const [feed, stories, feedView, circles, gallery, search, profile, activity, notifications, activityRow, circlesView] = await Promise.all([
    read('../src/components/FeedPostCard.tsx'),
    read('../src/components/StoryRail.tsx'),
    read('../src/components/FeedView.tsx'),
    read('../src/components/CircleFeedPanel.tsx'),
    read('../src/components/MediaGallery.tsx'),
    read('../src/components/UniversalSearchModal.tsx'),
    read('../src/components/ProfileView.tsx'),
    read('../src/components/ActivityView.tsx'),
    read('../src/components/NotificationsView.tsx'),
    read('../src/components/inbox/ActivityRow.tsx'),
    read('../src/components/CirclesView.tsx'),
  ]);

  assert.match(feed, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.avatar\)\)/);
  assert.match(feed, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.videoUrl\)\)/);
  assert.match(feed, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.voiceAudioUrl\)\)/);
  assert.match(stories, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(story\.avatar\)\)/);
  assert.match(stories, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(story\.mediaUrl\)\)/);
  assert.match(feedView, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(currentUser\.avatar\)\)/);
  assert.match(feedView, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(activeVideoFullscreen\.videoUrl\)\)/);
  assert.match(circles, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.authorAvatar\)\)/);
  assert.equal((gallery.match(/safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(url\)\)/g) || []).length, 3);
  assert.match(search, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(user\.avatar \|\| ''\)\)/);
  assert.match(profile, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(currentUser\.coverImage\)\)/);
  assert.match(profile, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(currentUser\.avatar\)\)/);
  assert.match(activity, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(notif\.avatar\)\)/);
  assert.match(notifications, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(notif\.mediaThumbnail\)\)/);
  assert.match(activityRow, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(notification\.avatar\)\)/);
  assert.match(circlesView, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(circle\.bannerImage\)\)/);
});
