import React, { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { getVideoDownloadSnapshot, subscribeVideoDownload } from '../services/videoDownloadStatus';

export default function GlobalVideoDownloadStatus() {
  const download = useSyncExternalStore(subscribeVideoDownload, getVideoDownloadSnapshot, () => null);
  if (!download || typeof document === 'undefined') return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+5.15rem)] z-[10000] px-4" role="status" aria-live="polite">
      <div className="mx-auto w-full max-w-md rounded-md border border-white/10 bg-[#080D19] px-3 py-2 shadow-lg">
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-[11px] font-medium text-white">{download.statusText}</span>
          <span className="shrink-0 text-[11px] tabular-nums text-zinc-300">{download.status === 'failed' ? 'Failed' : download.progress + '%'}</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-white/10">
          <div className={'h-full transition-[width] duration-150 ' + (download.status === 'failed' ? 'bg-red-400' : 'bg-violet-500')} style={{ width: download.progress + '%' }} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
