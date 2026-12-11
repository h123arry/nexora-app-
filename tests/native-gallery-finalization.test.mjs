import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const native = read('../android/app/src/main/java/com/voiceofharrison/nexora/NexoraMediaPlugin.java');
const activity = read('../android/app/src/main/java/com/voiceofharrison/nexora/MainActivity.java');
const service = read('../src/services/nativeGalleryService.ts');
const composer = read('../src/components/MediaCreationEngine.tsx');
const manifest = read('../android/app/src/main/AndroidManifest.xml');

test('Android gallery asks for Photos and Videos access separately', () => {
  assert.match(native, /alias = "galleryPhotos"/);
  assert.match(native, /alias = "galleryVideos"/);
  assert.match(native, /kind\.equals\("videos"\) \? "galleryVideos" : "galleryPhotos"/);
  assert.match(manifest, /READ_MEDIA_VISUAL_USER_SELECTED/);
  assert.match(manifest, /READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"/);
});

test('native gallery imports are size-limited and temporary files are safely cleaned', () => {
  assert.match(native, /250L \* 1024L \* 1024L/);
  assert.match(native, /12L \* 1024L \* 1024L/);
  assert.match(native, /copied > maxBytes/);
  assert.match(native, /getCanonicalFile\(\)/);
  assert.match(service, /deleteGalleryImport/);
  assert.match(service, /finally/);
});

test('gallery browsing is paginated and preserves media metadata for previews', () => {
  assert.match(native, /loadThumbnail/);
  assert.match(native, /DATE_ADDED \+ " DESC"/);
  assert.match(native, /durationMs/);
  assert.match(composer, /loadNativeGalleryPage\(galleryTab, 0, 60\)/);
  assert.match(composer, /loadMoreNativeGalleryItems/);
  assert.match(composer, /nativeGalleryAlbum/);
});

test('native video selection supports Studio multi-clip handoff while photos support multi-select', () => {
  assert.match(composer, /galleryTab === 'photos' \? 20 : \(onOpenStudio \? 12 : 1\)/);
  assert.match(composer, /slice\(0, galleryTab === 'videos' \? \(onOpenStudio \? 12 : 1\) : 20\)/);
  assert.match(composer, /setActiveMode\('video'\)/);
  assert.match(composer, /handleVideoUpload\(event\)/);
  assert.match(composer, /Open \$\{nativeGallerySelectedIds\.length\} clips in Studio/);
});

test('Android system Back routes through shared app navigation and the Create step stack', () => {
  assert.match(native, /setCreateExperienceActive/);
  assert.match(activity, /getOnBackPressedDispatcher\(\)\.addCallback/);
  assert.match(activity, /nexora:android-back/);
  assert.match(activity, /event\.defaultPrevented/);
  assert.match(activity, /moveTaskToBack\(true\)/);
  assert.match(composer, /addEventListener\('nexora:android-back'/);
  assert.match(composer, /addEventListener\('nexora-escape'/);
  assert.match(composer, /setShowExitConfirm\(false\)/);
});

test('gallery permission recovery offers retry and Android app settings', () => {
  assert.match(native, /openAppSettings/);
  assert.match(service, /openNativeAppSettings/);
  assert.match(composer, /Try again/);
  assert.match(composer, /App settings/);
});

test('offline publishing retains local draft recovery and exposes upload retry', () => {
  assert.match(composer, /Connect to the internet before publishing photos/);
  assert.match(composer, /Connect to publish this video/);
  assert.match(composer, /Your draft is still safe to retry/);
  assert.match(composer, /Review and try again/);
});


test('native gallery uses video-sized limits when Android returns a generic MIME', () => {
  assert.match(native, /String normalizedName = name\.toLowerCase\(java\.util\.Locale\.ROOT\)/);
  assert.match(native, /boolean isVideoMedia =/);
  assert.match(native, /normalizedName\.matches\("\.\*\\\\\.\(mp4\|m4v\|mov\|webm\|ogg\|ogv\)\$"\)/);
  assert.match(native, /long maxBytes = isVideoMedia \? 250L \* 1024L \* 1024L : 12L \* 1024L \* 1024L/);
});

test('native video save is only reported after MediaStore finalization and verification', () => {
  assert.match(native, /IS_PENDING, 0/);
  assert.match(native, /could not finalize the saved video/);
  assert.match(native, /getContentResolver\(\)\.query\(destination/);
  assert.match(native, /could not verify the saved video in your gallery/);
  assert.match(native, /put\("saved", true\)/);
});
