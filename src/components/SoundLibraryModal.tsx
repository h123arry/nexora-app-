import React, { useEffect, useMemo, useState } from 'react';
import { Music2, Search, Upload, Play, Pause, X, Check, LoaderCircle } from 'lucide-react';
import { getPublicSounds, publishOriginalSound, type NexoraSound } from '../services/firebase/soundLibraryService';

type Props = {
  currentUser: { id: string; name?: string; username?: string; avatar?: string };
  onClose: () => void;
  onUseSound: (sound: NexoraSound) => void;
  initialSoundId?: string;
};

export default function SoundLibraryModal({ currentUser, onClose, onUseSound, initialSoundId }: Props) {
  const [sounds, setSounds] = useState<NexoraSound[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    void getPublicSounds(100).then(items => { if (live) { setSounds(items); const target = items.find(item => item.id === initialSoundId); if (target) setSearch(target.title); } })
      .catch(() => { if (live) setError('Sounds could not be loaded. Check your connection and try again.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  useEffect(() => () => { audio?.pause(); }, [audio]);

  const visibleSounds = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return sounds;
    return sounds.filter(sound => [sound.title, sound.creatorName, sound.creatorUsername].some(value => value.toLowerCase().includes(term)));
  }, [sounds, search]);

  const togglePreview = (sound: NexoraSound) => {
    if (activeId === sound.id) { audio?.pause(); setActiveId(null); setAudio(null); return; }
    audio?.pause();
    const next = new Audio(sound.audioUrl);
    next.onended = () => { setActiveId(null); setAudio(null); };
    next.onerror = () => { setError('This sound could not be played right now.'); setActiveId(null); setAudio(null); };
    setAudio(next);
    setActiveId(sound.id);
    void next.play().catch(() => { setError('Tap play again to preview this sound.'); setActiveId(null); setAudio(null); });
  };

  const publish = async () => {
    if (!file || publishing) return;
    setPublishing(true);
    setError('');
    try {
      const sound = await publishOriginalSound({
        file,
        title,
        creatorName: currentUser.name || currentUser.username || 'NEXORA creator',
        creatorUsername: currentUser.username || '',
        creatorAvatar: currentUser.avatar || '',
      });
      setSounds(current => [sound, ...current]);
      setFile(null);
      setTitle('');
      onUseSound(sound);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'This sound could not be published.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[220] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label="Sound library" className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#080D18] text-white shadow-2xl sm:rounded-3xl" onClick={event => event.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-violet-500/15 text-violet-200"><Music2 size={19}/></div><div><h2 className="text-base font-semibold">Sounds</h2><p className="text-xs text-white/50">Discover sounds or publish your own</p></div></div>
          <button type="button" onClick={onClose} aria-label="Close sound library" className="rounded-full p-2 text-white/60 hover:bg-white/10"><X size={19}/></button>
        </header>
        <div className="space-y-3 border-b border-white/10 p-4">
          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3"><Search size={16} className="text-white/40"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search sounds or creators" className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35"/></label>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <input value={title} onChange={event => setTitle(event.target.value)} maxLength={80} placeholder="Name your original sound" className="min-w-0 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm outline-none focus:border-violet-400/60"/>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-white/75 hover:bg-white/5"><Upload size={15}/> Import<input type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/webm,audio/ogg,audio/aac,.mp3,.m4a,.wav,.webm,.ogg,.aac" className="hidden" onChange={event => { const next = event.target.files?.[0] || null; setFile(next); event.target.value = ''; }}/></label>
          </div>
          {file && <div className="flex items-center justify-between gap-3 text-xs text-white/60"><span className="min-w-0 truncate">{file.name}</span><button type="button" onClick={() => void publish()} disabled={!title.trim() || publishing} className="shrink-0 rounded-lg bg-violet-600 px-3 py-2 font-semibold text-white disabled:opacity-40">{publishing ? <LoaderCircle size={15} className="animate-spin"/> : 'Publish sound'}</button></div>}
          {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {loading ? <div className="grid place-items-center py-12 text-white/45"><LoaderCircle className="animate-spin" size={22}/></div> : visibleSounds.length === 0 ? <p className="py-12 text-center text-sm text-white/45">{search ? 'No sounds match that search.' : 'No public sounds yet. Be the first to add one.'}</p> : visibleSounds.map(sound => (
            <article key={sound.id} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-white/[0.05]">
              <button type="button" onClick={() => togglePreview(sound)} aria-label={activeId === sound.id ? 'Pause preview' : 'Preview sound'} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white">{activeId === sound.id ? <Pause size={16}/> : <Play size={16}/>}</button>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{sound.title}</p><p className="truncate text-xs text-white/45">Original sound · @{sound.creatorUsername || 'creator'} · {Math.floor(sound.duration / 60)}:{String(Math.floor(sound.duration % 60)).padStart(2, '0')}</p></div>
              <button type="button" onClick={() => { audio?.pause(); onUseSound(sound); }} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-violet-600/20 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-600/30"><Check size={14}/> Use sound</button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
