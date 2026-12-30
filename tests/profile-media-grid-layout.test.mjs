import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [profile, feed, styles] = await Promise.all([
  readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
]);

test('profile grid is a clean three-column portrait gallery with views as its only overlay', () => {
  const grid = profile.slice(profile.indexOf('const MediaGrid ='), profile.indexOf('interface ProfileViewProps'));
  assert.doesNotMatch(profile, /function ProfileMediaStats/);
  assert.doesNotMatch(grid, /ProfileMediaStats/);
  assert.match(grid, /nx-profile-grid-views/);
  assert.match(grid, /formatProfileGridCount\(post\.views \|\| 0\)/);
  assert.doesNotMatch(grid, /label: 'Sparks'|label: 'Comments'/);
  assert.doesNotMatch(grid, /Pinned Post|videoDuration \|\| 'Video'|Reel/);
  assert.match(styles, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(styles, /aspect-ratio: 3 \/ 4 !important/);
});

test('profile video tiles prefer saved still posters and fall back to a decoded video frame', () => {
  const grid = profile.slice(profile.indexOf('const MediaGrid ='), profile.indexOf('interface ProfileViewProps'));
  assert.match(grid, /data-profile-video-poster-fallback/);
  assert.match(grid, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(thumbnail\)\)/);
  assert.match(grid, /src=\{safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(thumbnail\)\)\}/);
  assert.match(profile, /src=\{safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(currentUser\.coverImage\)\)\}/);
  assert.match(profile, /src=\{safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(currentUser\.avatar\)\)\}/);
  assert.match(profile, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(voiceAudioUrl\)\)/);
  assert.match(profile, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(quote\.image/);
  assert.match(profile, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(spark\.avatar/);
  assert.match(profile, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(thumbnail\)\)/);
  assert.match(grid, /<video[\s\S]*?onLoadedMetadata/);
  assert.match(grid, /failedVideoPosterIds\.has\(post\.id\)/);
  assert.match(grid, /failedVideoIds\.has\(post\.id\)/);
  assert.match(grid, /onError=\{\(\) => setFailedVideoIds/);
  assert.match(profile, /function handleProfileGridThumbnailError\(/);
});


test('profile content navigation uses larger icon-only tabs with accessible names', () => {
  const start = profile.indexOf('nx-profile-tabs-track');
  const end = profile.indexOf('/* Profile Tab Content Area */', start);
  const tabs = profile.slice(start, end);
  assert.match(tabs, /min-w-12/);
  assert.match(tabs, /h-7 w-7/);
  assert.match(tabs, /aria-label=\{tab\.label\}/);
  assert.doesNotMatch(tabs, /<span[^>]*>\{tab\.label\}<\\/span>/);
});

test('profile statistics rows have no full-width divider or artificial row gap', () => {
  const stats = profile.slice(profile.indexOf('nx-profile-stats mx-auto'), profile.indexOf('</div>', profile.indexOf('nx-profile-stats mx-auto')) + 6);
  assert.doesNotMatch(stats, /col-span-3 h-px/);
  assert.match(styles, /\.nx-profile-stats \{[\s\S]*?gap: 0;/);
});

test('social media URLs are validated across feed, stories, search, activity, circles and shared media', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const [feedPost, stories, circles, gallery, search, activity, notifications, activityRow, circlesView, messages, createGroup, newGroup, circleMembers, circleGovernance, inbox, explore, storiesView, sidebar, saved, share, rightSidebar, reactionDetails, weave, giftFriend, callScreen, immersive, admin, creatorDashboard, liveView, voh, storageCenter, communitiesHub] = await Promise.all([
    read('../src/components/FeedPostCard.tsx'),
    read('../src/components/StoryRail.tsx'),
    read('../src/components/CircleFeedPanel.tsx'),
    read('../src/components/MediaGallery.tsx'),
    read('../src/components/UniversalSearchModal.tsx'),
    read('../src/components/ActivityView.tsx'),
    read('../src/components/NotificationsView.tsx'),
    read('../src/components/inbox/ActivityRow.tsx'),
    read('../src/components/CirclesView.tsx'),
    read('../src/components/MessageBubble.tsx'),
    read('../src/components/CreateGroupChatModal.tsx'),
    read('../src/components/NewGroupModal.tsx'),
    read('../src/components/CircleMembersPanel.tsx'),
    read('../src/components/CircleGovernancePanel.tsx'),
    read('../src/components/NewInboxView.tsx'),
    read('../src/components/ExploreView.tsx'),
    read('../src/components/StoriesView.tsx'),
    read('../src/components/Sidebar.tsx'),
    read('../src/components/SavedView.tsx'),
    read('../src/components/ShareSheet.tsx'),
    read('../src/components/RightSidebar.tsx'),
    read('../src/components/ReactionDetailsSheet.tsx'),
    read('../src/components/WorldWeaveView.tsx'),
    read('../src/components/BuyGiftForFriendPanel.tsx'),
    read('../src/components/CallScreen.tsx'),
    read('../src/components/ImmersiveVideoViewer.tsx'),
    read('../src/components/AdminDashboardView.tsx'),
    read('../src/components/CreatorDashboardView.tsx'),
    read('../src/components/LiveView.tsx'),
    read('../src/components/VohAiView.tsx'),
    read('../src/components/StorageDataCenterModal.tsx'),
    read('../src/components/CommunitiesHubView.tsx'),
  ]);
  assert.match(feedPost, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.avatar\)\)/);
  assert.match(feedPost, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.videoUrl\)\)/);
  assert.match(feedPost, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.voiceAudioUrl\)\)/);
  assert.match(stories, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(story\.mediaUrl\)\)/);
  assert.match(circles, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.authorAvatar\)\)/);
  assert.equal((gallery.match(/safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(url\)\)/g) || []).length, 3);
  assert.match(search, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(user\.avatar \|\| ''\)\)/);
  assert.match(search, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(chat\.partnerAvatar \|\| ''\)\)/);
  assert.match(activity, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(notif\.avatar\)\)/);
  assert.match(notifications, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(notif\.mediaThumbnail\)\)/);
  assert.match(activityRow, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(notification\.avatar\)\)/);
  assert.match(circlesView, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(circle\.bannerImage\)\)/);
  assert.match(messages, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(privateMediaUrl\)\)/);
  assert.match(messages, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(partnerAvatar/);
  assert.match(messages, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(message\.customMediaData\.mediaUrl\)\)/);
  assert.match(createGroup, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(user\.avatar \|\| ''\)\)/);
  assert.match(newGroup, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(customBanner\.trim\(\) \|\| selectedBanner\)\)/);
  assert.match(newGroup, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(url\)\)/);
  assert.match(circleMembers, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(member\.avatar \|\| '\/nexora-mark\.png'\)\)/);
  assert.match(circleGovernance, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(member\.avatar\)\)/);
  assert.match(inbox, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(chat\.partnerAvatar\)\)/);
  assert.match(inbox, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(activeChat\.partnerAvatar\)\)/);
  assert.match(inbox, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(user\.avatar\)\)/);
  assert.match(explore, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(hit\.image\)\)/);
  assert.match(explore, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(video\.videoUrl\)\)/);
  assert.match(storiesView, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(story\.avatar\)\)/);
  assert.match(sidebar, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(currentUser\.avatar\)\)/);
  assert.match(saved, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.videoUrl\)\)/);
  assert.match(share, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(chat\.partnerAvatar/);
  assert.match(rightSidebar, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(creator\.avatar\)\)/);
  assert.match(reactionDetails, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(voter\.avatar\)\)/);
  assert.match(weave, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(momentMediaSrc\(moment\)\)\)/);
  assert.match(giftFriend, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(item\.avatar\)\)/);
  assert.match(callScreen, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(partnerAvatar\)\)/);
  assert.match(immersive, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(c\.avatar\)\)/);
  assert.match(admin, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(user\.avatar\)\)/);
  assert.match(creatorDashboard, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.videoUrl\)\)/);
  assert.match(liveView, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(replayUrl\)\)/);
  assert.match(voh, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(u\.avatar\)\)/);
  assert.match(storageCenter, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(item\.url\)\)/);
  assert.match(communitiesHub, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(selectedCircle\.bannerImage \|\| ''\)\)/);
  assert.match(communitiesHub, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(pg\.avatar \|\| ''\)\)/);
  assert.match(communitiesHub, /safeMediaDeliveryUrl\(normalizeMediaDeliveryUrl\(post\.image\)\)/);
});

test('opening a profile tile still resolves the latest Spark-aware post projection', () => {
  assert.match(profile, /const selectedGridPostForViewer = selectedGridPost/);
  assert.match(profile, /myPosts\.find\(post => post\.id === selectedGridPost\.id\) \|\| selectedGridPost/);
  assert.match(profile, /initialPost=\{selectedGridPostForViewer\}/);
  assert.match(profile, /isLikedByUser: userSparks\.includes\(post\.id\)/);
});

test('profile engagement controls remain inside the opened video viewer, not the grid', () => {
  assert.match(profile, /onRepostPost=\{onRepostPost\}/);
  assert.match(profile, /onBookmarkPost=\{onBookmarkPost\}/);
  assert.match(profile, /bookmarkedPostIds=\{bookmarkedPostIds\}/);
  const grid = profile.slice(profile.indexOf('const MediaGrid ='), profile.indexOf('interface ProfileViewProps'));
  assert.doesNotMatch(grid, /onRepostPost|onBookmarkPost|likes \|\| 0|comments\?\.length/);
});

test('home feed exposes exactly For You, Following and Trending as its sticky categories', () => {
  const start = feed.indexOf('/* STAGE 1 — HOME FEED BRAND + PERSISTENT CATEGORY NAV */');
  const end = feed.indexOf('/* STAGE 2 — STORIES RAIL + SEARCH */', start);
  const header = feed.slice(start, end);
  const labels = [...header.matchAll(/\{ id: '(posts|following|trending)', label: '(For You|Following|Trending)' \}/g)].map(match => match[2]);
  assert.deepEqual(labels, ['For You', 'Following', 'Trending']);
  assert.doesNotMatch(header, /label: 'Videos'|label: 'Friends'|label: 'Reels'/);
  assert.match(header, /nx-feed-category-row sticky top-0/);
  assert.match(styles, /\.nx-feed-category-row[\s\S]*?position: sticky !important/);
  assert.match(feed, /const preferredTab = String\(preferences\.tab\)/);
  assert.doesNotMatch(feed, /feedTab === 'posts' && post\.videoUrl/);
});
