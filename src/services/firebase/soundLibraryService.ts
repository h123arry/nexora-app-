import { deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, collection, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { auth, db } from './config';
import { deleteMediaFile, uploadMediaFile } from './storageService';

export interface NexoraSound {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorUsername: string;
  creatorAvatar: string;
  title: string;
  audioUrl: string;
  storagePath: string;
  contentType: string;
  size: number;
  duration: number;
  createdAt?: unknown;
}

export const MAX_PUBLIC_SOUND_BYTES = 50 * 1024 * 1024;
export const MAX_PUBLIC_SOUND_DURATION_SECONDS = 10 * 60;
const AUDIO_TYPES = new Set(['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/aac']);

function validateSoundFile(file: File): string | null {
  const type = file.type.split(';')[0].trim().toLowerCase();
  if (!AUDIO_TYPES.has(type)) return 'Choose an MP3, M4A, WAV, WebM, OGG or AAC audio file.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'This audio file is empty or unreadable.';
  if (file.size > MAX_PUBLIC_SOUND_BYTES) return 'Sounds must be 50 MB or smaller.';
  return null;
}

async function readDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  const audio = document.createElement('audio');
  audio.preload = 'metadata';
  try {
    return await new Promise<number>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Audio metadata took too long to load. Try another file.')), 10000);
      audio.onloadedmetadata = () => { window.clearTimeout(timeout); resolve(audio.duration); };
      audio.onerror = () => { window.clearTimeout(timeout); reject(new Error('This audio file could not be decoded.')); };
      audio.src = url;
      audio.load();
    });
  } finally {
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  }
}

export async function publishOriginalSound(input: {
  file: File;
  title: string;
  creatorName: string;
  creatorUsername: string;
  creatorAvatar: string;
}): Promise<NexoraSound> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to publish a sound.');
  const title = input.title.trim();
  if (!title || title.length > 80) throw new Error('Give your sound a title of 1 to 80 characters.');
  const fileError = validateSoundFile(input.file);
  if (fileError) throw new Error(fileError);
  const duration = await readDuration(input.file);
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('This audio file has no readable duration.');
  if (duration > MAX_PUBLIC_SOUND_DURATION_SECONDS) throw new Error('Sounds must be 10 minutes or shorter.');

  const uploaded = await uploadMediaFile({
    file: input.file,
    userId: user.uid,
    metadata: { purpose: 'public-sound' },
  });
  const sound: NexoraSound = {
    id: uploaded.mediaId,
    creatorId: user.uid,
    creatorName: input.creatorName.slice(0, 80),
    creatorUsername: input.creatorUsername.replace(/^@/, '').slice(0, 30),
    creatorAvatar: input.creatorAvatar.slice(0, 2048),
    title,
    audioUrl: uploaded.downloadUrl,
    storagePath: uploaded.storagePath,
    contentType: uploaded.contentType,
    size: uploaded.size,
    duration,
  };
  try {
    await setDoc(doc(db, 'sounds', sound.id), { ...sound, createdAt: serverTimestamp() });
    return sound;
  } catch (error) {
    await deleteMediaFile(uploaded.storagePath).catch(() => undefined);
    throw error;
  }
}

export async function getPublicSounds(maxItems = 60): Promise<NexoraSound[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(maxItems)));
  const snapshot = await getDocs(query(collection(db, 'sounds'), orderBy('createdAt', 'desc'), limit(safeLimit)));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() } as NexoraSound));
}

export async function getCreatorSounds(creatorId: string, maxItems = 60): Promise<NexoraSound[]> {
  if (!creatorId || creatorId.length > 128) return [];
  const safeLimit = Math.max(1, Math.min(100, Math.floor(maxItems)));
  const snapshot = await getDocs(query(collection(db, 'sounds'), where('creatorId', '==', creatorId), orderBy('createdAt', 'desc'), limit(safeLimit)));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() } as NexoraSound));
}

export async function getPublicSound(soundId: string): Promise<NexoraSound | null> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(soundId)) return null;
  const snapshot = await getDoc(doc(db, 'sounds', soundId));
  return snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as NexoraSound) : null;
}

export async function deleteOwnSound(soundId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to manage your sounds.');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(soundId)) throw new Error('This sound could not be found.');
  const reference = doc(db, 'sounds', soundId);
  const snapshot = await getDoc(reference);
  if (!snapshot.exists() || snapshot.data().creatorId !== user.uid) throw new Error('You can only remove sounds you published.');
  const storagePath = String(snapshot.data().storagePath || '');
  await deleteDoc(reference);
  if (storagePath) await deleteMediaFile(storagePath);
}
