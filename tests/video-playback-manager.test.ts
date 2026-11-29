import assert from 'node:assert/strict';
import test from 'node:test';
import { VideoPlaybackManager } from '../src/utils/VideoPlaybackManager';

test('clearMemory fully releases hidden video preload elements', () => {
  const manager = new VideoPlaybackManager();
  const calls: string[] = [];
  const element = {
    pause: () => calls.push('pause'),
    removeAttribute: (name: string) => calls.push(`remove:${name}`),
    load: () => calls.push('load'),
    preload: 'auto',
  } as unknown as HTMLVideoElement;

  (manager as any).preloadElements.set('https://cdn.example/video.mp4', element);
  manager.clearMemory();

  assert.deepEqual(calls, ['pause', 'remove:src', 'load']);
  assert.equal((manager as any).preloadElements.size, 0);
});


test('resuming a live video element never overwrites its current position with a stale checkpoint', async () => {
  const manager = new VideoPlaybackManager();
  const url = 'https://cdn.example/video.mp4';
  (manager as any).playbackPositions.set(url, 4);

  const video = {
    currentTime: 27,
    duration: 90,
    src: url,
    currentSrc: url,
    muted: true,
    preload: 'metadata',
    setAttribute: () => {},
    play: async () => {},
  } as unknown as HTMLVideoElement;

  const played = await manager.play('player-resume', video, url);
  assert.equal(played, true);
  assert.equal(video.currentTime, 27);
});
