import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getActivityCategory, matchesActivityCategory } from '../src/utils/activityCategories.js';

test('activity categories include message, reply, repost and account event variants', () => {
  assert.equal(getActivityCategory({ type: 'message_request' }), 'Messages');
  assert.equal(getActivityCategory({ type: 'comment_reply' }), 'Comments');
  assert.equal(getActivityCategory({ type: 'repost' }), 'Reposts');
  assert.equal(getActivityCategory({ type: 'quote' }), 'Reposts');
  assert.equal(getActivityCategory({ type: 'mention' }), 'Mentions');
  assert.equal(getActivityCategory({ category: 'world_pulse' }), 'Live');
  assert.equal(getActivityCategory({ category: 'live' }), 'Live');
  assert.equal(getActivityCategory({ category: 'voh_ai' }), 'Creator');
  assert.equal(getActivityCategory({ category: 'creator' }), 'Creator');
  assert.equal(getActivityCategory({ type: 'pulse_alert' }), 'Live');
  assert.equal(getActivityCategory({ type: 'reputation_milestone' }), 'Creator');
  assert.equal(getActivityCategory({ type: 'profile_view' }), 'Followers');
  assert.equal(getActivityCategory({ type: 'community_invite' }), 'Circles');
  assert.equal(getActivityCategory({ type: 'mission_milestone' }), 'Account');
});

test('explicit activity categories are normalized and take precedence over event type', () => {
  assert.equal(getActivityCategory({ type: 'unknown_event', category: 'followers' }), 'Followers');
  assert.equal(getActivityCategory({ type: 'unknown_event', category: 'community' }), 'Circles');
  assert.equal(getActivityCategory({ type: 'unknown_event', category: 'comment-replies' }), null);
});

test('activity tab matching is consistent for both notification lists and unread counts', () => {
  const notification = { type: 'comment_reply', isRead: false };
  assert.equal(matchesActivityCategory(notification, 'Comments'), true);
  assert.equal(matchesActivityCategory(notification, 'Messages'), false);
  assert.equal(matchesActivityCategory({ type: 'mention' }, 'Mentions'), true);
  assert.equal(matchesActivityCategory({ type: 'quote' }, 'Reposts'), true);
  assert.equal(matchesActivityCategory({ type: 'pulse_alert' }, 'Live'), true);
  assert.equal(matchesActivityCategory({ category: 'creator' }, 'Creator'), true);
  assert.equal(matchesActivityCategory(notification, 'All'), true);
});

test('reaction picker search is backed by searchable reaction terms and has an empty state', async () => {
  const source = await readFile(new URL('../src/components/ReactionBar.tsx', import.meta.url), 'utf8');
  assert.match(source, /REACTION_SEARCH_TERMS/);
  assert.match(source, /REACTION_SEARCH_TERMS\[emoji\]/);
  assert.match(source, /filteredExtended\.map\(emoji/);
  assert.match(source, /No matching reactions/);
  assert.match(source, /aria-label="Search reactions"/);
});
