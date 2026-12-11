export type VideoDownloadSnapshot = {
  postId: string;
  progress: number;
  statusText: string;
  status: 'downloading' | 'complete' | 'failed';
};

type Listener = () => void;
let snapshot: VideoDownloadSnapshot | null = null;
const listeners = new Set<Listener>();
let clearTimer: ReturnType<typeof setTimeout> | null = null;

function emit() { listeners.forEach(listener => listener()); }

export function subscribeVideoDownload(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getVideoDownloadSnapshot() { return snapshot; }

export function beginVideoDownload(postId: string, statusText = 'Preparing video…'): boolean {
  if (snapshot?.status === 'downloading') return false;
  if (clearTimer) clearTimeout(clearTimer);
  snapshot = { postId, progress: 1, statusText, status: 'downloading' };
  emit();
  return true;
}

export function updateVideoDownload(progress: number, statusText: string) {
  if (snapshot?.status !== 'downloading') return;
  snapshot = { ...snapshot, progress: Math.max(0, Math.min(99, Math.round(progress))), statusText };
  emit();
}

export function finishVideoDownload(success: boolean, statusText: string) {
  if (snapshot?.status !== 'downloading') return;
  snapshot = { ...snapshot, progress: success ? 100 : snapshot.progress, statusText, status: success ? 'complete' : 'failed' };
  emit();
  clearTimer = setTimeout(() => { snapshot = null; clearTimer = null; emit(); }, 2600);
}
