import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const player = readFileSync(new URL('../src/components/NexoraVideoPlayer.tsx', import.meta.url), 'utf8');

test('every rendered export frame receives the creator watermark for the full source video', () => {
  const drawFrame = player.slice(player.indexOf('const drawFrame = () => {'), player.indexOf('recorder.start(250)'));
  assert.match(drawFrame, /drawCreatorWatermark\(exportVideo\.currentTime \|\| 0\)/);
  assert.match(player, /Math\.floor\(elapsedSeconds \/ 5\) % 4/);
  assert.match(player, /const creatorVerified = Boolean\(post\.isVerified \|\| post\.identityVerified\)/);
  assert.match(player, /if \(creatorVerified\)/);
});

test('browser download is created only from the completed branded recording', () => {
  const webDelivery = player.slice(player.indexOf('if (!Capacitor.isNativePlatform())'), player.indexOf('updateVideoDownload(77,'));
  assert.match(webDelivery, /const brandedBlob = await recording/);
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
