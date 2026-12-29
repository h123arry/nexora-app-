import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const player = readFileSync(new URL('../src/components/NexoraVideoPlayer.tsx', import.meta.url), 'utf8');

test('every rendered export frame receives the creator watermark for the full source video', () => {
  const drawFrame = player.slice(player.indexOf('const drawFrame = () => {'), player.indexOf('recorder.start(250)'));
  assert.match(drawFrame, /drawCreatorWatermark\(exportVideo\.currentTime \|\| 0\)/);
  assert.match(player, /Math\.floor\(elapsedSeconds \/ 5\) % 4/);
  assert.match(player, /const creatorVerified = post\.identityVerified === true \|\| post\.isVerified === true/);
  assert.match(player, /if \(creatorVerified\)/);
});

test('browser download is created only from the completed branded recording', () => {
  const webDelivery = player.slice(player.indexOf('if (!Capacitor.isNativePlatform())'), player.indexOf('updateVideoDownload(77,'));
  assert.match(player, /const brandedBlob = await recording/);
  assert.match(webDelivery, /URL\.createObjectURL\(brandedBlob\)/);
  assert.match(webDelivery, /link\.href = objectUrl/);
  assert.doesNotMatch(webDelivery, /link\.href\s*=\s*source/);
  assert.match(webDelivery, /link\.download = filename/);
});

test('native gallery delivery receives the same branded export blob', () => {
  const nativeDelivery = player.slice(player.indexOf('updateVideoDownload(77,'), player.indexOf('} catch (error)'));
  assert.match(nativeDelivery, /reader\.readAsDataURL\(brandedBlob\)/);
  assert.match(nativeDelivery, /base64Data,/);
});

test('raw browser video save controls are disabled and normal playback has no outro audio element', () => {
  assert.match(player, /onContextMenu=\{\(event\) => event\.preventDefault\(\)\}/);
  assert.match(player, /onDragStart=\{\(event\) => event\.preventDefault\(\)\}/);
  assert.match(player, /controlsList="nodownload noremoteplayback"/);
  assert.doesNotMatch(player, /sonicAudioRef/);
  assert.match(player, /fetch\('\/sounds\/nexora-sonic-logo\.mp3'\)/);
});

test('video taps pause or resume, double-tap edges seek five seconds, and the centre sparks', () => {
  const gestures = player.slice(
    player.indexOf('// Native short-form video gestures:'),
    player.indexOf('// Handle quick actions from sheet / menu')
  );
  assert.match(gestures, /togglePlayback\(\)/);
  assert.match(gestures, /relativeX < 0\.34 \? -5 : 5/);
  assert.match(gestures, /if \(!post\.isLikedByUser\) \{ onSpark\(\)/);
  assert.match(gestures, /lastGestureAtRef\.current < 420/);
  assert.doesNotMatch(gestures, /\? -10 : 10/);
});

test('cancelled touches are not misread as taps and download progress stays user-friendly', () => {
  assert.match(player, /element\.addEventListener\('touchcancel', onTouchCancel/);
  assert.doesNotMatch(player, /addEventListener\('touchcancel', onTouchEnd/);
  assert.match(player, /beginVideoDownload\(post\.id, 'Downloading video…'\)/);
  assert.doesNotMatch(player, /updateVideoDownload\([^\n]*'(?:Preparing your download|Finishing your download|Saving to your gallery)/);
  assert.match(player, /const message = "Couldn't download this video\. Please try again\."/);
  assert.doesNotMatch(player, /detail: error instanceof Error \? error\.message/);
});