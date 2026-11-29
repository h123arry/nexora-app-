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


test('Create uses distinct capture and gallery entries with a consistent nested Back path', async () => {
  const app = await read('../src/App.tsx');
  const composer = await read('../src/components/MediaCreationEngine.tsx');
  const createStart = app.indexOf('NEXORA CREATE');
  const createEnd = app.indexOf('NEXORA AI GLOBAL COMMAND CENTER MODAL');
  assert.notEqual(createStart, -1, 'the global Create menu should exist');
  assert.notEqual(createEnd, -1, 'the next global surface should follow Create');
  const createMenu = app.slice(createStart, createEnd);

  assert.match(createMenu, /setCreationInitialMode\('photo'\)/, 'Capture should open the camera');
  assert.match(createMenu, /setCreationInitialMode\('carousel'\)/, 'Choose media should open the gallery');
  assert.match(composer, /initialMode\?:[^;]*'carousel'/, 'the composer should accept gallery as an initial mode');
  assert.match(composer, /initialMode === 'photo' \|\| initialMode === 'reel'/, 'gallery entry must not request camera permission');
  assert.match(createMenu, /onClick=\{\(\) => \{ setIsNexoraStudioOpen\(true\); \}\}/, 'Studio should open above the Create menu without discarding it');
  assert.ok(!createMenu.includes('setIsCreateMenuOpen(false); setIsNexoraStudioOpen(true)'), 'opening Studio must preserve the Create parent surface');
  assert.ok(createMenu.includes('setCreationReturnToMenu(true)'), 'format choices should remember the Create menu as their parent');
  assert.match(app, /if \(creationReturnToMenu\) \{ setCreationReturnToMenu\(false\); setIsCreateMenuOpen\(true\); \}/);
  assert.match(app, /setCreationReturnToMenu\(false\);\s*setCreationInitialMode\(initialMode\)/);
  assert.match(app, /onPublishPost=\{async \(\.\.\.args\) => \{[\s\S]*?setCreationReturnToMenu\(false\)/);
  assert.match(app, /onPublishStory=\{async \(\.\.\.args\) => \{[\s\S]*?setCreationReturnToMenu\(false\)/);

  const studioBack = app.indexOf('if (isNexoraStudioOpen)');
  const composerBack = app.indexOf('if (isCreatePostModalOpen)');
  const menuBack = app.indexOf('if (isCreateMenuOpen)');
  assert.ok(studioBack < composerBack && composerBack < menuBack, 'Back should unwind Studio, composer, then Create menu');
});
