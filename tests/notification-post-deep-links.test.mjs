import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('notification post actions use the shared feed deep-link and focus comment threads', async () => {
  const notifications = await readFile(new URL('../src/components/NotificationsView.tsx', import.meta.url), 'utf8');
  const feed = await readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.ok(notifications.includes("new CustomEvent('nexora-open-post'"));
  assert.ok(notifications.includes('postId: targetPostId'));
  assert.ok(notifications.includes("focusComment: notif.type === 'comment' || notif.type === 'comment_reply' || notif.type === 'mention'"));
  assert.ok(feed.includes("window.addEventListener('nexora-open-post'"));
  assert.ok(feed.includes('if (focusComment)'));
  assert.ok(!notifications.includes("The linked post is not currently available in your feed."));
  assert.match(app, /'repost', 'quote'\]/);
  assert.ok(app.includes("new CustomEvent('nexora-open-live'"));
});

test('Activity Centre keeps older history cursor-paginated and bulk reads batched', async () => {
  const activity = await readFile(new URL('../src/components/ActivityView.tsx', import.meta.url), 'utf8');
  assert.ok(activity.includes('startAfter(pageCursor)'));
  assert.ok(activity.includes('limit(50)'));
  assert.ok(activity.includes('writeBatch(db)'));
  assert.ok(activity.includes('Load older activity'));
  assert.ok(activity.includes('Mark all notifications as read'));
  assert.ok(activity.includes('addFollow(currentUser.id, actorId)'));
  assert.ok(activity.includes('toggleNotificationRead'));
  assert.ok(activity.includes('unreadOnly'));
  assert.ok(activity.includes('nexora-open-live'));
  assert.ok(!activity.includes('offset('));
});
