import assert from 'node:assert/strict';
import test from 'node:test';
import { getSupportedVideoMimeType, normalizeVideoFile, videoFileExtension } from '../src/services/media/videoFileExtension.js';

test('normalizes Android generic MIME video files from supported filename extensions', () => {
  assert.equal(getSupportedVideoMimeType('application/octet-stream', 'clip.mp4'), 'video/mp4');
  assert.equal(getSupportedVideoMimeType('', 'clip.MOV'), 'video/quicktime');
  assert.equal(getSupportedVideoMimeType('binary/octet-stream', 'clip.webm'), 'video/webm');
  assert.equal(getSupportedVideoMimeType('', 'clip.ogv'), 'video/ogg');
});

test('preserves supported MIME types and refuses to relabel unknown containers', () => {
  assert.equal(getSupportedVideoMimeType('video/mp4; codecs=avc1', 'clip.bin'), 'video/mp4');
  assert.equal(getSupportedVideoMimeType('video/3gpp', 'clip.3gp'), null);
  assert.equal(getSupportedVideoMimeType('application/octet-stream', 'clip.mkv'), null);
  assert.equal(getSupportedVideoMimeType('image/jpeg', 'clip.mp4'), null);
});

test('normalizes a generic Android File without changing its bytes or filename', () => {
  const source = new File(['video-bytes'], 'clip.mp4', { type: 'application/octet-stream', lastModified: 123 });
  const normalized = normalizeVideoFile(source);
  assert.ok(normalized);
  assert.equal(normalized.type, 'video/mp4');
  assert.equal(normalized.name, 'clip.mp4');
  assert.equal(normalized.lastModified, 123);
  assert.equal(normalized.size, source.size);
});

test('keeps the output extension aligned with the supported MIME type', () => {
  assert.equal(videoFileExtension('video/mp4'), 'mp4');
  assert.equal(videoFileExtension('video/quicktime'), 'mov');
  assert.equal(videoFileExtension('video/webm'), 'webm');
});
