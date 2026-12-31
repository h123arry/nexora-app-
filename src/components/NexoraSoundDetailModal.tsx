import React, { useEffect, useState } from 'react';
import { Music2, X, Loader2, Plus } from 'lucide-react';
import { getNexoraSound, getNexoraSoundUrl, type NexoraSound } from '../services/firebase/soundLibraryService';

export default function NexoraSoundDetailModal({ soundId, onClose, onUse }: {
  soundId: string;
  onClose: () => void;
  onUse: (sound: NexoraSound, audio: Blob) => void;
}) {
  const [sound, setSound] = useState<NexoraSound | null>(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [using, setUsing] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const item = await getNexoraSound(soundId);
        if (!item) throw new Error('This sound is no longer available.');
        const url = await getNexoraSoundUrl(item);
        if (active) { setSound(item); setAudioUrl(url); }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'This sound could not be loaded.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [soundId]);\n  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);
  const useSound = async () => {
    if (!sound || !audioUrl) return;
    setUsing(true); setError('');
    try {
      const response = await fetch(audioUrl);
      if (!response.ok) throw new Error('This sound could not be downloaded for your Studio project.');
      const blob = await response.blob();
      if (!blob.size) throw new Error('This sound file is empty.');
      onUse(sound, blob);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'This sound could not be used.');
    } finally { setUsing(false); }
  };
  return <div className="fixed inset-0 z-[190] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-label="Sound details">
    <section className="w-full max-w-md overflow-hidden rounded-t-3xl border border-[#34265E] bg-[#090714] shadow-2xl sm:rounded-3xl">
      <header className="flex items-center justify-between border-b border-[#292244] px-4 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-violet-300">NEXORA SOUNDS</p><h2 className="text-lg font-black">Sound details</h2></div><button type="button" onClick={onClose} aria-label="Close sound details" className="rounded-full border border-[#34265E] p-2 text-[#D7CCF7]"><X size={17}/></button></header>
      <div className="space-y-4 p-5">
        {loading ? <div className="py-10 text-center text-xs text-[#A39BBF]"><Loader2 size={22} className="mx-auto mb-2 animate-spin"/>Loading sound…</div> : error && !sound ? <p role="alert" className="py-8 text-center text-sm text-rose-300">{error}</p> : sound && <>
          <div className="flex items-center gap-4"><div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#211A36]">{sound.creatorAvatar ? <img src={sound.creatorAvatar} alt="" className="h-full w-full object-cover"/> : <Music2 size={25}/>}</div><div className="min-w-0"><h3 className="truncate text-base font-black">{sound.title}</h3><p className="mt-1 text-xs text-[#A39BBF]">Original sound by @{sound.creatorUsername}</p><p className="mt-1 text-[10px] text-[#8E88A7]">{Math.floor(sound.durationSeconds/60)}:{String(sound.durationSeconds%60).padStart(2,'0')} · {sound.tags.map(tag=>'#'+tag).join(' ')}</p></div></div>
          <audio src={audioUrl} controls preload="metadata" className="w-full"/>
          <button type="button" onClick={()=>void useSound()} disabled={using} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{using ? <Loader2 size={16} className="animate-spin"/> : <Plus size={16}/>} Use this sound</button>
          <p className="text-center text-[10px] text-[#8E88A7]">The original creator will stay credited when you publish.</p>
          {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
        </>}
      </div>
    </section>
  </div>;
}
