import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Android system Back is routed through the app navigation policy', async () => {
  const activity = await read('../android/app/src/main/java/com/voiceofharrison/nexora/MainActivity.java');
  const app = await read('../src/App.tsx');

  assert.match(activity, /getOnBackPressedDispatcher\(\)\.addCallback/);
  assert.match(activity, /nexora:android-back/);
  assert.match(activity, /event\.defaultPrevented/);
  assert.match(activity, /if \(!"true"\.equals\(handled\)\)/);
  assert.match(activity, /moveTaskToBack\(true\)/);
  assert.match(app, /window\.addEventListener\('nexora:android-back', onNativeBack\)/);
  assert.match(app, /window\.removeEventListener\('nexora:android-back', onNativeBack\)/);
  assert.match(app, /backNavigationRef\.current/);
  assert.match(app, /event\.stopImmediatePropagation\(\)/);
  assert.match(app, /new CustomEvent\('nexora-escape', \{ cancelable: true \}\)/);
  assert.match(app, /if \(!hasBackHistoryEntryRef\.current\)/);
});

test('Back dismisses focused text entry before overlays and nested routes', async () => {
  const app = await read('../src/App.tsx');
  const keyboard = app.indexOf('focusedElement.blur();');
  const navMenu = app.indexOf('if (isNavMenuOpen)');
  const localOverlay = app.indexOf("new CustomEvent('nexora-escape'");
  const nestedProfile = app.indexOf('if (viewedUser !== null)');

  assert.notEqual(keyboard, -1);
  assert.ok(keyboard < navMenu, 'keyboard must be dismissed before menus');
  assert.ok(navMenu < localOverlay, 'global navigation menu is handled before local overlays');
  assert.ok(localOverlay < nestedProfile, 'local overlays are handled before nested routes');

  for (const state of [
    'showPublicAccountSetup',
    'showEmailAuth',
    'showAuthChoice',
    'isNexoraStudioOpen',
    'isCreatePostModalOpen',
    'isCreateMenuOpen',
    'isSystemHubOpen',
    'isUniversalSearchOpen',
    'showPWAInstallPrompt',
    'showOnboarding',
  ]) {
    assert.match(app, new RegExp(`if \\(${state}\\)`), `Back should account for ${state}`);
  }
});

test('Create and Studio nested surfaces consume Back before their parent screens', async () => {
  const create = await read('../src/components/MediaCreationEngine.tsx');
  const studio = await read('../src/components/NexoraStudio.tsx');

  assert.match(create, /window\.addEventListener\('nexora:android-back', handleAndroidBack\)/);
  assert.match(create, /window\.addEventListener\('nexora-escape', handleAndroidBack\)/);
  assert.match(create, /event\.preventDefault\(\)/);
  assert.match(create, /postingStatus === 'publishing'/);
  assert.match(create, /isRecording \|\| isSavingRecordedVideo \|\| countdownTimer !== null/);
  assert.match(create, /if \(isTrimmingVideo\)/);
  assert.match(studio, /window\.addEventListener\('nexora-escape', handleEscape\)/);
  assert.match(studio, /event\.target === event\.currentTarget/);
});

test('a single Back event closes only the topmost nested overlay', async () => {
  const feed = await read('../src/components/FeedView.tsx');
  const viewer = await read('../src/components/ImmersiveVideoViewer.tsx');
  const menu = await read('../src/components/SlideDownMenu.tsx');

  assert.match(feed, /customEvent\.stopImmediatePropagation\(\)/);
  assert.match(viewer, /e\.stopImmediatePropagation\(\)/);
  assert.match(menu, /e\.stopImmediatePropagation\(\)/);
});

test('temporary navigation menu and report dialog support outside dismissal', async () => {
  const menu = await read('../src/components/SlideDownMenu.tsx');
  const report = await read('../src/components/ReportModal.tsx');

  assert.match(menu, /window\.addEventListener\('nexora-escape'/);
  assert.match(menu, /onClick=\{onClose\}/);
  assert.match(report, /event\.target === event\.currentTarget/);
  assert.match(report, /aria-modal="true"/);
  assert.match(report, /aria-labelledby="report-modal-title"/);
  assert.match(report, /id="report-modal-title"/);
  const app = await read('../src/App.tsx');
  assert.match(app, /onClick=\{\(\) => \{ setShowAuthChoice\(false\); setPendingAuthAction\(null\); \}\}/);
  assert.match(app, /aria-labelledby="nexora-auth-choice-title"/);
});


test('profile grid keeps the Midnight Luxury identity and shows only views over clean media tiles', async () => {
  const [profile, styles] = await Promise.all([
    read('../src/components/ProfileView.tsx'),
    read('../src/index.css'),
  ]);
  const gridStart = profile.indexOf('const MediaGrid =');
  const gridEnd = profile.indexOf('interface ProfileViewProps');
  assert.notEqual(gridStart, -1, 'profile media grid should exist');
  assert.notEqual(gridEnd, -1, 'profile view should follow the media grid');
  const grid = profile.slice(gridStart, gridEnd);

  assert.ok(grid.includes('aspect-[3/4]'), 'keep the accepted portrait grid ratio');
  assert.ok(grid.includes('from-[#101b2c]') && grid.includes('to-[#070d17]'), 'voice tiles should use Midnight Luxury surfaces');
  assert.ok(grid.includes('bg-[#080713]'), 'posts without loaded media should use the deep-midnight empty placeholder');
  assert.doesNotMatch(grid, /\{post\.content\}|\{post\.voiceTranscript/, 'captions and transcripts must never be rendered as profile-grid thumbnail fallbacks');
  assert.doesNotMatch(grid, /pink-|fuchsia-|rose-|bg-pink|to-pink/i, 'avoid childish pink and fuchsia grid treatments');
  assert.ok(grid.includes('nx-profile-grid-views'), 'only the total views count should overlay the thumbnail');
  assert.doesNotMatch(grid, /ProfileMediaStats|Pinned Post|videoDuration \|\| 'Video'/, 'no engagement rows or video badges in profile tiles');
  assert.match(grid, /<video[\\s\\S]*?muted[\\s\\S]*?playsInline[\\s\\S]*?preload="metadata"/, 'video fallback must stay muted and metadata-only');
  assert.doesNotMatch(grid, /<video[^>]*autoplay|<video[^>]*controls/, 'video-frame fallback must not autoplay or expose playback controls');
  assert.match(styles, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.nx-profile-grid-views/);
  assert.doesNotMatch(styles, /\.nx-profile-media-stats/);
});

test('Create choices preserve their origin and gallery opens without requesting camera access', async () => {
  const app = await read('../src/App.tsx');
  const composer = await read('../src/components/MediaCreationEngine.tsx');
  const start = app.indexOf('NEXORA CREATE');
  const end = app.indexOf('NEXORA AI GLOBAL COMMAND CENTER MODAL', start);
  assert.ok(start >= 0 && end > start, 'Create menu boundaries should exist');
  const menu = app.slice(start, end);
  assert.match(menu, /setCreationInitialMode\('photo'\)/, 'Capture opens camera mode');
  assert.match(menu, /setCreationInitialMode\('carousel'\)/, 'Choose media opens gallery mode');
  assert.match(composer, /initialMode\?:[^;]*'carousel'/, 'gallery is an accepted initial mode');
  assert.match(composer, /initialMode === 'photo' \|\| initialMode === 'reel'/, 'gallery does not request camera permission');
  assert.match(menu, /setCreationReturnToMenu\(true\)/, 'format choices remember the Create parent');
  assert.match(app, /if \(creationReturnToMenu\) \{ setCreationReturnToMenu\(false\); setIsCreateMenuOpen\(true\); \}/);
  assert.match(menu, /setStudioReturnToCreateMenu\(true\)/, 'Studio records its parent Create surface');
  assert.match(app, /if \(studioReturnToCreateMenu\) \{ setStudioReturnToCreateMenu\(false\); setIsCreateMenuOpen\(true\); \}/);
  assert.match(app, /setCreationReturnToMenu\(false\);\s*setPosts\(previous =>/);
  assert.match(app, /const storyId = await \(file/);
  assert.match(app, /setCreationReturnToMenu\(false\);\s*return storyId/);
});


test('Back restores nested profile history before falling back to the own profile', async () => {
  const app = await read('../src/App.tsx');
  const historyRestore = app.indexOf('if (historyStack.length > 0)');
  const viewedProfileFallback = app.indexOf('if (viewedUser !== null)');
  assert.notEqual(historyRestore, -1);
  assert.notEqual(viewedProfileFallback, -1);
  assert.ok(historyRestore < viewedProfileFallback, 'nested profile history must be restored before clearing the viewed profile');
  assert.match(app, /setViewedUser\(lastState\.viewedUser\)/);
});
