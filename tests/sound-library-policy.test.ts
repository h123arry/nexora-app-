import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getPublicSoundDurationError,
  getPublicSoundFileError,
  MAX_PUBLIC_SOUND_BYTES,
  MAX_PUBLIC_SOUND_DURATION_SECONDS,
} from '../src/utils/soundLibraryPolicy';

test('public sound import accepts supported audio types within the byte limit', () => {
  assert.equal(getPublicSoundFileError({ type: 'audio/mpeg', size: 1024 }), null);
  assert.equal(getPublicSoundFileError({ type: 'audio/mp4; codecs=mp4a.40.2', size: MAX_PUBLIC_SOUND_BYTES }), null);
});

test('public sound import rejects non-audio, empty and oversized files', () => {
  assert.match(getPublicSoundFileError({ type: 'video/mp4', size: 1024 }) || '', /audio file/i);
  assert.match(getPublicSoundFileError({ type: 'audio/mpeg', size: 0 }) || '', /empty/i);
  assert.match(getPublicSoundFileError({ type: 'audio/mpeg', size: MAX_PUBLIC_SOUND_BYTES + 1 }) || '', /50 MB/i);
});

test('public sound duration is finite, positive and capped at ten minutes', () => {
  assert.match(getPublicSoundDurationError(Number.NaN) || '', /duration/i);
  assert.match(getPublicSoundDurationError(0) || '', /duration/i);
  assert.match(getPublicSoundDurationError(MAX_PUBLIC_SOUND_DURATION_SECONDS + 1) || '', /10 minutes/i);
  assert.equal(getPublicSoundDurationError(240), null);
});
