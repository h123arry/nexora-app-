import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('comments sheet is portaled above animated feed cards and keeps its composer above the mobile keyboard', async () => {
  const feed = await readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(feed, /nx-comments-sheet comments-container fixed inset-x-0 h-\[68dvh\] min-h-\[240px\] max-h-\[100dvh\]/);
  assert.match(feed, /createPortal\([\s\S]*document\.body/);
  assert.match(feed, /window\.visualViewport/);
  assert.match(feed, /viewport\?\.addEventListener\('resize', updateViewport\)/);
  assert.match(feed, /commentsViewport\.bottom/);
  assert.match(feed, /commentsViewport\.height/);
  assert.match(feed, /nx-comments-composer sticky bottom-0 z-10/);
  assert.match(feed, /ref=\{commentInputRef\}/);
  assert.match(feed, /enterKeyHint="send"/);
  assert.match(feed, /commentInputRef\.current\?\.focus/);
  assert.match(css, /\.nx-comments-sheet \.nx-comments-composer/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(feed, /overflow-y-auto overscroll-y-contain overscroll-contain touch-pan-y/);
  assert.match(feed, /feed\.style\.overflowY = 'hidden'/);
  assert.match(feed, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(feed, /expandedCommentReplyIds/);
  assert.match(feed, /c\.replies\.slice\(0, expandedCommentReplyIds\[c\.id\] \? c\.replies\.length : 1\)/);
  assert.match(feed, /aria-expanded=\{!!expandedCommentReplyIds\[c\.id\]\}/);
  assert.match(feed, /View \$\{c\.replies\.length - 1\} more/);
  assert.match(feed, /Hide replies/);
  assert.match(feed, /ChevronDown/);
  assert.match(feed, /ChevronUp/);
  assert.match(feed, /handleSparkReply/);
  assert.match(feed, /api\/social\/comment-reply-spark-state/);
  const [server, app] = await Promise.all([
    readFile(new URL('../server.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
  ]);
  assert.match(server, /app\.use\('\/api\/social\/comment-reply-spark-state', requireFirebaseUser, socialSparkHttpLimiter\)/);
  assert.match(server, /setPublicPostCommentReplyLike\(serverDb, uid, postId, commentId, replyId, liked\)/);
  assert.match(server, /app\.set\('trust proxy', 1\)/);
  assert.match(server, /if \(replies\.length >= 200\) throw new Error\('reply_limit'\)/);
  const replyRoute = server.slice(server.indexOf("app.post('/api/social/post-comment-reply'"), server.indexOf("app.use('/api/social/comment-spark-state'"));
  assert.match(replyRoute, /postSnap\.get\('commentsDisabled'\) === true/);
  assert.match(replyRoute, /code === 'comments_disabled'/);
  assert.match(feed, /aria-label=\{replySparkStates/);
  assert.match(feed, /onPointerDown=\{event =>/);
  assert.match(feed, /setCommentActionTargetId\(c\.id\)/);
  assert.match(feed, /550\)/);
  assert.doesNotMatch(feed, /title="Delete comment"/);
  assert.match(feed, /role="menu" aria-label="Comment actions"/);
  assert.match(feed, /<Edit2 className="h-3\.5 w-3\.5" \/> Edit/);
  assert.match(feed, /nexora-edit-comment/);
  assert.match(feed, /Comments \(\{post\.comments\.reduce\(\(total, item\) => total \+ 1 \+ \(item\.replies\?\.length \|\| 0\), 0\)\}\)/);
  assert.match(server, /app\.post\('\/api\/social\/post-comment-edit'/);
  assert.match(server, /You can only edit your own comments\./);
  assert.match(server, /const removedCount = 1 \+ \(Array\.isArray\(comment\.replies\) \? comment\.replies\.length : 0\)/);
  assert.match(server, /commentsCount, commentsUpdatedAt: FieldValue\.serverTimestamp\(\)/);
  assert.match(replyRoute, /const embeddedCount = comments\.reduce/);
  assert.match(replyRoute, /commentsCount, commentsUpdatedAt/);
  const editService = await readFile(new URL('../src/services/firebase/postCommentDeletionService.ts', import.meta.url), 'utf8');
  assert.match(editService, /export async function updatePostComment/);
  assert.match(editService, /api\/social\/post-comment-edit/);
  assert.match(app, /window\.addEventListener\('nexora-edit-comment', handleEditComment\)/);
  assert.match(app, /commentsCount: Math\.max\(Number\(post\.commentsCount\)/);


});

test('comment actions use persisted comment, reply and reaction flows', async () => {
  const [feed, app, push] = await Promise.all([
    readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../functions/src/pushDelivery.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(feed, /await onAddComment\(postId, content\)/);
  assert.match(feed, /await onAddReply\(postId, commentId, content, replyId\)/);
  assert.match(feed, /setReplyInputs\(previous => \(\{ \.\.\.previous, \[commentId\]: '' \}\)\)/);
  assert.match(feed, /submittingReplies\[commentId\]/);
  assert.match(feed, /handleSparkComment\(post\.id, c\.id\)/);
  assert.match(app, /addPostCommentReply\(postId, commentId, content, stableReplyId\)/);
  assert.match(app, /replyRequestIdsRef\.current\.get\(requestKey\)/);
  assert.match(app, /replyRequestIdsRef\.current\.delete\(requestKey\)/);
  assert.match(app, /const handleAddReply = async/);
  assert.match(app, /if \(isOffline \|\| !navigator\.onLine\)/);
  assert.match(push, /if \(type === 'comment'\)/);
  assert.match(push, /if \(type === 'comment_reply'\)/);
  assert.match(push, /users\/\{userId\}\/notifications\/\{notificationId\}/);
});


test('failed comment submissions remain visible, preserve the draft, and clear feedback while editing', async () => {
  const feed = await readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8');
  assert.match(feed, /if \(saved === false\)[\s\S]*?Your draft is still here/);
  assert.match(feed, /role="status" aria-live="polite"/);
  assert.match(feed, /setCommentInputs\(prev => \(\{ \.\.\.prev, \[post\.id\]: e\.target\.value \}\)\)/);
  assert.match(feed, /delete next\[post\.id\]/);
});


test('primary home feed chrome follows the restrained Midnight Luxury palette', async () => {
  const feed = await readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8');
  assert.ok(feed.includes('nx-icon-button text-violet-300'));
  assert.ok(feed.includes('group-hover:text-violet-300'));
  assert.ok(feed.includes('<span className="text-violet-300">🎬</span>'));
  assert.ok(feed.includes('<span className="text-violet-300">●</span>'));
  assert.ok(feed.includes('from-violet-500 to-[#A78BFA]'));
  assert.ok(feed.includes('from-[#7138FF] to-[#3B16B8]'));
  assert.doesNotMatch(feed, /nx-icon-button text-fuchsia-300|group-hover:text-blue-300|text-cyan-400">🔴|to-pink-400/);
});


test('transient Firestore UNAVAILABLE errors are not misclassified as missing posts or comments', async () => {
  const functionsIndex = await readFile(new URL('../functions/src/index.ts', import.meta.url), 'utf8');
  const commentHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const addPublicPostCommentEntry'),
    functionsIndex.indexOf('export const setPublicPostLike'),
  );
  const replyHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const replyToPublicPostComment'),
    functionsIndex.indexOf('export const repostPublicPost'),
  );
  const likeHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const setPublicPostLike'),
    functionsIndex.indexOf('export const deletePublicPostComment'),
  );
  const repostHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const repostPublicPost'),
    functionsIndex.indexOf('export const setCommunityMemberRole'),
  );
  assert.match(commentHandler, /message === 'This public post is unavailable\.'/);
  assert.doesNotMatch(commentHandler, /message\.includes\('unavailable'\)/);
  assert.match(replyHandler, /message === 'This public post is unavailable\.'/);
  assert.match(replyHandler, /message === 'This comment is no longer available\.'/);
  assert.doesNotMatch(replyHandler, /message\.includes\('unavailable'\)/);
  assert.match(likeHandler, /error\.message === 'This public post is unavailable\.'/);
  assert.match(repostHandler, /message === 'This public post is unavailable\.'/);
  assert.doesNotMatch(repostHandler, /message\.includes\('unavailable'\)/);
});


test('comment and reply retries tolerate the old callable not-found mapping for Firestore UNAVAILABLE', async () => {
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.equal((app.match(/retryableNotFound = \['not-found', 'functions\/not-found'\]/g) || []).length, 2);
  assert.equal((app.match(/\/unavailable\/i\.test\(message\)/g) || []).length, 2);
});


test('Spark endpoints keep transient Firestore UNAVAILABLE failures retryable', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const sparkHandler = server.slice(
    server.indexOf("app.post('/api/social/post-spark-state'"),
    server.indexOf("app.use('/api/social/comment-reply-spark-state'"),
  );
  const replySparkHandler = server.slice(
    server.indexOf("app.post('/api/social/comment-reply-spark-state'"),
    server.indexOf('const r2Config'),
  );
  assert.match(sparkHandler, /message === 'This public post is unavailable\.'/);
  assert.doesNotMatch(sparkHandler, /message\.includes\('unavailable'\)/);
  assert.match(replySparkHandler, /message === 'This public post is unavailable\.'/);
  assert.match(replySparkHandler, /message === 'This reply is no longer available\.'/);
  assert.doesNotMatch(replySparkHandler, /message\.includes\('unavailable'\)/);
});


test('social actions report Firestore resource exhaustion instead of retrying it as an internal error', async () => {
  const functionsIndex = await readFile(new URL('../functions/src/index.ts', import.meta.url), 'utf8');
  const commentHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const addPublicPostCommentEntry'),
    functionsIndex.indexOf('export const setPublicPostLike'),
  );
  const replyHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const replyToPublicPostComment'),
    functionsIndex.indexOf('export const repostPublicPost'),
  );
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(commentHandler, /isResourceExhaustedError\(error\)/);
  assert.match(commentHandler, /new HttpsError\('resource-exhausted'/);
  assert.match(replyHandler, /isResourceExhaustedError\(error\)/);
  assert.match(replyHandler, /new HttpsError\('resource-exhausted'/);
  assert.match(server, /code: 'database_rate_limited'/);
});


test('immersive Reels comments and replies keep drafts until the save is confirmed', async () => {
  const [viewer, feed] = await Promise.all([
    readFile(new URL('../src/components/ImmersiveVideoViewer.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(viewer, /const saved = await onAddComment\(currentPost\.id, content\)/);
  assert.match(viewer, /if \(saved === false\)[\s\S]*?Your draft is still here/);
  assert.match(viewer, /const saved = await onAddReply\(currentPost\.id, commentId, content, replyId\)/);
  assert.match(viewer, /if \(!saved\)[\s\S]*?Your draft is still here/);
  assert.match(viewer, /setReplyInputs\(previous => \(\{ \.\.\.previous, \[commentId\]: '' \}\)\)/);
  assert.match(feed, /onAddReply=\{onAddReply\}/);
});

test('reply submission failures remain visible without clearing the reply draft', async () => {
  const feed = await readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8');
  assert.match(feed, /if \(saved\) \{[\s\S]*?setReplyInputs\(previous => \(\{ \.\.\.previous, \[commentId\]: '' \}\)\)/);
  assert.match(feed, /NEXORA could not confirm that your reply was saved\. Your draft is still here/);
  assert.match(feed, /replyErrors\[c\.id\]/);
});


test('reply policy restrictions return a recoverable failed-precondition response', async () => {
  const functionsIndex = await readFile(new URL('../functions/src/index.ts', import.meta.url), 'utf8');
  const replyHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const replyToPublicPostComment'),
    functionsIndex.indexOf('export const repostPublicPost'),
  );
  assert.match(replyHandler, /message\.includes\('disabled'\)/);
  assert.match(replyHandler, /message\.includes\('already in use'\)/);
  assert.match(replyHandler, /new HttpsError\('failed-precondition'/);
});


test('reply Spark callable enforces the revoked-session cutoff', async () => {
  const functionsIndex = await readFile(new URL('../functions/src/index.ts', import.meta.url), 'utf8');
  const replySparkHandler = functionsIndex.slice(
    functionsIndex.indexOf('export const setPublicPostCommentReplyLikeState'),
    functionsIndex.indexOf('export const replyToPublicPostComment'),
  );
  assert.match(replySparkHandler, /assertCallableSessionActive\(adminDb, request\.auth\.uid, request\.auth\.token\?\.auth_time\)/);
});


test('reply Spark state is restored from authenticated server markers before toggles are enabled', async () => {
  const [server, feed] = await Promise.all([
    readFile(new URL('../server.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/FeedView.tsx', import.meta.url), 'utf8'),
  ]);
  const stateRoute = server.slice(
    server.indexOf("app.get('/api/social/comment-reply-spark-state'"),
    server.indexOf("app.post('/api/social/comment-reply-spark-state'"),
  );
  assert.match(stateRoute, /collection\('users'\)/);
  assert.match(stateRoute, /collection\('commentReplyLikes'\)/);
  assert.match(stateRoute, /collection\('commentLikes'\)/);
  assert.match(stateRoute, /where\('postId', '==', postId\)/);
  assert.match(stateRoute, /likedReplyKeys/);
  assert.match(stateRoute, /likedCommentIds/);
  assert.match(feed, /setReplySparkLoadingPostId\(postId\)/);
  assert.match(feed, /result\.likedReplyKeys/);
  assert.match(feed, /const replyLikeCounts = new Map<string, number>\(\)/);
  assert.match(feed, /replyLikeCounts\.get\(key\) \?\? 0/);
  assert.match(feed, /result\.likedCommentIds/);
  assert.match(feed, /setLocalPosts\(previous => previous\.map/);
  assert.match(feed, /replySparkLoadFailedPostId === post\.id/);
});


test('profile video viewer keeps the playing video visible while compact comments resize for the keyboard', async () => {
  const [viewer, profile, app, css] = await Promise.all([
    readFile(new URL('../src/components/ImmersiveVideoViewer.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/ProfileView.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/index.css', import.meta.url), 'utf8'),
  ]);
  assert.match(viewer, /window\.visualViewport/);
  assert.doesNotMatch(css, /\.nx-reels-viewer\s*\{[^}]*height:\s*100svh\s*!important/);
  assert.match(viewer, /height: isCommentsOpen \? '42%' : '100%'/);
  assert.match(viewer, /flex: '1 1 58%'/);
  assert.match(viewer, /nx-profile-video-actions/);
  assert.ok(css.includes('data-comments-open="true"') && css.includes('object-fit: contain'));
  assert.match(css, /data-comments-open="true"[\\s\\S]*object-fit: contain/);
  assert.match(viewer, /aria-label="Open comments"/);
  assert.match(viewer, /aria-label="Repost video"/);
  assert.match(viewer, /Bookmark video/);
  assert.match(viewer, /video views/);
  assert.doesNotMatch(viewer, /p-3 rounded-2xl bg-slate-950\/40/);
  assert.doesNotMatch(viewer, /bg-white\/2 p-2 rounded-xl border border-white\/3/);
  assert.match(viewer, /border-b border-white\/\[0\.07\] px-1 py-2\.5/);
  assert.match(profile, /onAddReply=\{onAddReply\}/);
  assert.match(profile, /onRepostPost=\{onRepostPost\}/);
  assert.match(profile, /onBookmarkPost=\{onBookmarkPost\}/);
  assert.match(app, /bookmarkedPostIds=\{userBookmarks\}/);
  assert.match(app, /onAddReply=\{handleAddReply\}/);
});


test('quick actions use a compact menu list instead of a grid of separate cards', async () => {
  const quickActions = await readFile(new URL('../src/components/QuickActionsSheet.tsx', import.meta.url), 'utf8');
  assert.match(quickActions, /divide-y divide-white\/\[\.07\]/);
  assert.match(quickActions, /min-h-12 w-full items-center gap-3/);
  assert.doesNotMatch(quickActions, /grid grid-cols-1 sm:grid-cols-2 gap-3/);
  assert.doesNotMatch(quickActions, /rounded-xl bg-white\/\[0\.04\] border border-white\/5 p-4/);
});

test('Explore community navigation is an inline list footer rather than a decorative card', async () => {
  const explore = await readFile(new URL('../src/components/ExploreView.tsx', import.meta.url), 'utf8');
  assert.match(explore, /border-t border-white\/\[0\.07\] py-3/);
  assert.doesNotMatch(explore, /rounded-2xl nx-surface p-4 flex items-center justify-between gap-3/);
});
