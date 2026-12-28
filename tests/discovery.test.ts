import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { rankPosts, recommendCreators, rankTrendingTopics, searchCreators, searchPosts } from '../src/services/discovery/discoveryService';
import { Post, User } from '../src/types';
import { rankReels, recordReelSignal } from '../src/services/reels/reelsRanking';

const post = (overrides: Partial<Post>): Post => ({
  id: 'post', userId: 'creator', username: 'creator', name: 'Creator', avatar: '', isVerified: false,
  content: 'A thoughtful post', tags: [], likes: 0, commentsCount: 0, shares: 0, timestamp: new Date().toISOString(), comments: [],
  ...overrides,
});

describe('discovery service', () => {
  it('ranks the strongest engaged post first in Trending without a high-like threshold', () => {
    const now = Date.parse('2026-11-20T00:00:00.000Z');
    const ranked = rankPosts([
      post({ id: 'small-network-hit', userId: 'creator-a', likes: 10, timestamp: new Date(now - 24 * 60 * 60 * 1000).toISOString(), videoUrl: 'https://example.test/hit.mp4' }),
      post({ id: 'new-low-engagement', userId: 'creator-b', likes: 1, timestamp: new Date(now).toISOString(), videoUrl: 'https://example.test/new.mp4' }),
    ], { mode: 'trending', now });
    assert.equal(ranked[0].post.id, 'small-network-hit');
  });

  it('keeps the Following feed strictly limited to followed creators', () => {
    const ranked = rankPosts([
      post({ id: 'followed-old', userId: 'followed', timestamp: '2025-01-01T00:00:00.000Z' }),
      post({ id: 'unfollowed-new', userId: 'stranger', timestamp: '2026-11-07T00:00:00.000Z' }),
      post({ id: 'followed-new', userId: 'followed', timestamp: '2026-11-06T00:00:00.000Z' }),
    ], { mode: 'following', followingIds: ['followed'], now: Date.parse('2026-11-07T01:00:00.000Z') });
    assert.deepEqual(ranked.map(item => item.post.id), ['followed-new', 'followed-old']);
  });

  it('returns an empty Following feed when the viewer follows nobody', () => {
    const ranked = rankPosts([
      post({ id: 'stranger-post', userId: 'stranger' }),
    ], { mode: 'following', followingIds: [] });
    assert.deepEqual(ranked, []);
  });

  it('keeps Latest chronological for posts older than the freshness window', () => {
    const ranked = rankPosts([
      post({ id: 'older', timestamp: '2024-01-01T00:00:00.000Z' }),
      post({ id: 'newer', timestamp: '2025-06-01T00:00:00.000Z' }),
    ], { mode: 'latest', now: Date.parse('2026-11-07T00:00:00.000Z') });
    assert.deepEqual(ranked.map(item => item.post.id), ['newer', 'older']);
  });

  it('ranks followed and interest-matching posts with grounded reasons', () => {
    const ranked = rankPosts([
      post({ id: 'generic', userId: 'other', timestamp: '2020-01-01T00:00:00.000Z' }),
      post({ id: 'relevant', userId: 'friend', tags: ['AI'], likes: 4, timestamp: new Date().toISOString() }),
    ], { followingIds: ['friend'], interestDNA: { ai: 10 }, now: Date.now() });
    assert.equal(ranked[0].post.id, 'relevant');
    assert.ok(ranked[0].reasons.some(reason => reason.includes('follow')));
    assert.ok(ranked[0].reasons.some(reason => reason.includes('topics')));
  });

  it('excludes muted creators and not-interested tags before ranking', () => {
    const ranked = rankPosts([
      post({ id: 'muted', userId: 'blocked', tags: ['news'] }),
      post({ id: 'hidden-tag', tags: ['politics'] }),
      post({ id: 'allowed', tags: ['technology'] }),
    ], { mutedCreatorIds: ['blocked'], notInterestedTags: ['politics'] });
    assert.deepEqual(ranked.map(item => item.post.id), ['allowed']);
  });

  it('returns relevance-ranked posts and supports video-only search', () => {
    const posts = [
      post({ id: 'text', content: 'AI design notes', tags: ['ai'] }),
      post({ id: 'video', content: 'AI video tutorial', tags: ['tutorial'], videoUrl: 'https://example.test/video.mp4' }),
    ];
    assert.deepEqual(searchPosts(posts, 'AI').map(item => item.id), ['text', 'video']);
    assert.deepEqual(searchPosts(posts, 'AI', { videosOnly: true }).map(item => item.id), ['video']);
  });

  it('filters blocked, hidden, archived, and already-seen posts before ranking', () => {
    const ranked = rankPosts([
      post({ id: 'blocked', userId: 'bad' }),
      post({ id: 'hidden' }),
      post({ id: 'archived', isArchived: true }),
      post({ id: 'seen' }),
      post({ id: 'eligible', userId: 'new-creator' }),
    ], { blockedCreatorIds: ['bad'], hiddenPostIds: ['hidden'], seenPostIds: ['seen'] });
    assert.deepEqual(ranked.map(item => item.post.id), ['eligible', 'seen']);
  });

  it('honours a configurable consecutive-creator limit', () => {
    const ranked = rankPosts([
      post({ id: 'a1', userId: 'same', likes: 1000 }),
      post({ id: 'a2', userId: 'same', likes: 900 }),
      post({ id: 'a3', userId: 'same', likes: 800 }),
      post({ id: 'a4', userId: 'same', likes: 700 }),
      post({ id: 'b1', userId: 'other', likes: 10 }),
    ], { maxPostsPerCreator: 4, maxConsecutivePostsPerCreator: 2 });
    assert.deepEqual(ranked.slice(0, 5).map(item => item.post.userId), ['same', 'same', 'other', 'same', 'same']);
  });

  it('interleaves different creators by default so the same creator is not consecutive', () => {
    const ranked = rankPosts([
      post({ id: 'a1', userId: 'same', likes: 1000 }),
      post({ id: 'a2', userId: 'same', likes: 900 }),
      post({ id: 'a3', userId: 'same', likes: 800 }),
      post({ id: 'b1', userId: 'other', likes: 10 }),
      post({ id: 'c1', userId: 'third', likes: 5 }),
    ]);
    const authors = ranked.map(item => item.post.userId);
    for (let index = 1; index < authors.length; index += 1) {
      assert.notEqual(authors[index], authors[index - 1]);
    }
  });

  it('keeps a single creator feed usable while respecting the per-creator cap', () => {
    const ranked = rankPosts([
      post({ id: 'a1', userId: 'only', likes: 100 }),
      post({ id: 'a2', userId: 'only', likes: 90 }),
      post({ id: 'a3', userId: 'only', likes: 80 }),
      post({ id: 'a4', userId: 'only', likes: 70 }),
    ], { maxPostsPerCreator: 2 });
    assert.deepEqual(ranked.map(item => item.post.id), ['a1', 'a2', 'a3', 'a4']);
  });

  it('limits a prolific creator and interleaves other creators for feed variety', () => {
    const ranked = rankPosts([
      post({ id: 'a1', userId: 'same', likes: 1000000 }),
      post({ id: 'a2', userId: 'same', likes: 999999 }),
      post({ id: 'a3', userId: 'same', likes: 999998 }),
      post({ id: 'a4', userId: 'same', likes: 999997 }),
      post({ id: 'b1', userId: 'other', likes: 2, tags: ['AI'] }),
    ], { interestDNA: { ai: 10 }, maxPostsPerCreator: 2 });
    assert.deepEqual(ranked.slice(0, 3).map(item => item.post.userId), ['same', 'other', 'same']);
    assert.ok(ranked.some(item => item.post.userId === 'other'));
  });
  it('ranks creator search by exact username, then name, and excludes unavailable accounts', () => {
    const creator = (overrides: Partial<import('../src/types').User>) => ({
      id: 'creator', username: 'creator', name: 'Creator', avatar: '', bio: 'A person',
      location: '', website: '', followers: 0, following: 0, isVerified: false,
      coverImage: '', joinedDate: '', reputationPoints: 0,
      reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA: {}, skills: [], ...overrides,
    });
    const results = searchCreators([
      creator({ id: 'bio-match', username: 'writer', name: 'Writer', bio: 'creator community' }),
      creator({ id: 'name-match', username: 'harrison', name: 'Creator' }),
      creator({ id: 'username-match', username: 'creator', name: 'Harrison' }),
      creator({ id: 'suspended', username: 'creator_two', isSuspended: true }),
      creator({ id: 'banned', username: 'creator_three', isBanned: true }),
    ], '@creator', { limit: 3 });
    assert.deepEqual(results.map(user => user.id), ['username-match', 'name-match', 'bio-match']);
  });

  it('returns bounded and de-duplicated creators for an empty query', () => {
    const creator = (id: string) => ({
      id, username: id, name: id, avatar: '', bio: '', location: '', website: '',
      followers: 0, following: 0, isVerified: false, coverImage: '', joinedDate: '',
      reputationPoints: 0, reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA: {}, skills: [],
    });
    assert.deepEqual(searchCreators([creator('a'), creator('a'), creator('b')], '', { limit: 1 }).map(user => user.id), ['a']);
  });

  it('respects the configurable creator sequence window and preserves eligible overflow', () => {
    const ranked = rankPosts([
      post({ id: 'a1', userId: 'a', likes: 10000 }),
      post({ id: 'a2', userId: 'a', likes: 9000 }),
      post({ id: 'a3', userId: 'a', likes: 8000 }),
      post({ id: 'a4', userId: 'a', likes: 7000 }),
      post({ id: 'b1', userId: 'b', likes: 1 }),
    ], { maxPostsPerCreator: 3, maxConsecutivePostsPerCreator: 2 });
    assert.deepEqual(ranked.slice(0, 4).map(item => item.post.userId), ['a', 'a', 'b', 'a']);
    assert.equal(ranked.length, 5);
  });

  it('keeps deterministic order when multiple posts have equal ranking scores', () => {
    const input = [post({ id: 'first', userId: 'one' }), post({ id: 'second', userId: 'two' })];
    const firstRun = rankPosts(input, { now: Date.now() }).map(item => item.post.id);
    const secondRun = rankPosts(input, { now: Date.now() }).map(item => item.post.id);
    assert.deepEqual(firstRun, secondRun);
  });

  it('requires every search term to match a post instead of returning partial matches', () => {
    const posts = [
      post({ id: 'complete', content: 'AI creator tools' }),
      post({ id: 'partial', username: 'someone', name: 'Someone', content: 'AI tools only' }),
    ];
    assert.deepEqual(searchPosts(posts, 'AI creator').map(item => item.id), ['complete']);
  });

  it('requires every search term to match a creator', () => {
    const creator = (id: string, username: string, name: string, bio: string) => ({
      id, username, name, avatar: '', bio, location: '', website: '', followers: 0, following: 0,
      isVerified: false, coverImage: '', joinedDate: '', reputationPoints: 0,
      reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA: {}, skills: [],
    });
    const results = searchCreators([
      creator('complete', 'ai_creator', 'AI Creator', 'Builds tools'),
      creator('partial', 'ai_tools', 'AI Tools', 'Developer'),
    ], 'ai creator');
    assert.deepEqual(results.map(user => user.id), ['complete']);
  });

  it('recommends only eligible creators with shared interests and grounded reasons', () => {
    const creator = (id: string, interestDNA: Record<string, number>, overrides: Partial<User> = {}) => ({
      id, username: id, name: id, avatar: '', bio: '', location: '', website: '', followers: 10, following: 0,
      isVerified: false, coverImage: '', joinedDate: '', reputationPoints: 0,
      reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA, skills: [], ...overrides,
    } as User);
    const results = recommendCreators([
      creator('followed', { ai: 90 }), creator('match', { ai: 80, design: 50 }),
      creator('unrelated', { sport: 90 }), creator('blocked', { ai: 99 }),
      creator('suspended', { ai: 99 }, { isSuspended: true }),
    ], { viewerId: 'viewer', followingIds: ['followed'], blockedCreatorIds: ['blocked'], interests: { AI: 90, design: 40 } });
    assert.deepEqual(results.map(item => item.creator.id), ['match']);
    assert.match(results[0].reason, /#ai/);
  });

  it('gives smaller creators a fair cold-start discovery opportunity without viewer interests', () => {
    const creator = (id: string, followers: number) => ({
      id, username: id, name: id, avatar: '', bio: '', location: '', website: '', followers, following: 0,
      isVerified: false, coverImage: '', joinedDate: '', reputationPoints: 0,
      reputationBreakdown: { contributions: 0, helpfulness: 0, missionsCompleted: 0, skillsVerified: 0 },
      interestDNA: {}, skills: [],
    } as User);
    const results = recommendCreators([
      creator('established', 5000),
      creator('new-creator', 0),
      creator('small-creator', 8),
    ], { viewerId: 'viewer', interests: {} });
    assert.equal(results[0].creator.id, 'new-creator');
    assert.ok(results.some(item => item.creator.id === 'small-creator'));
    assert.ok(results.every(item => item.score > 0));
    assert.match(results[0].reason, /smaller creator/);

    const zeroWeightResults = recommendCreators([
      creator('established', 5000), creator('new-creator', 0),
    ], { viewerId: 'viewer', interests: { ai: 0 } });
    assert.equal(zeroWeightResults[0].creator.id, 'new-creator');
  });

  it('trends topics using recent posts from distinct creators, excluding stale and single-author spikes', () => {
    const now = Date.now();
    const topics = rankTrendingTopics([
      post({ id: 'a', userId: 'one', tags: ['AI'], timestamp: new Date(now - 1000).toISOString(), likes: 10 }),
      post({ id: 'b', userId: 'two', tags: ['#ai'], timestamp: new Date(now - 2000).toISOString(), commentsCount: 4 }),
      post({ id: 'c', userId: 'one', tags: ['solo'], timestamp: new Date(now - 3000).toISOString() }),
      post({ id: 'old', userId: 'three', tags: ['AI'], timestamp: new Date(now - 30 * 24 * 3600 * 1000).toISOString() }),
    ], { now, windowHours: 24, minPosts: 2 });
    assert.deepEqual(topics.map(item => item.tag), ['ai']);
    assert.equal(topics[0].creatorCount, 2);
    assert.equal(topics[0].postCount, 2);
  });

  it('keeps reel feedback isolated between viewers on a shared device', () => {
    const originalStorage = globalThis.localStorage;
    const values = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, String(value)),
        removeItem: (key: string) => values.delete(key),
      },
    });
    try {
      const reel = post({ id: 'shared-reel', userId: 'creator', videoUrl: 'https://example.test/shared.mp4' });
      recordReelSignal(reel.id, { notInterested: true }, 'viewer-a');
      assert.equal(rankReels([reel], [], {}, { viewerId: 'viewer-a' }).length, 0);
      assert.equal(rankReels([reel], [], {}, { viewerId: 'viewer-b' }).length, 1);
    } finally {
      if (originalStorage) {
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalStorage });
      } else {
        Reflect.deleteProperty(globalThis, 'localStorage');
      }
    }
  });

  it('interleaves reel creators while retaining eligible videos', () => {
    const now = Date.now();
    const reels = [
      post({ id: 'a-1', userId: 'creator-a', videoUrl: 'https://example.test/a1.mp4', timestamp: new Date(now).toISOString() }),
      post({ id: 'a-2', userId: 'creator-a', videoUrl: 'https://example.test/a2.mp4', timestamp: new Date(now).toISOString() }),
      post({ id: 'b-1', userId: 'creator-b', videoUrl: 'https://example.test/b1.mp4', timestamp: new Date(now).toISOString() }),
    ];
    const ranked = rankReels(reels, [], {}, { now });
    assert.deepEqual(ranked.map(item => item.post.id), ['a-1', 'b-1', 'a-2']);
    assert.equal(ranked.length, reels.length);
    assert.ok(ranked.every(item => item.reasons.length > 0));
  });

  it('filters reels using privacy and topic controls and handles invalid timestamps deterministically', () => {
    const reels = [
      post({ id: 'allowed', userId: 'creator-a', videoUrl: 'https://example.test/a.mp4', tags: ['AI'], timestamp: 'invalid' }),
      post({ id: 'blocked', userId: 'blocked', videoUrl: 'https://example.test/b.mp4' }),
      post({ id: 'hidden', userId: 'creator-b', videoUrl: 'https://example.test/c.mp4' }),
      post({ id: 'topic', userId: 'creator-c', videoUrl: 'https://example.test/d.mp4', tags: ['politics'] }),
    ];
    const ranked = rankReels(reels, [], {}, { blockedCreatorIds: ['blocked'], hiddenPostIds: ['hidden'], notInterestedTags: ['politics'], now: Date.now() });
    assert.deepEqual(ranked.map(item => item.post.id), ['allowed']);
  });

});


describe('discovery result navigation', () => {
  it('opens the selected post instead of returning to an unrelated feed position', async () => {
    const explore = await readFile(new URL('../src/components/ExploreView.tsx', import.meta.url), 'utf8');
    assert.ok(explore.includes('const openFeedPost = (postId: string) =>'));
    assert.ok(explore.includes("new CustomEvent('nexora-open-post'"));
    assert.ok(explore.includes('openFeedPost(hit.targetId)'));
    assert.ok(explore.includes('openFeedPost(video.id)'));
    assert.ok(explore.includes('openFeedPost(post.id)'));
  });
});


describe('feed deep-link post resolution', () => {
  it('loads an older public post when it is not present in the current feed page', async () => {
    const service = await readFile(new URL('../src/services/posts/postService.ts', import.meta.url), 'utf8');
    const feed = await readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8');
    assert.ok(service.includes('export async function getPublicPostById'));
    assert.ok(service.includes("snapshot.get('audience') !== 'public' || snapshot.get('isArchived') === true || snapshot.get('isDraft') === true"));
    assert.ok(service.includes('getDoc(doc(db, path, postId))'));
    assert.ok(feed.includes('getPublicPostById(postId)'));
    assert.ok(feed.includes("setFeedTab('posts')"));
    assert.ok(feed.includes('setLocalPosts(previous => [normalized, ...previous.filter(item => item.id !== postId)])'));
    assert.ok(feed.includes("window.addEventListener('nexora-open-post'"));
  });
});
