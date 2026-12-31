import { addDoc, collection, doc, getDoc, getDocs, limit, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { auth, db } from './config';
import { uploadMediaFile } from './storageService';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

export type NexoraSound = {
  id: string;
  ownerId: string;
  creatorUsername: string;
  creatorName: string;
  creatorAvatar: string;
  title: string;
  audioPath: string;
  audioMediaId?: string;
  contentType: string;
  size: number;
  durationSeconds: number;
  tags: string[];
  status: 'draft' | 'published' | 'removed';
  createdAt?: unknown;
  updatedAt?: unknown;
};

const MAX_SOUND_BYTES = 50 * 1024 * 1024;
const MAX_SOUND_SECONDS = 30 * 60;
const ALLOWED_AUDIO = new Set(['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/opus', 'audio/flac', 'audio/x-flac', 'audio/x-m4a', 'audio/3gpp']);

function requireOwner(uid: string): void {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Sign in to manage sounds on this account.');
}
function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.filter((tag): tag is string => typeof tag === 'string')
    .map(tag => tag.trim().replace(/^#/, '').toLowerCase()).filter(tag => /^[a-z0-9_-]{1,30}$/.test(tag)))].slice(0, 12);
}
function validateSound(file: File, durationSeconds: number): void {
  const type = file.type.toLowerCase().split(';')[0].trim();
  if (!type.startsWith('audio/') || !ALLOWED_AUDIO.has(type)) throw new Error('Choose a supported audio file: MP3, M4A, AAC, WAV, OGG, OPUS or FLAC.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_SOUND_BYTES) throw new Error('Sound files must be between 1 byte and 50 MB.');
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > MAX_SOUND_SECONDS) throw new Error('Sound duration must be between 1 second and 30 minutes.');
}
export async function publishNexoraSound(input: {
  uid: string; file: File; durationSeconds: number; title: string; rightsConfirmed: boolean;
  creatorUsername: string; creatorName: string; creatorAvatar: string; tags?: string[]; onProgress?: (progress: number) => void;
}): Promise<NexoraSound> {
  requireOwner(input.uid);
  if (input.rightsConfirmed !== true) throw new Error('Confirm that you own this audio or have permission to publish and share it.');
  validateSound(input.file, input.durationSeconds);
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new Error('Give your sound a title before publishing.');
  const contentType = input.file.type.toLowerCase().split(';')[0].trim();
  const soundRef = await addDoc(collection(db, 'sounds'), {
    ownerId: input.uid,
    creatorUsername: input.creatorUsername.slice(0, 40),
    creatorName: input.creatorName.slice(0, 80),
    creatorAvatar: input.creatorAvatar.slice(0, 1000),
    title, audioPath: '', audioMediaId: '',
    contentType, size: input.file.size,
    durationSeconds: Math.round(input.durationSeconds),
    tags: normalizeTags(input.tags),
    status: 'draft',
    rightsConfirmedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    const uploaded = await uploadMediaFile({
      file: input.file,
      userId: input.uid,
      fileName: input.file.name,
      metadata: { purpose: 'sound' },
      onProgress: input.onProgress,
    });
    await updateDoc(soundRef, {
      audioPath: uploaded.storagePath,
      audioMediaId: uploaded.mediaId,
      status: 'published',
      updatedAt: serverTimestamp(),
    });
    return {
      id: soundRef.id, ownerId: input.uid,
      creatorUsername: input.creatorUsername, creatorName: input.creatorName,
      creatorAvatar: input.creatorAvatar, title,
      audioPath: uploaded.storagePath, audioMediaId: uploaded.mediaId,
      contentType: uploaded.contentType, size: uploaded.size,
      durationSeconds: Math.round(input.durationSeconds),
      tags: normalizeTags(input.tags), status: 'published',
    };
  } catch (error) {
    // Keep the draft record private for diagnosis/retry; it cannot be discovered or played.
    throw error;
  }
}
function soundCreatedAtMillis(value: unknown): number {
  if (!value || typeof value !== 'object') return 0;
  const timestamp = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis();
  const seconds = typeof timestamp.seconds === 'number' ? timestamp.seconds : timestamp._seconds;
  return typeof seconds === 'number' ? seconds * 1000 : 0;
}
export async function listNexoraSounds(search = '', maxItems = 60): Promise<NexoraSound[]> {
  const safeLimit = Math.min(60, Math.max(1, Math.floor(maxItems)));
  const snapshot = await getDocs(query(
    collection(db, 'sounds'),
    where('status', '==', 'published'),
    limit(safeLimit),
  ));
  const term = search.trim().toLowerCase().replace(/^[@#]/, '');
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() } as NexoraSound))
    .sort((a, b) => soundCreatedAtMillis(b.createdAt) - soundCreatedAtMillis(a.createdAt))
    .filter(sound => !term
      || String(sound.title || '').toLowerCase().includes(term)
      || String(sound.creatorUsername || '').toLowerCase().includes(term)
      || (Array.isArray(sound.tags) && sound.tags.some(tag => tag.includes(term))));
}
export type NexoraSoundCursor = string | null;
export interface NexoraSoundPage {
  sounds: NexoraSound[];
  nextCursor: NexoraSoundCursor;
  hasMore: boolean;
}

/**
 * Fetch a bounded, newest-first public catalogue page through the authenticated
 * server endpoint. The server filters private drafts before returning data and
 * uses a single-field createdAt index, avoiding client-side composite indexes.
 */
export async function listNexoraSoundsPage(cursor: NexoraSoundCursor = null, maxItems = 40): Promise<NexoraSoundPage> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to discover sounds.');
  const safeLimit = Math.min(60, Math.max(1, Math.floor(maxItems)));
  const params = new URLSearchParams({ limit: String(safeLimit) });
  if (cursor) params.set('cursor', cursor);
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl(`/api/sounds?${params.toString()}`), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: unknown };
    throw new Error(typeof payload.error === 'string' ? payload.error : 'Sounds could not be loaded. Please retry.');
  }
  const payload = await response.json() as { sounds?: unknown; nextCursor?: unknown; hasMore?: unknown };
  return {
    sounds: Array.isArray(payload.sounds) ? payload.sounds as NexoraSound[] : [],
    nextCursor: typeof payload.nextCursor === 'string' ? payload.nextCursor : null,
    hasMore: payload.hasMore === true,
  };
}

export async function getNexoraSound(soundId: string): Promise<NexoraSound | null> {
  if (!soundId || soundId.length > 150 || soundId.includes('/')) return null;
  const snapshot = await getDoc(doc(db, 'sounds', soundId));
  if (!snapshot.exists() || snapshot.get('status') !== 'published') return null;
  return { id: snapshot.id, ...snapshot.data() } as NexoraSound;
}
export async function getNexoraSoundUrl(sound: Pick<NexoraSound, 'id' | 'audioPath'>): Promise<string> {
  if (!sound.audioPath || !sound.audioPath.startsWith('users/')) throw new Error('This sound is not available.');
  if (!sound.id || !auth.currentUser) throw new Error('Sign in to play this sound.');
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(apiRequestUrl(`/api/sounds/${encodeURIComponent(sound.id)}/audio`), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('This sound is not available right now.');
  const blob = await response.blob();
  if (!blob.size) throw new Error('This sound file is empty.');
  return URL.createObjectURL(blob);
}
export async function removeNexoraSound(uid: string, soundId: string): Promise<void> {
  requireOwner(uid);
  const soundRef = doc(db, 'sounds', soundId);
  const snapshot = await getDoc(soundRef);
  if (!snapshot.exists() || snapshot.get('ownerId') !== uid) throw new Error('You can only remove your own sounds.');
  await updateDoc(soundRef, { status: 'removed', updatedAt: serverTimestamp() });
}
