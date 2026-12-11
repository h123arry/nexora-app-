import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mergeFeedPreferencePatch,
  normalizeFeedPreferences,
  resetFeedPreferences,
} from '../src/services/discovery/feedPreferences';
import { buildFeedSettingsPatch } from '../src/services/discovery/feedPreferences';

test('normalizes feed controls, removes duplicates, and bounds persisted values', () => {
  const result = normalizeFeedPreferences({
    tab: 'trending',
    notInterestedTags: [' #AI ', '#ai', '', 42 as any],
    blockedCreatorIds: ['blocked-1', 'blocked-1'],
    mutedCreatorIds: ['creator-1', 'creator-1', ' creator-2 '],
    hiddenPostIds: ['post-1'],
    seenPostIds: Array.from({ length: 600 }, (_, index) => `post-${index}`),
  });

  assert.equal(result.tab, 'trending');
  assert.deepEqual(result.notInterestedTags, ['ai']);
  assert.deepEqual(result.blockedCreatorIds, ['blocked-1']);
  assert.deepEqual(result.mutedCreatorIds, ['creator-1', 'creator-2']);
  assert.equal(result.seenPostIds.length, 500);
});

test('merges feed preference patches without dropping existing controls', () => {
  const current = normalizeFeedPreferences({
    tab: 'following',
    notInterestedTags: ['sports'],
    blockedCreatorIds: ['blocked-1'],
    mutedCreatorIds: ['creator-1'],
  });
  const next = mergeFeedPreferencePatch(current, { hiddenPostIds: ['post-9'] });

  assert.equal(next.tab, 'following');
  assert.deepEqual(next.notInterestedTags, ['sports']);
  assert.deepEqual(next.blockedCreatorIds, ['blocked-1']);
  assert.deepEqual(next.mutedCreatorIds, ['creator-1']);
  assert.deepEqual(next.hiddenPostIds, ['post-9']);
});

test('reset removes recommendation controls while retaining the selected feed tab', () => {
  const reset = resetFeedPreferences({
    tab: 'friends',
    notInterestedTags: ['sports'],
    blockedCreatorIds: ['blocked-1'],
    mutedCreatorIds: ['creator-1'],
    hiddenPostIds: ['post-1'],
    seenPostIds: ['post-2'],
  }, '2026-10-24T00:00:00.000Z');

  assert.equal(reset.tab, 'friends');
  assert.deepEqual(reset.notInterestedTags, []);
  assert.deepEqual(reset.blockedCreatorIds, []);
  assert.deepEqual(reset.mutedCreatorIds, []);
  assert.deepEqual(reset.hiddenPostIds, []);
  assert.deepEqual(reset.seenPostIds, []);
  assert.equal(reset.recommendationResetAt, '2026-10-24T00:00:00.000Z');
});


test('recommendation signals are bounded, normalized and reset with feed preferences', () => {
  const normalized = normalizeFeedPreferences({ recommendationSignals: {
    tags: { ' #AI ': 150, design: -150, invalid: Number.NaN },
    creators: { 'creator-1': 12 },
    communities: { 'Circle A': 25 },
  } as any });
  assert.deepEqual(normalized.recommendationSignals, {
    tags: { ai: 100, design: -100 },
    creators: { 'creator-1': 12 },
    communities: { 'Circle A': 25 },
  });
  const reset = resetFeedPreferences(normalized);
  assert.deepEqual(reset.recommendationSignals, { tags: {}, creators: {}, communities: {} });
});

test('feed settings transaction writes only the feed namespace and timestamp', () => {
  const feed = normalizeFeedPreferences({
    tab: 'friends',
    blockedCreatorIds: ['blocked-1'],
    mutedCreatorIds: ['muted-1'],
  });
  const updatedAt = { marker: 'server-timestamp' };
  const patch = buildFeedSettingsPatch(feed, updatedAt);

  assert.deepEqual(patch, { feed, updatedAt });
  assert.equal('privacy' in patch, false);
  assert.equal('notifications' in patch, false);
  assert.equal('appearance' in patch, false);
  assert.equal('content' in patch, false);
  assert.equal('security' in patch, false);
});


test('normal feed and empty-feed recovery share the same exclusion policy', async () => {
  const { isFeedPostAllowedByPreferences } = await import('../src/services/discovery/feedPreferences');
  const preferences = normalizeFeedPreferences({
    notInterestedTags: ['#sports'],
    hiddenPostIds: ['hidden-post'],
    blockedCreatorIds: ['blocked-user'],
    mutedCreatorIds: ['muted-user'],
  });
  const allowed = (overrides: Record<string, unknown> = {}) => isFeedPostAllowedByPreferences({
    id: 'post-1', userId: 'creator-1', tags: ['technology'], ...overrides,
  }, preferences);

  assert.equal(allowed(), true);
  assert.equal(allowed({ tags: ['#SPORTS'] }), false);
  assert.equal(allowed({ id: 'hidden-post' }), false);
  assert.equal(allowed({ userId: 'blocked-user' }), false);
  assert.equal(allowed({ userId: 'muted-user' }), false);
  assert.equal(allowed({ isArchived: true }), false);
});

test('persists the dedicated Videos feed selection', () => {
  assert.equal(normalizeFeedPreferences({ tab: 'videos' }).tab, 'videos');
  assert.equal(mergeFeedPreferencePatch(normalizeFeedPreferences({ tab: 'posts' }), { tab: 'videos' }).tab, 'videos');
});
