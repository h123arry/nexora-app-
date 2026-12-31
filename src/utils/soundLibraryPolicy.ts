export const MAX_PUBLIC_SOUND_BYTES = 50 * 1024 * 1024;
export const MAX_PUBLIC_SOUND_DURATION_SECONDS = 10 * 60;

const SUPPORTED_SOUND_TYPES = new Set([
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/aac',
]);

export function getPublicSoundFileError(file: Pick<File, 'type' | 'size'>): string | null {
  const type = file.type.split(';')[0].trim().toLowerCase();
  if (!SUPPORTED_SOUND_TYPES.has(type)) return 'Choose an MP3, M4A, WAV, WebM, OGG or AAC audio file.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'This audio file is empty or unreadable.';
  if (file.size > MAX_PUBLIC_SOUND_BYTES) return 'Sounds must be 50 MB or smaller.';
  return null;
}

export function getPublicSoundDurationError(duration: number): string | null {
  if (!Number.isFinite(duration) || duration <= 0) return 'This audio file has no readable duration.';
  if (duration > MAX_PUBLIC_SOUND_DURATION_SECONDS) return 'Sounds must be 10 minutes or shorter.';
  return null;
}
