import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFollowNotification } from '../src/followNotificationPolicy.js';

const base = {
  eventId: 'event-123',
  followerId: 'follower-123',
  followingId: 'creator-456',
  username: '  @ｈａｒｒｉｓｏｎ\\u0000  ',
  actorName: '  Harrison\\n VOH  ',
  avatar: 'https://cdn.example.test/avatar.png',
  timestamp: '2026-12-16T09:00:00.000Z',
};

test('follow notifications normalize public profile text and canonicalize timestamps', () => {
  const result = buildFollowNotification(base);
  assert.ok(result);
  assert.equal(result.username, 'harrison');
  assert.equal(result.actorName, 'Harrison VOH');
  assert.equal(result.timestamp, '2026-12-16T09:00:00.000Z');
  assert.equal(result.avatar, 'https://cdn.example.test/avatar.png');
});

test('follow notifications reject invalid timestamps and unsafe avatar URLs', () => {
  assert.equal(buildFollowNotification({ ...base, timestamp: 'not-a-date' }), null);
  const result = buildFollowNotification({ ...base, avatar: 'javascript:alert(1)' });
  assert.ok(result);
  assert.equal(result.avatar, '');
  const credentials = buildFollowNotification({ ...base, avatar: 'https://user:pass@cdn.example.test/a.png' });
  assert.ok(credentials);
  assert.equal(credentials.avatar, '');
});

test('follow notifications reject self-follow and path-like identifiers', () => {
  assert.equal(buildFollowNotification({ ...base, followingId: base.followerId }), null);
  assert.equal(buildFollowNotification({ ...base, followerId: '../other' }), null);
});
