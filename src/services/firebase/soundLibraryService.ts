import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { uploadMediaFile } from './storageService';\nimport { apiRequestUrl } from '../../lib/apiBaseUrl';
import { auth, db, storage } from './config';

export type NexoraSound = {
  id: string;
  ownerId: string;
  creatorUsername: string;
  creatorName: string;
  creatorAvatar: string;
  title: string;
  audioPath: string;\n  audioMediaId?: string;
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
const ALLOWED_AUDIO = new Set(['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'audio/opus', 'audio/flac']);

function requireOwner(uid: string) {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Sign in to manage sounds on this account.');
}
function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.filter((tag): tag is string => typeof tag === 'string')
    .map(tag => tag.trim().replace(/^#/, '').toLowerCase()).filter(tag => /^[a-z0-9_-]{1,30}$/.test(tag)))].slice(0, 12);
}
function validateSound(file: File, durationSeconds: number) {
  const type = file.type.toLowerCase().split(';')[0].trim();
  if (!type.startsWith('audio/') || !ALLOWED_AUDIO.has(type)) throw new Error('Choose a supported audio file: MP3, M4A, AAC, WAV, OGG, OPUS or FLAC.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_SOUND_BYTES) throw new Error('Sound files must be between 1 byte and 100 MB.');
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > MAX_SOUND_SECONDS) throw new Error('Sound duration must be between 1 second and 30 minutes.');
}
export async function publishNexoraSound(input: {
  uid: string; file: File; durationSeconds: number; title: string; rightsConfirmed: boolean;
  creatorUsername: string; creatorName: string; creatorAvatar: string; tags?: string[];
}): Promise<NexoraSound> {
  requireOwner(input.uid);
  validateSound(input.file, input.durationSeconds);
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new Error('Give your sound a title before publishing.');
  const contentType = input.file.type.toLowerCase().split(';')[0].trim();
  const soundRef = await addDoc(collection(db, 'sounds'), {
    ownerId: input.uid, creatorUsername: input.creatorUsername.slice(0, 40),
    creatorName: input.creatorName.slice(0, 80), creatorAvatar: input.creatorAvatar.slice(0, 1000),
    title, audioPath: '', contentType, size: input.file.size,
    durationSeconds: Math.round(input.durationSeconds), tags: normalizeTags(input.tags),
    status: 'draft', rightsConfirmedAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  const audioPath = `sounds/${input.uid}/${soundRef.id}/original`;
  try {
    await uploadBytes(ref(storage, audioPath), input.file, {
      contentType,
      customMetadata: { ownerId: input.uid, soundId: soundRef.id },
    });
    await updateDoc(soundRef, { audioPath, status: 'published', updatedAt: serverTimestamp() });
  } catch (error) {
    await deleteObject(ref(storage, audioPath)).catch(() => undefined);
    throw error;
  }
  return {
    id: soundRef.id, ownerId: input.uid, creatorUsername: input.creatorUsername,
    creatorName: input.creatorName, creatorAvatar: input.creatorAvatar, title,
    audioPath, contentType, size: input.file.size,
    durationSeconds: Math.round(input.durationSeconds), tags: normalizeTags(input.tags), status: 'published',
  };
}
export async function listNexoraSounds(search = '', maxItems = 40): Promise<NexoraSound[]> {
  const safeLimit = Math.min(60, Math.max(1, Math.floor(maxItems)));
  const snapshot = await getDocs(query(collection(db, 'sounds'), where('status', '==', 'published'), orderBy('createdAt', 'desc'), limit(safeLimit)));
  const term = search.trim().toLowerCase();
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() } as NexoraSound))
    .filter(sound => !term || sound.title.toLowerCase().includes(term)
      || sound.creatorUsername.toLowerCase().includes(term)
      || sound.tags.some(tag => tag.includes(term)));
}
export async function getNexoraSound(soundId: string): Promise<NexoraSound | null> {
  if (!soundId || soundId.length > 150 || soundId.includes('/')) return null;
  const snapshot = await getDoc(doc(db, 'sounds', soundId));
  if (!snapshot.exists() || snapshot.get('status') !== 'published') return null;
  return { id: snapshot.id, ...snapshot.data() } as NexoraSound;
}
export async function getNexoraSoundUrl(sound: Pick<NexoraSound, 'audioPath'>): Promise<string> {
  if (!sound.audioPath || !sound.audioPath.startsWith('sounds/')) throw new Error('This sound is not available.');
  const soundId = (sound as { id?: string }).id;
  if (!soundId || !auth.currentUser) throw new Error('Sign in to play this sound.');
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(apiRequestUrl(`/api/sounds/${encodeURIComponent(soundId)}/audio`), {
    headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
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
  const audioPath = snapshot.get('audioPath');
  await updateDoc(soundRef, { status: 'removed', updatedAt: serverTimestamp() });
  if (typeof audioPath === 'string' && audioPath.startsWith(`sounds/${uid}/`)) {
    await deleteObject(ref(storage, audioPath)).catch(() => undefined);
  }
}
