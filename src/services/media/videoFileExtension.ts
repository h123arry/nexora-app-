const VIDEO_EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
};

const MIME_BY_EXTENSION: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogg: 'video/ogg',
  ogv: 'video/ogg',
};

/**
 * Android's document/gallery providers sometimes return a generic MIME type
 * even when the filename identifies a supported video container. Resolve only
 * known containers; never relabel an explicitly unsupported video codec.
 */
export function getSupportedVideoMimeType(contentType: string, fileName: string): string | null {
  const normalized = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (VIDEO_EXTENSIONS[normalized]) return normalized;
  if (normalized && normalized !== 'application/octet-stream' && normalized !== 'binary/octet-stream') return null;
  const extension = String(fileName || '').toLowerCase().split('.').pop() || '';
  return MIME_BY_EXTENSION[extension] || null;
}

/** Rebuild generic Android File objects with the verified container MIME type. */
export function normalizeVideoFile(file: File): File | null {
  const mimeType = getSupportedVideoMimeType(file.type, file.name);
  if (!mimeType) return null;
  if (file.type === mimeType) return file;
  return new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
}

/** Keep the stored filename extension aligned with the validated media MIME type. */
export function videoFileExtension(contentType: string): string | null {
  const normalized = String(contentType || '').split(';')[0].trim().toLowerCase();
  return VIDEO_EXTENSIONS[normalized] || null;
}
