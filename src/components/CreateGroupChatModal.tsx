import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Users, X, Plus, Check, Camera, ArrowLeft, ArrowRight, ImagePlus } from 'lucide-react';
import type { User } from '../types';
import { getTranslations } from '../utils/translations';
import { uploadMediaFile } from '../services/firebase/storageService';

interface Props {
  isOpen: boolean;
  currentUserId: string;
  creators: User[];
  onClose: () => void;
  onCreate: (name: string, description: string, participantIds: string[], groupPhotoUrl?: string) => Promise<void>;
  locale?: string;
}

const MAX_GROUP_PHOTO_BYTES = 12 * 1024 * 1024;
const GROUP_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

export default function CreateGroupChatModal({ isOpen, currentUserId, creators, onClose, onCreate, locale = 'en' }: Props) {
  const copy = getTranslations(locale);
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewBitmap, setPhotoPreviewBitmap] = useState<ImageBitmap | null>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const photoPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoSummaryCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const candidates = useMemo(() => creators
    .filter(user => user.id !== currentUserId)
    .filter(user => !search.trim() || user.name.toLowerCase().includes(search.toLowerCase()) || user.username.toLowerCase().includes(search.toLowerCase()))
    .slice(0, 100), [creators, currentUserId, search]);

  useEffect(() => {
    let cancelled = false;
    let bitmap: ImageBitmap | null = null;
    if (!photoFile || typeof createImageBitmap !== 'function') {
      setPhotoPreviewBitmap(null);
      return;
    }
    createImageBitmap(photoFile).then(nextBitmap => {
      bitmap = nextBitmap;
      if (cancelled) {
        nextBitmap.close();
        return;
      }
      setPhotoPreviewBitmap(nextBitmap);
    }).catch(() => setPhotoPreviewBitmap(null));
    return () => {
      cancelled = true;
      bitmap?.close();
    };
  }, [photoFile]);

  useEffect(() => {
    if (!photoPreviewBitmap) return;
    const drawPreview = (canvas: HTMLCanvasElement | null) => {
      const context = canvas?.getContext('2d');
      if (!canvas || !context) return;
      const side = Math.min(photoPreviewBitmap.width, photoPreviewBitmap.height);
      const sourceX = (photoPreviewBitmap.width - side) / 2;
      const sourceY = (photoPreviewBitmap.height - side) / 2;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(photoPreviewBitmap, sourceX, sourceY, side, side, 0, 0, canvas.width, canvas.height);
    };
    drawPreview(photoPreviewCanvasRef.current);
    drawPreview(photoSummaryCanvasRef.current);
  }, [photoPreviewBitmap, step]);

  useEffect(() => {
    if (isOpen) return;
    setStep(1);
    setError('');
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleMember = (id: string) => setSelected(current => current.includes(id)
    ? current.filter(item => item !== id)
    : current.length < 100 ? [...current, id] : current);

  const choosePhoto = (file?: File) => {
    if (!file) return;
    if (!GROUP_PHOTO_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG, WebP or AVIF image.');
      return;
    }
    if (file.size > MAX_GROUP_PHOTO_BYTES) {
      setError('Choose a group photo smaller than 12 MB.');
      return;
    }
    setError('');
    setPhotoFile(file);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || name.trim().length < 2 || selected.length < 1) return;
    setBusy(true);
    setError('');
    try {
      let groupPhotoUrl = '';
      if (photoFile) {
        const uploaded = await uploadMediaFile({
          file: photoFile,
          userId: currentUserId,
          fileName: 'group-' + Date.now() + '-photo.' + (photoFile.type === 'image/png' ? 'png' : photoFile.type === 'image/webp' ? 'webp' : photoFile.type === 'image/avif' ? 'avif' : 'jpg'),
          metadata: { purpose: 'group-photo' },
        });
        if (!uploaded.downloadUrl) throw new Error('Your group photo could not be saved. Please try again.');
        groupPhotoUrl = uploaded.downloadUrl;
      }
      await onCreate(name.trim(), description.trim(), selected, groupPhotoUrl);
      setName('');
      setDescription('');
      setPhotoFile(null);
      setSearch('');
      setSelected([]);
      setStep(1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The group could not be created. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="create-group-heading">
    <form onSubmit={submit} className="flex max-h-[min(92dvh,760px)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#090714] text-white shadow-2xl">
      <header className="shrink-0 border-b border-white/[0.08] px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-violet-500/10 text-violet-200"><Users className="h-5 w-5" /></div>
            <div><h2 id="create-group-heading" className="text-base font-bold">{copy.inboxCreateGroupHeading}</h2><p className="mt-0.5 text-[11px] text-zinc-400">{copy.inboxGroupIntro}</p></div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close group creation" className="rounded-full p-2 text-zinc-400 transition hover:bg-white/5 hover:text-white disabled:opacity-40"><X className="h-5 w-5" /></button>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2" aria-label="Group creation progress">
          <div className="space-y-1.5"><div className={step === 1 ? 'h-1 rounded-full bg-violet-400' : 'h-1 rounded-full bg-violet-400/40'} /><p className={step === 1 ? 'text-[11px] font-semibold text-white' : 'text-[11px] text-zinc-500'}>1. Group details</p></div>
          <div className="space-y-1.5"><div className={step === 2 ? 'h-1 rounded-full bg-violet-400' : 'h-1 rounded-full bg-white/10'} /><p className={step === 2 ? 'text-[11px] font-semibold text-white' : 'text-[11px] text-zinc-500'}>2. Add members</p></div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
        {step === 1 ? <section className="space-y-5">
          <div className="flex flex-col items-center rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-5">
            <button type="button" onClick={() => photoInputRef.current?.click()} className="group relative grid h-24 w-24 place-items-center overflow-hidden rounded-full border border-white/15 bg-violet-500/10 text-violet-200 transition hover:border-violet-300/60" aria-label="Choose group profile picture">
              {photoPreviewBitmap ? <canvas ref={photoPreviewCanvasRef} width={96} height={96} aria-label="Selected group profile preview" className="h-full w-full" /> : <ImagePlus className="h-8 w-8" />}
              <span className="absolute bottom-0 right-0 grid h-8 w-8 place-items-center rounded-full border-2 border-[#090714] bg-violet-600 text-white"><Camera className="h-4 w-4" /></span>
            </button>
            <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" aria-label="Upload group profile picture" onChange={event => { choosePhoto(event.target.files?.[0]); event.currentTarget.value = ''; }} />
            <p className="mt-3 text-sm font-semibold">Group picture</p>
            <p className="mt-1 text-center text-[11px] text-zinc-500">{photoFile ? photoFile.name : 'Add a photo so people can recognise your group.'}</p>
            {photoFile && <button type="button" onClick={() => setPhotoFile(null)} className="mt-2 text-[11px] font-medium text-violet-300 hover:text-white">Remove photo</button>}
          </div>

          <label className="block text-xs font-semibold text-zinc-300">Group name
            <input value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={80} required className="nx-field mt-2 w-full rounded-xl px-3.5 py-3 text-sm" placeholder="Give your group a name" />
            <span className="mt-1 block text-right text-[10px] font-normal text-zinc-500">{name.length}/80</span>
          </label>

          <label className="block text-xs font-semibold text-zinc-300">Description <span className="font-normal text-zinc-500">· optional</span>
            <textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={500} rows={4} className="nx-field mt-2 w-full resize-none rounded-xl px-3.5 py-3 text-sm leading-relaxed" placeholder="Tell members what this group is about, what you share here, and any useful context." />
            <span className="mt-1 block text-right text-[10px] font-normal text-zinc-500">{description.length}/500</span>
          </label>
        </section> : <section className="space-y-4">
          <div><h3 className="text-sm font-semibold text-white">Add people</h3><p className="mt-1 text-xs leading-relaxed text-zinc-400">Choose at least one person to start the group. You can invite more members later.</p></div>
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-white/10 bg-violet-500/10">{photoPreviewBitmap ? <canvas ref={photoSummaryCanvasRef} width={48} height={48} aria-label="" className="h-full w-full" /> : <div className="grid h-full place-items-center text-sm font-bold text-violet-200">{photoFile ? <ImagePlus className="h-5 w-5" /> : name.trim().slice(0, 1).toUpperCase() || 'N'}</div>}</div>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{name}</p><p className="truncate text-[11px] text-zinc-500">{description || 'No description added'}</p></div>
              <span className="rounded-full border border-violet-300/20 bg-violet-500/10 px-2.5 py-1 text-[10px] font-semibold text-violet-200">Preview</span>
            </div>
          </div>
          <div className="flex items-center justify-between"><label htmlFor="group-member-search" className="text-xs font-semibold text-zinc-300">Members</label><span className="text-[10px] text-zinc-500">{selected.length}/100 selected</span></div>
          <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" /><input id="group-member-search" value={search} onChange={event => setSearch(event.target.value)} className="nx-field w-full rounded-xl py-2.5 pl-9 pr-3 text-sm" placeholder="Search people" /></div>
          <div className="max-h-64 space-y-1 overflow-y-auto rounded-2xl border border-white/10 p-1">
            {candidates.length === 0 ? <p className="p-5 text-center text-xs text-zinc-500">No people found.</p> : candidates.map(user => {
              const active = selected.includes(user.id);
              return <button key={user.id} type="button" onClick={() => toggleMember(user.id)} aria-pressed={active} className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-violet-300">
                <img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(user.avatar || ''))} alt="" className="h-10 w-10 rounded-full bg-white/5 object-cover" />
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-white">{user.name}</span><span className="block truncate text-[10px] text-zinc-500">@{user.username}</span></span>
                <span className={active ? 'flex h-6 w-6 items-center justify-center rounded-full bg-violet-600 text-white' : 'flex h-6 w-6 items-center justify-center rounded-full border border-white/20 text-transparent'}><Check className="h-3.5 w-3.5" /></span>
              </button>;
            })}
          </div>
          {selected.length > 0 && <p className="text-[11px] text-zinc-400">{selected.length} {selected.length === 1 ? 'person' : 'people'} selected · You will be added as the group owner.</p>}
        </section>}

        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-400/20 bg-rose-500/[0.06] p-3 text-xs text-rose-200">{error}</p>}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.08] bg-[#090714] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        {step === 1 ? <button type="button" onClick={onClose} disabled={busy} className="rounded-xl px-4 py-2.5 text-xs font-semibold text-zinc-400 hover:bg-white/5">{copy.inboxCancel}</button> : <button type="button" onClick={() => { setError(''); setStep(1); }} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-zinc-300"><ArrowLeft className="h-3.5 w-3.5" /> Back</button>}
        {step === 1 ? <button type="button" onClick={() => { setError(''); setStep(2); }} disabled={name.trim().length < 2 || busy} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-violet-500 disabled:opacity-40">Continue <ArrowRight className="h-3.5 w-3.5" /></button> : <button type="submit" disabled={busy || name.trim().length < 2 || selected.length < 1} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-violet-500 disabled:opacity-40">{busy ? 'Creating group…' : <><Plus className="h-3.5 w-3.5" /> Create group</>}</button>}
      </footer>
    </form>
  </div>;
}
