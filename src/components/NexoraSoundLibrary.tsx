import React, { useEffect, useState } from 'react';
import { Music2, Search, X, Play, Upload, Loader2 } from 'lucide-react';
import { getNexoraSoundUrl, listNexoraSoundsPage, publishNexoraSound, type NexoraSound, type NexoraSoundCursor } from '../services/firebase/soundLibraryService';

type Props = {
  uid: string;
  creatorUsername: string;
  creatorName: string;
  creatorAvatar: string;
  currentSoundtrack: Blob | null;
  currentDurationSeconds: number;
  onUse: (sound: NexoraSound, audio: Blob) => void;
  onClose: () => void;
};
function soundTimestampMillis(value: unknown): number {
  if (!value || typeof value !== 'object') return 0;
  const timestamp = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
  if (typeof timestamp.toMillis === 'function') return timestamp.toMillis();
  const seconds = typeof timestamp.seconds === 'number' ? timestamp.seconds : timestamp._seconds;
  return typeof seconds === 'number' ? seconds * 1000 : 0;
}

export default function NexoraSoundLibrary(props: Props) {
  const [sounds, setSounds] = useState<NexoraSound[]>([]);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cursor, setCursor] = useState<NexoraSoundCursor>(null);
  const [hasMore, setHasMore] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [message, setMessage] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewId, setPreviewId] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');

  const refresh = async () => {
    setLoading(true);
    setMessage('');
    setCursor(null);
    setHasMore(false);
    try {
      const page = await listNexoraSoundsPage(null, 40);
      setSounds(page.sounds);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sounds could not be loaded.');
    } finally {
      setLoading(false);
    }
  };
  const loadMore = async () => {
    if (!cursor || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const page = await listNexoraSoundsPage(cursor, 40);
      setSounds(previous => {
        const known = new Set(previous.map(sound => sound.id));
        return [...previous, ...page.sounds.filter(sound => !known.has(sound.id))]
          .sort((a, b) => soundTimestampMillis(b.createdAt) - soundTimestampMillis(a.createdAt));
      });
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'More sounds could not be loaded. Please retry.');
    } finally {
      setLoadingMore(false);
    }
  };
  useEffect(() => { void refresh(); }, []);
  const term = search.trim().toLowerCase().replace(/^[@#]/, '');
  const visibleSounds = term
    ? sounds.filter(sound => String(sound.title || '').toLowerCase().includes(term)
      || String(sound.creatorUsername || '').toLowerCase().includes(term)
      || String(sound.creatorName || '').toLowerCase().includes(term)
      || (Array.isArray(sound.tags) && sound.tags.some(tag => String(tag).toLowerCase().includes(term))))
    : sounds;
  useEffect(() => () => { if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  // Fetch audio only when a creator previews or selects a sound; keep catalogue browsing metadata-only.
  const previewSound = async (sound: NexoraSound) => {
    if (previewId === sound.id) {
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
      setPreviewId(''); setPreviewUrl('');
      return;
    }
    setBusyId(sound.id); setMessage('');
    try {
      const url = await getNexoraSoundUrl(sound);
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
      setPreviewId(sound.id); setPreviewUrl(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'This sound could not be previewed.');
    } finally { setBusyId(''); }
  };
  const useSound = async (sound: NexoraSound) => {
    setBusyId(sound.id); setMessage('');
    try {
      const url = await getNexoraSoundUrl(sound);
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('This sound could not be loaded. Try again.');
        const audio = await response.blob();
        if (!audio.size) throw new Error('This sound file is empty.');
        props.onUse(sound, audio);
        props.onClose();
      } finally { URL.revokeObjectURL(url); }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'This sound could not be used.');
    } finally { setBusyId(''); }
  };
  const publish = async () => {
    const currentSoundtrack = props.currentSoundtrack;
    if (!currentSoundtrack) { setMessage('Import a sound first, then publish it here.'); return; }
    const file = new File([currentSoundtrack], title.trim() || 'nexora-soundtrack', { type: currentSoundtrack.type || 'audio/mpeg' });
    setPublishing(true); setUploadProgress(0); setMessage('');
    try {
      const sound = await publishNexoraSound({
        uid: props.uid, file, durationSeconds: props.currentDurationSeconds, rightsConfirmed,
        title, creatorUsername: props.creatorUsername, creatorName: props.creatorName,
        creatorAvatar: props.creatorAvatar, tags: tags.split(','),
        onProgress: progress => setUploadProgress(Math.max(0, Math.min(100, progress))),
      });
      setTitle(''); setTags(''); setRightsConfirmed(false);
      setMessage('Your sound is published and available to other creators.');
      await refresh();
      setSounds(previous => [sound, ...previous.filter(item => item.id !== sound.id)]);
      props.onUse(sound, currentSoundtrack);
      props.onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Your sound could not be published.');
    } finally { setPublishing(false); setUploadProgress(0); }
  };

  return <div className="fixed inset-0 z-[180] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-label="NEXORA sound library">
    <section className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-[#34265E] bg-[#090714] shadow-2xl sm:rounded-3xl">
      <header className="flex items-center justify-between gap-3 border-b border-[#292244] px-4 py-4 sm:px-6">
        <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-violet-300">NEXORA SOUNDS</p><h2 className="text-lg font-black">Sound library</h2><p className="mt-1 text-[11px] text-[#A39BBF]">Discover sounds from creators and use them in your videos.</p></div>
        <button type="button" onClick={props.onClose} aria-label="Close sound library" className="rounded-full border border-[#34265E] p-2 text-[#D7CCF7]"><X size={17}/></button>
      </header>
      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        {props.currentSoundtrack && <section className="rounded-2xl border border-[#34265E] bg-[#100C20] p-4">
          <div className="mb-3 flex items-center gap-2"><Upload size={15}/><h3 className="text-sm font-bold">Publish your imported sound</h3></div>
          <input value={title} onChange={event => setTitle(event.target.value)} maxLength={80} placeholder="Sound title" aria-label="Sound title" className="mb-2 w-full rounded-xl border border-[#34265E] bg-[#090714] px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400"/>
          <input value={tags} onChange={event => setTags(event.target.value)} placeholder="Tags, separated by commas" aria-label="Sound tags" className="mb-3 w-full rounded-xl border border-[#34265E] bg-[#090714] px-3 py-2.5 text-sm text-white outline-none focus:border-violet-400"/>
          <label className="mb-3 flex items-start gap-2 text-[11px] leading-relaxed text-[#B9B1CC]"><input type="checkbox" checked={rightsConfirmed} onChange={event => setRightsConfirmed(event.target.checked)} className="mt-0.5 accent-violet-500"/> I own this audio or have permission to publish it and let other creators use it.</label>
          <button type="button" onClick={() => void publish()} disabled={publishing || !title.trim() || !rightsConfirmed} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40">{publishing ? <Loader2 size={14} className="animate-spin"/> : <Upload size={14}/>} {publishing ? `Publishing ${uploadProgress}%` : 'Publish sound for everyone'}</button>
          {publishing && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-violet-500 transition-all" style={{width: `${uploadProgress}%`}}/></div>}
        </section>}
        <label className="flex items-center gap-2 rounded-xl border border-[#34265E] bg-[#100C20] px-3 py-2.5"><Search size={16} className="text-[#A39BBF]"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search sounds, creators or tags" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none"/></label>
        {message && <p role="status" className="text-xs text-violet-200">{message}</p>}
        {loading ? <div className="py-8 text-center text-xs text-[#A39BBF]">Loading sounds…</div> : visibleSounds.length ? <div className="space-y-2">{visibleSounds.map(sound => <article key={sound.id} className="rounded-2xl border border-[#292244] bg-[#100C20] p-3">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#211A36]">{sound.creatorAvatar ? <img src={sound.creatorAvatar} alt="" className="h-full w-full object-cover"/> : <Music2 size={18}/>}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{sound.title}</p><p className="truncate text-[10px] text-[#A39BBF]">Original sound · @{sound.creatorUsername} · {Math.floor(sound.durationSeconds/60)}:{String(sound.durationSeconds%60).padStart(2,'0')}</p><p className="truncate text-[10px] text-[#8E88A7]">{sound.tags.map(tag => '#'+tag).join(' ')}</p></div>
            <button type="button" onClick={() => void previewSound(sound)} disabled={!!busyId} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#34265E] px-3 py-2 text-[11px] font-bold text-[#D7CCF7] disabled:opacity-40">{busyId===sound.id ? <Loader2 size={13} className="animate-spin"/> : <Play size={13}/>} Preview</button>
            <button type="button" onClick={() => void useSound(sound)} disabled={!!busyId} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3 py-2 text-[11px] font-bold text-violet-100 disabled:opacity-40">{busyId===sound.id ? <Loader2 size={13} className="animate-spin"/> : <Music2 size={13}/>} Use sound</button>
          </div>
          {previewId===sound.id && previewUrl && <audio key={sound.id} src={previewUrl} controls autoPlay preload="metadata" className="mt-3 w-full"/>}
        </article>)}</div> : <div className="py-8 text-center"><Music2 size={25} className="mx-auto mb-2 text-[#756A91]"/><p className="text-sm font-bold">No sounds found</p><p className="mt-1 text-xs text-[#A39BBF]">{term && hasMore ? 'Load more to search older sounds.' : 'Be the first to publish a sound for the community.'}</p></div>}
        {hasMore && <button type="button" onClick={() => void loadMore()} disabled={loadingMore || loading} className="w-full rounded-xl border border-[#34265E] px-4 py-3 text-xs font-semibold text-violet-200 hover:bg-violet-500/10 disabled:opacity-45">{loadingMore ? 'Loading more sounds…' : term ? 'Load more sounds to continue search' : 'Load more sounds'}</button>}
      </div>
    </section>
  </div>;
}
