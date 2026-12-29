import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Play, Pause, Check, CheckCheck, Pin, Trash2, Edit, Quote, MapPin, FileText, Download, Loader2, Copy, Info, Star, CheckSquare, X } from 'lucide-react';
import { ExtendedMessage } from '../types';
import RelativeTime from './RelativeTime';
import { normalizeMediaDeliveryUrl, safeMediaDeliveryUrl } from '../lib/apiBaseUrl';

const MESSAGE_REACTION_OPTIONS = ['❤️', '😂', '🥹', '😊', '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😇', '🙂', '🐶', '🐱', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🍏', '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍈', '🍒'] as const;

interface MessageBubbleProps {
  key?: React.Key;
  message: ExtendedMessage;
  isMe: boolean;
  isGrouped: boolean;
  isLastInGroup: boolean;
  partnerName?: string;
  partnerAvatar?: string;
  onViewProfile?: () => void;
  onReply: (msg: ExtendedMessage) => void;
  onRetry?: (msg: ExtendedMessage) => void;
  onCancelUpload?: (msg: ExtendedMessage) => void;
  onReact: (msgId: string, emoji: string) => void;
  onDelete: (msgId: string, forEveryone: boolean) => void;
  onEdit: (msg: ExtendedMessage) => void;
  onPin: (msg: ExtendedMessage) => void;
  searchQuery: string;
  onToggleContextMenu: (msgId: string | null) => void;
  activeContextMessageId: string | null;
  onResolveVoiceMedia: (storagePath: string) => Promise<string>;
  onLongPress: (msgId: string, e: React.MouseEvent) => void;
  
  // Voice note extension
  currentUserId: string;
  onShowReactionDetails?: (msgId: string) => void;
  isPinned: boolean;
  isSearchMatchActive?: boolean;
  groupReadCount?: number;
  groupDeliveredCount?: number;
  groupRecipientCount?: number;
  onStar?: (msg: ExtendedMessage) => void;
  onSelectMessage?: (msg: ExtendedMessage) => void;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onJumpToReply?: (messageId: string) => void;
}

export default function MessageBubble({
  message,
  isMe,
  isGrouped,
  isLastInGroup,
  partnerName,
  partnerAvatar,
  onViewProfile,
  onReply,
  onRetry,
  onCancelUpload,
  onReact,
  onDelete,
  onEdit,
  onPin,
  searchQuery,
  onToggleContextMenu,
  activeContextMessageId,
  onResolveVoiceMedia,
  onLongPress,
  currentUserId,
  onShowReactionDetails,
  isPinned,
  isSearchMatchActive = false,
  groupReadCount = 0,
  groupDeliveredCount = 0,
  groupRecipientCount = 0,
  onStar,
  onSelectMessage,
  isSelectionMode = false,
  isSelected = false,
  onJumpToReply,
}: MessageBubbleProps) {
  const [privateVoiceUrl, setPrivateVoiceUrl] = useState('');
  const [loadingPrivateVoice, setLoadingPrivateVoice] = useState(false);
  const [privateVoiceError, setPrivateVoiceError] = useState('');
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceCurrentTime, setVoiceCurrentTime] = useState(0);
  const [voiceTotalDuration, setVoiceTotalDuration] = useState(0);
  const [voicePlaybackRate, setVoicePlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [privateMediaUrl, setPrivateMediaUrl] = useState('');
  const [loadingPrivateMedia, setLoadingPrivateMedia] = useState(false);
  const [privateMediaError, setPrivateMediaError] = useState('');
  const [showMessageInfo, setShowMessageInfo] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  const lastTapAtRef = useRef(0);
  const clearLongPress = () => { if (longPressTimer.current) clearTimeout(longPressTimer.current); longPressTimer.current = null; };
  useEffect(() => () => clearLongPress(), []);
  useEffect(() => {
    const handleMessageEscape = (event: Event) => {
      if (event.defaultPrevented) return;
      if (showReactionPicker) {
        setShowReactionPicker(false);
        event.preventDefault();
        return;
      }
      if (activeContextMessageId === message.id) {
        onToggleContextMenu(null);
        event.preventDefault();
      }
    };
    window.addEventListener('nexora-message-escape', handleMessageEscape);
    return () => window.removeEventListener('nexora-message-escape', handleMessageEscape);
  }, [showReactionPicker, activeContextMessageId, message.id, onToggleContextMenu]);
  const copyMessage = async () => {
    try { await navigator.clipboard.writeText(message.customMediaData?.emoji || message.content || message.fileName || ''); window.dispatchEvent(new CustomEvent('toast', { detail: 'Message copied.' })); }
    catch { window.dispatchEvent(new CustomEvent('toast', { detail: 'Could not copy this message on this device.' })); }
    onToggleContextMenu(null);
  };
  const sharedData = message.customMediaData && typeof message.customMediaData === 'object' ? message.customMediaData as Record<string, unknown> : {};
  const openSharedPost = () => {
    const postId = [sharedData.postId, sharedData.id, sharedData.targetId].find(value => typeof value === 'string' && value.trim());
    if (typeof postId === 'string') {
      window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'feed' } }));
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('nexora-open-post', { detail: { postId } })), 100);
      return;
    }
    window.dispatchEvent(new CustomEvent('toast', { detail: 'This shared post does not include its original link.' }));
  };
  const openSharedProfile = () => {
    const profileTarget = [sharedData.userId, sharedData.creatorId, sharedData.username, sharedData.creatorUsername].find(value => typeof value === 'string' && value.trim());
    if (typeof profileTarget === 'string') { window.dispatchEvent(new CustomEvent('nexora-view-profile', { detail: { userIdOrUsername: profileTarget } })); return; }
    window.dispatchEvent(new CustomEvent('toast', { detail: 'This shared profile does not include its account link.' }));
  };
  const openSharedLocation = () => {
    const latitude = Number(sharedData.latitude); const longitude = Number(sharedData.longitude);
    const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
    const address = [sharedData.locationName, sharedData.address].filter(value => typeof value === 'string' && value.trim()).join(', ');
    const query = hasCoordinates ? String(latitude) + ',' + String(longitude) : address;
    if (!query) { window.dispatchEvent(new CustomEvent('toast', { detail: 'This shared location does not include a map destination.' })); return; }
    window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query), '_blank', 'noopener,noreferrer');
  };
  const attemptedMediaPathRef = useRef('');
  useEffect(() => () => {
    if (privateVoiceUrl) URL.revokeObjectURL(privateVoiceUrl);
  }, [privateVoiceUrl]);
  useEffect(() => () => { if (privateMediaUrl) URL.revokeObjectURL(privateMediaUrl); }, [privateMediaUrl]);
  const mediaPreviewRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const path = message.mediaStoragePath || '';
    const target = mediaPreviewRef.current;
    if (!(message.mediaType === 'image' || message.mediaType === 'video') || !path || !target || attemptedMediaPathRef.current === path) return;
    let active = true;
    const loadVisibleImage = () => {
      if (!active || attemptedMediaPathRef.current === path) return;
      attemptedMediaPathRef.current = path;
      setLoadingPrivateMedia(true);
      void onResolveVoiceMedia(path).then(url => {
        if (active) setPrivateMediaUrl(url); else URL.revokeObjectURL(url);
      }).catch(() => { if (active) setPrivateMediaError('Image unavailable. Tap to retry.'); })
        .finally(() => { if (active) setLoadingPrivateMedia(false); });
    };
    if (typeof IntersectionObserver === 'undefined') {
      loadVisibleImage();
      return () => { active = false; };
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        loadVisibleImage();
      }
    }, { rootMargin: '240px' });
    observer.observe(target);
    return () => { active = false; observer.disconnect(); };
  }, [message.mediaStoragePath, message.mediaType, onResolveVoiceMedia]);
  const loadPrivateMedia = async () => {
    if (!message.mediaStoragePath || loadingPrivateMedia) return;
    setLoadingPrivateMedia(true); setPrivateMediaError('');
    try { setPrivateMediaUrl(await onResolveVoiceMedia(message.mediaStoragePath)); }
    catch { setPrivateMediaError('This attachment is unavailable or access has expired.'); }
    finally { setLoadingPrivateMedia(false); }
  };
  
  const highlightMatch = (text: string, query: string) => {
    if (!query) return <span>{text}</span>;
    const lowerText = text.toLocaleLowerCase();
    const lowerQuery = query.toLocaleLowerCase();
    const matchIndex = lowerText.indexOf(lowerQuery);
    if (matchIndex < 0) return <span>{text}</span>;
    const matchEnd = matchIndex + query.length;
    return (
      <span>
        {text.slice(0, matchIndex)}
        <mark className="rounded bg-amber-400 px-0.5 font-semibold text-slate-950">{text.slice(matchIndex, matchEnd)}</mark>
        {text.slice(matchEnd)}
      </span>
    );
  };

  const isVoice = message.customMediaType === 'voice' || !!message.voiceDuration;
  const isUploadingAttachment = message.customMediaType === 'uploading_attachment';
  const isFullBleedMedia = Boolean(isUploadingAttachment || (message.mediaStoragePath && (message.mediaType === 'image' || message.mediaType === 'video')));
  const voiceStoragePath = message.voiceAudioUrl || message.videoUrl || message.mediaStoragePath || '';
  const voiceSource = privateVoiceUrl || (voiceStoragePath.startsWith('chats/') ? '' : voiceStoragePath);
  const formatVoiceTime = (seconds: number) => {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
  };
  const cycleVoicePlaybackRate = () => {
    const nextRate: 1 | 1.5 | 2 = voicePlaybackRate === 1 ? 1.5 : voicePlaybackRate === 1.5 ? 2 : 1;
    setVoicePlaybackRate(nextRate);
    if (voiceAudioRef.current) voiceAudioRef.current.playbackRate = nextRate;
  };
  useEffect(() => {
    const handleOtherVoicePlayback = (event: Event) => {
      const playingMessageId = (event as CustomEvent<{ messageId?: string }>).detail?.messageId;
      if (playingMessageId !== message.id && voiceAudioRef.current && !voiceAudioRef.current.paused) {
        voiceAudioRef.current.pause();
      }
    };
    window.addEventListener('nexora-voice-playback-start', handleOtherVoicePlayback);
    return () => window.removeEventListener('nexora-voice-playback-start', handleOtherVoicePlayback);
  }, [message.id]);
  const toggleVoicePlayback = async () => {
    const audio = voiceAudioRef.current;
    if (!audio) return;
    try {
      if (audio.paused) {
        window.dispatchEvent(new CustomEvent('nexora-voice-playback-start', { detail: { messageId: message.id } }));
        audio.playbackRate = voicePlaybackRate;
        await audio.play();
        setVoicePlaying(true);
      }
      else { audio.pause(); setVoicePlaying(false); }
    } catch { setPrivateVoiceError('This voice note could not be played on this device.'); }
  };
  const seekVoicePlayback = (value: number) => {
    const audio = voiceAudioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration, value));
    setVoiceCurrentTime(audio.currentTime);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      data-message-id={message.id}
      data-selection-mode={isSelectionMode ? 'true' : undefined}
      data-selected={isSelected ? 'true' : undefined}
      onClick={(event) => {
        if (!isSelectionMode) return;
        const target = event.target as HTMLElement;
        if (target.closest('button, a, input, textarea, audio, video, [role="menu"], [contenteditable="true"]')) return;
        onSelectMessage?.(message);
      }}
      className={`nx-message-item flex ${isMe ? 'justify-end' : 'justify-start'} ${isGrouped ? 'mt-0.25' : 'mt-2'} relative group/bubble ${isSelected ? 'rounded-xl bg-violet-400/10 ring-2 ring-violet-300/70 ring-offset-2 ring-offset-[#090714]' : ''} ${isSearchMatchActive ? 'rounded-xl ring-2 ring-amber-300/70 ring-offset-2 ring-offset-black' : ''}`}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.12}
      onDragEnd={(_event, info) => {
        const threshold = 72;
        if ((!isMe && info.offset.x > threshold) || (isMe && info.offset.x < -threshold)) onReply(message);
      }}
      onTouchStart={() => {
        if (isSelectionMode) { clearLongPress(); return; }
        clearLongPress();
        longPressTriggeredRef.current = false;
        longPressTimer.current = setTimeout(() => {
          longPressTriggeredRef.current = true;
          onToggleContextMenu(message.id);
          onLongPress(message.id, {} as React.MouseEvent);
        }, 520);
      }}
      onTouchEnd={() => {
        clearLongPress();
        if (isSelectionMode) { longPressTriggeredRef.current = false; lastTapAtRef.current = 0; return; }
        if (longPressTriggeredRef.current) {
          longPressTriggeredRef.current = false;
          lastTapAtRef.current = 0;
          return;
        }
        const now = Date.now();
        if (now - lastTapAtRef.current < 320) {
          setShowReactionPicker(true);
          lastTapAtRef.current = 0;
        } else lastTapAtRef.current = now;
      }}
      onTouchMove={() => { clearLongPress(); lastTapAtRef.current = 0; }}
      onTouchCancel={() => { clearLongPress(); lastTapAtRef.current = 0; }}
      onDoubleClick={(event) => { event.preventDefault(); if (!isSelectionMode) setShowReactionPicker(true); }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (isSelectionMode) return;
        longPressTriggeredRef.current = true;
        onToggleContextMenu(message.id);
        onLongPress(message.id, e);
      }}
    >
      <div className={`flex items-start gap-2 ${isFullBleedMedia ? 'max-w-[92%]' : 'max-w-[85%]'} ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
        
        {/* Avatar for incoming */}
        {!isMe && !isGrouped ? (
          onViewProfile ? (
            <button type="button" onClick={onViewProfile} aria-label={`View ${partnerName || 'sender'}'s profile`} className="shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-violet-300">
              <img
                src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(partnerAvatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100'))}
                alt=""
                className="w-7 h-7 rounded-lg object-cover border border-white/10 shadow-md"
                referrerPolicy="no-referrer"
              />
            </button>
          ) : (
            <img
              src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(partnerAvatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100'))}
              alt="Partner avatar"
              className="w-7 h-7 rounded-lg object-cover shrink-0 border border-white/10 shadow-md"
              referrerPolicy="no-referrer"
            />
          )
        ) : (
          <div className="w-7 shrink-0" />
        )}

        <div className="flex flex-col">
          {/* Display name */}
          {!isMe && !isGrouped && (
            onViewProfile ? (
              <button type="button" onClick={onViewProfile} aria-label={`View ${partnerName || 'sender'}'s profile`} className="mb-0.5 text-left text-[9px] font-mono font-extrabold text-violet-400 hover:text-violet-300 focus-visible:outline-2 focus-visible:outline-violet-300">
                {partnerName}
              </button>
            ) : (
              <span className="text-[9px] font-mono text-violet-400 font-extrabold mb-0.5 flex items-center gap-1">
                <span>{partnerName}</span>
              </span>
            )
          )}

          {/* Bubble Container */}
          <div
            className={`relative text-xs leading-relaxed group/item ${
              isFullBleedMedia
                ? 'max-w-[min(82vw,480px)] overflow-hidden rounded-xl bg-transparent p-0 shadow-none'
                : `rounded-2xl px-3.5 py-2.5 ${isMe
                    ? 'bg-gradient-to-r from-violet-600 via-[#8B5CF6] to-[#4B10F2] text-white rounded-tr-none'
                    : 'bg-[#0e0a29]/95 text-violet-100 border border-white/10 rounded-tl-none'} ${isLastInGroup ? (isMe ? 'rounded-br-sm' : 'rounded-bl-sm') : ''} shadow-lg`
            }`}
          >
            {/* Top row with Pin Indicator */}
            {(isPinned || message.isStarred) && (
              <div className="mb-1.5 flex items-center gap-1 text-[8px] font-mono font-bold uppercase tracking-wider text-yellow-300 select-none">
                {isPinned && <><Pin className="h-2.5 w-2.5 rotate-45 fill-current" /><span>Pinned</span></>}
                {message.isStarred && <><Star className="ml-1 h-2.5 w-2.5 fill-current"/><span>Starred</span></>}
              </div>
            )}
            {/* Context menu trigger on hover */}
            <div className={`absolute top-1.5 ${isMe ? 'left-[-40px]' : 'right-[-40px]'} opacity-0 group-hover/item:opacity-100 transition-opacity flex items-center gap-1 bg-[#09071c] border border-white/10 p-1 rounded-lg shadow-md z-10`}>
              <button 
                onClick={() => onReply(message)} 
                className="p-1 hover:bg-violet-600/30 text-violet-300 rounded cursor-pointer"
                title="Reply"
              >
                <Quote className="w-3 h-3" />
              </button>
            </div>

            {/* Reply Quote Block */}
            {message.replyToQuote && (
              <button type="button" onClick={() => message.replyToMessageId && onJumpToReply?.(message.replyToMessageId)} className="mb-2 flex max-w-full items-center gap-1 truncate rounded border-l-2 border-violet-400/60 bg-black/25 px-2.5 py-1.5 text-left text-[10px] italic text-zinc-300 hover:bg-black/40">
                <span className="font-bold not-italic text-violet-400">↳</span>
                <span className="truncate">{message.replyToQuote}</span>
              </button>
            )}

            {/* Story Reply Render Block */}
            {message.customMediaType === 'story_reply' && message.customMediaData && (
              <div 
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('viewStory', { 
                    detail: { 
                      storyId: message.customMediaData.storyId, 
                      creatorUsername: message.customMediaData.creatorUsername 
                    } 
                  }));
                }}
                className="mb-2 p-2 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 flex gap-2.5 items-center cursor-pointer transition-all select-none group/story-preview"
                title="Click to view story"
              >
                {message.customMediaData.mediaUrl ? (
                  <img 
                    src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(message.customMediaData.mediaUrl))} 
                    alt="Story preview" 
                    className="w-10 h-10 rounded-lg object-cover border border-white/10 shrink-0 group-hover/story-preview:scale-105 transition-transform" 
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-tr from-[#7138FF] via-[#392079] to-[#111026] flex items-center justify-center text-white text-[9px] shrink-0 font-bold uppercase tracking-wider">
                    TXT
                  </div>
                )}
                <div className="min-w-0 flex-1 leading-tight text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[8px] font-mono font-black text-violet-200 uppercase tracking-widest">⚡ STORY REPLY</span>
                    <span className="text-[8px] text-zinc-500 font-mono">@{message.customMediaData.creatorUsername}</span>
                  </div>
                  <p className="text-[10px] text-zinc-300 truncate mt-0.5 max-w-[200px] italic">
                    "{message.customMediaData.caption || 'Photo Story'}"
                  </p>
                </div>
              </div>
            )}

            {/* Media is placed in the message stream immediately. Upload controls stay on the media itself. */}
            {isUploadingAttachment ? (
              <div className="relative mb-1 w-full min-w-[220px] max-w-[min(82vw,480px)] overflow-hidden bg-transparent">
                {message.customMediaData?.uploadPreviewUrl && message.customMediaData?.uploadType === 'image' ? (
                  <img src={message.customMediaData.uploadPreviewUrl} alt={message.fileName || 'Photo being sent'} className="block max-h-[520px] w-full object-contain opacity-90" />
                ) : message.customMediaData?.uploadPreviewUrl && message.customMediaData?.uploadType === 'video' ? (
                  <video src={message.customMediaData.uploadPreviewUrl} muted playsInline preload="metadata" className="block max-h-[520px] w-full object-contain opacity-90" />
                ) : message.customMediaData?.uploadType === 'audio' ? (
                  <div className="flex min-h-24 items-center gap-3 px-3 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg text-white">♫</span>
                    <div className="min-w-0 flex-1">
                      <div className="mb-2 truncate text-[11px] text-white/80">{message.fileName || 'Voice note'}</div>
                      <div className="flex h-6 items-center gap-[2px]" aria-label="Voice note uploading">
                        {Array.from({ length: 30 }, (_, index) => <span key={index} className="min-w-[2px] flex-1 rounded-full bg-white/45" style={{ height: `${5 + ((index * 11 + 3) % 16)}px` }} />)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-24 items-center gap-3 px-3 py-3 text-xs text-white/80">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">↗</span>
                    <span className="min-w-0 flex-1 truncate">{message.fileName || 'Attachment'}</span>
                  </div>
                )}
                {message.status === 'sending' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                    <div className="relative flex h-[76px] w-[76px] items-center justify-center rounded-full bg-black/65 shadow-xl backdrop-blur-sm">
                      <svg viewBox="0 0 76 76" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                        <circle cx="38" cy="38" r="33" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="3" />
                        <circle cx="38" cy="38" r="33" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeDasharray={207.35} strokeDashoffset={207.35 * (1 - Math.max(0, Math.min(100, Number(message.customMediaData?.uploadProgress) || 0)) / 100)} />
                      </svg>
                      <button type="button" onClick={() => onCancelUpload?.(message)} aria-label="Cancel upload" className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/15">
                        <X className="h-5 w-5" />
                      </button>
                      <span className="absolute -bottom-6 whitespace-nowrap text-[10px] font-semibold tabular-nums text-white">{Math.max(0, Math.min(100, Number(message.customMediaData?.uploadProgress) || 0))}%</span>
                    </div>
                  </div>
                )}
                {message.customMediaData?.uploadError && (
                  <div className="flex items-center gap-2 px-1 pt-2 text-[10px] text-white/65">
                    <span role="status" className="min-w-0 flex-1 truncate">{message.customMediaData.uploadError}</span>
                    {message.status === 'failed' && (
                      <button type="button" onClick={() => onRetry?.(message)} className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold text-white underline decoration-white/35 underline-offset-2" aria-label="Retry sending this attachment">Retry</button>
                    )}
                  </div>
                )}
              </div>
            ) : isVoice ? (
              voiceStoragePath ? (
                <div className="min-w-[240px] max-w-[320px] bg-transparent py-1">
                  <p className="mb-2 text-[10px] font-medium text-white/55">Voice note{message.voiceDuration ? ` · ${message.voiceDuration}` : ''}</p>
                  {voiceStoragePath.startsWith('chats/') && !privateVoiceUrl ? (
                    <button type="button" disabled={loadingPrivateVoice} onClick={async () => {
                      setLoadingPrivateVoice(true);
                      setPrivateVoiceError('');
                      try { setPrivateVoiceUrl(await onResolveVoiceMedia(voiceStoragePath)); }
                      catch (error) { setPrivateVoiceError(error instanceof Error ? error.message : 'Voice note unavailable.'); }
                      finally { setLoadingPrivateVoice(false); }
                    }} className="min-h-11 rounded-lg border border-white/10 px-3 text-xs text-violet-200 disabled:opacity-60">
                      {loadingPrivateVoice ? 'Loading securely…' : 'Load private voice note'}
                    </button>
                  ) : (
                    <div className="flex min-w-0 items-center gap-3">
                      <audio
                        ref={voiceAudioRef}
                        src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(voiceSource))}
                        preload="metadata"
                        onLoadedMetadata={event => { setVoiceTotalDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0); event.currentTarget.playbackRate = voicePlaybackRate; }}
                        onTimeUpdate={event => setVoiceCurrentTime(event.currentTarget.currentTime)}
                        onPlay={() => setVoicePlaying(true)}
                        onPause={() => setVoicePlaying(false)}
                        onEnded={() => { setVoicePlaying(false); setVoiceCurrentTime(0); }}
                        className="sr-only"
                        aria-label="Voice note audio"
                      />
                      <button type="button" onClick={() => void toggleVoicePlayback()} aria-label={voicePlaying ? 'Pause voice note' : 'Play voice note'} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#090b12] transition-transform active:scale-95">
                        {voicePlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex h-8 items-center gap-[2px]" aria-label="Voice note waveform">
                          {Array.from({ length: 38 }, (_, index) => {
                            const level = 5 + ((index * 13 + 7) % 17);
                            const played = voiceTotalDuration > 0 && index / 38 <= voiceCurrentTime / voiceTotalDuration;
                            return <span key={index} className={`min-w-[2px] flex-1 rounded-full ${played ? 'bg-white' : 'bg-white/30'}`} style={{ height: `${level}px` }} />;
                          })}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-[9px] tabular-nums text-white/50">
                          <span>{formatVoiceTime(voiceCurrentTime)}</span>
                          <span>{formatVoiceTime(voiceTotalDuration || Number.parseInt(message.voiceDuration || '0', 10))}</span>
                          <button type="button" onClick={cycleVoicePlaybackRate} aria-label={`Voice playback speed ${voicePlaybackRate} times; change speed`} className="rounded px-1.5 py-0.5 font-semibold text-white/70 hover:bg-white/10">{voicePlaybackRate}×</button>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(1, voiceTotalDuration || 1)}
                          step={0.1}
                          value={Math.min(voiceCurrentTime, voiceTotalDuration || 0)}
                          onChange={event => seekVoicePlayback(Number(event.target.value))}
                          aria-label="Seek voice note"
                          className="mt-1 h-1 w-full cursor-pointer accent-white"
                        />
                      </div>
                    </div>
                  )}
                  {privateVoiceError && <p role="status" className="mt-1 text-[10px] text-rose-300">{privateVoiceError}</p>}
                </div>
              ) : (
                <p className="rounded-lg border border-[var(--nx-edge)] bg-black/20 px-3 py-2 text-xs text-[var(--nx-muted)]">This older voice message has no stored audio file.</p>
              )
            ) : message.customMediaType === 'sticker' && message.customMediaData?.emoji ? (
              <div className="my-1 flex min-h-28 min-w-28 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/15 via-indigo-950/35 to-violet-500/10 p-4" role="img" aria-label={message.customMediaData.label || 'Sticker'}>
                <span className="select-none text-7xl drop-shadow-[0_5px_12px_rgba(0,0,0,0.35)]">{message.customMediaData.emoji}</span>
              </div>
            ) : message.mediaStoragePath && message.mediaType ? (
              <div ref={mediaPreviewRef} className="mb-1 block w-full min-w-[220px] max-w-[min(82vw,480px)] overflow-hidden bg-transparent">
                {message.mediaType === 'image' ? (
                  privateMediaUrl
                    ? <a href={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(privateMediaUrl))} target="_blank" rel="noreferrer"><img src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(privateMediaUrl))} alt={message.fileName || 'Shared image'} className="block h-auto max-h-[520px] w-full object-contain" loading="lazy" /></a>
                    : <button type="button" onClick={() => void loadPrivateMedia()} className="flex min-h-28 w-full flex-col items-center justify-center gap-2 p-4 text-xs text-violet-200"><span>{loadingPrivateMedia ? 'Loading private media…' : 'Tap to load photo'}</span>{privateMediaError && <span role="status" className="text-rose-300">{privateMediaError}</span>}</button>
                ) : message.mediaType === 'video' ? (
                  privateMediaUrl
                    ? <video controls playsInline preload="metadata" src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(privateMediaUrl))} className="block h-auto max-h-[520px] w-full bg-transparent object-contain" aria-label={message.fileName || 'Shared video'} />
                    : <button type="button" onClick={() => void loadPrivateMedia()} className="flex min-h-28 w-full flex-col items-center justify-center gap-2 p-4 text-xs text-violet-200"><Play className="h-7 w-7"/>{loadingPrivateMedia ? 'Loading private video…' : 'Tap to load video'}{privateMediaError && <span role="status" className="text-rose-300">{privateMediaError}</span>}</button>
                ) : message.mediaType === 'audio' ? (
                  privateMediaUrl
                    ? <audio controls preload="none" src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(privateMediaUrl))} className="w-full p-2" aria-label={message.fileName || 'Shared audio'} />
                    : <button type="button" onClick={() => void loadPrivateMedia()} className="flex min-h-16 w-full items-center gap-3 p-3 text-left text-xs text-violet-100"><Play className="h-6 w-6"/><span className="min-w-0 flex-1 truncate">{message.fileName || 'Audio file'}<small className="block text-[10px] text-white/45">{loadingPrivateMedia ? 'Loading securely…' : 'Tap to play'}</small></span></button>
                ) : (
                  <div className="flex items-center gap-3 p-3">
                    <FileText className="h-7 w-7 shrink-0 text-violet-300"/>
                    <span className="min-w-0 flex-1 truncate text-xs text-white">{message.fileName || 'Document'}<small className="block text-[10px] text-white/45">{message.fileSize || 'Private attachment'}</small></span>
                    {privateMediaUrl
                      ? <a href={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(privateMediaUrl))} download={message.fileName || 'attachment'} aria-label="Download attachment" className="rounded-lg bg-violet-600 p-2 text-white"><Download className="h-4 w-4"/></a>
                      : <button type="button" disabled={loadingPrivateMedia} onClick={() => void loadPrivateMedia()} aria-label="Download attachment" className="rounded-lg bg-violet-600 p-2 text-white disabled:opacity-50">{loadingPrivateMedia ? <Loader2 className="h-4 w-4 animate-spin"/> : <Download className="h-4 w-4"/>}</button>}
                  </div>
                )}
              </div>
            ) : message.customMediaType === 'share_post' && message.customMediaData ? (
              <div 
                className="mb-1 p-3 rounded-2xl bg-black/40 hover:bg-black/60 border border-white/10 flex flex-col gap-2 cursor-pointer transition-all max-w-[280px]"
                onClick={openSharedPost}
              >
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-violet-600 flex items-center justify-center text-[8px] font-black font-mono">
                    {message.customMediaData.creatorName?.[0] || 'P'}
                  </div>
                  <div className="flex-1 leading-none text-left">
                    <span className="text-[10px] font-sans font-black text-white">{message.customMediaData.creatorName}</span>
                    <span className="text-[8px] text-zinc-500 font-mono block">@{message.customMediaData.creatorUsername}</span>
                  </div>
                </div>
                {message.customMediaData.mediaUrl ? (
                  <img 
                    src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(message.customMediaData.mediaUrl))} 
                    alt="Shared post content" 
                    className="w-full h-32 rounded-xl object-cover border border-white/5" 
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-24 rounded-xl bg-gradient-to-tr from-[#191333] via-[#100b2b] to-[#070611] flex items-center justify-center border border-white/10">
                    <span className="text-[10px] font-mono text-violet-400">📝 No Image Preview</span>
                  </div>
                )}
                <p className="text-[10px] text-zinc-300 line-clamp-2 text-left italic">
                  "{message.customMediaData.caption || 'Shared post'}"
                </p>
                <button className="w-full py-1.5 rounded-lg bg-violet-600/30 hover:bg-violet-600/50 text-violet-200 border border-white/10 text-[9px] font-mono font-bold uppercase transition-all">
                  View Shared Post
                </button>
              </div>
            ) : message.customMediaType === 'share_reel' && message.customMediaData ? (
              <div 
                className="mb-1 p-3 rounded-2xl bg-[#090518] hover:bg-[#120a2e] border border-violet-300/15 flex flex-col gap-2 cursor-pointer transition-all max-w-[240px]"
                onClick={openSharedPost}
              >
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-violet-400/80 animate-pulse" />
                  <span className="text-[9px] font-mono font-black text-violet-200 uppercase tracking-widest">⚡ Shared Reel</span>
                </div>
                {message.customMediaData.mediaUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-white/10 aspect-3/4">
                    <img 
                      src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(message.customMediaData.mediaUrl))} 
                      alt="Reel content" 
                      className="w-full h-40 object-cover" 
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                      <div className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-xs flex items-center justify-center">
                        <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="w-full h-32 rounded-xl bg-gradient-to-tr from-[#17122D] via-[#100b2b] to-[#070611] flex items-center justify-center border border-violet-300/10">
                    <Play className="w-6 h-6 text-violet-300" />
                  </div>
                )}
                <p className="text-[10px] text-zinc-300 line-clamp-1 text-left">
                  @{message.customMediaData.creatorUsername}: {message.customMediaData.caption || 'Watch this reel!'}
                </p>
              </div>
            ) : message.customMediaType === 'share_profile' && message.customMediaData ? (
              <div 
                className="mb-1 p-3 rounded-2xl bg-[#0b0825] hover:bg-[#130f3c] border border-white/10 flex flex-col gap-3 items-center cursor-pointer transition-all max-w-[240px]"
                onClick={openSharedProfile}
              >
                <div className="text-center">
                  <img 
                    src={safeMediaDeliveryUrl(normalizeMediaDeliveryUrl(message.customMediaData.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=100'))} 
                    alt={message.customMediaData.name} 
                    className="w-12 h-12 rounded-full border-2 border-white/10 object-cover mx-auto" 
                    referrerPolicy="no-referrer"
                  />
                  <h4 className="text-xs font-sans font-black text-white mt-2 leading-none">{message.customMediaData.name}</h4>
                  <span className="text-[9px] text-zinc-500 font-mono font-semibold">@{message.customMediaData.username}</span>
                </div>
                <p className="text-[9.5px] text-zinc-300 text-center line-clamp-2 italic">
                  "{message.customMediaData.bio || 'Digital pioneer.'}"
                </p>
                <button className="w-full py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[9px] font-mono font-bold uppercase transition-all shadow-md">
                  View Profile
                </button>
              </div>
            ) : message.customMediaType === 'share_location' && message.customMediaData ? (
              <div 
                className="mb-1 p-3 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-white/10 flex flex-col gap-2 cursor-pointer transition-all max-w-[240px]"
                onClick={openSharedLocation}
              >
                <div className="flex items-center gap-1.5">
                  <div className="p-1 rounded bg-violet-500/20 text-violet-400">
                    <MapPin className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-left leading-none">
                    <h4 className="text-xs font-sans font-black text-white">{message.customMediaData.locationName}</h4>
                    <span className="text-[8px] text-zinc-500 font-mono mt-0.5 block">{message.customMediaData.address}</span>
                  </div>
                </div>
                <div className="w-full h-20 rounded-xl bg-violet-950/20 border border-white/10 flex flex-col items-center justify-center relative overflow-hidden select-none">
                  <div className="absolute inset-0 opacity-10 bg-[linear-gradient(to_right,#808080_1px,transparent_1px),linear-gradient(to_bottom,#808080_1px,transparent_1px)] bg-[size:10px_10px]" />
                  <div className="w-2.5 h-2.5 rounded-full bg-violet-400/80 animate-ping absolute" />
                  <div className="w-2 h-2 rounded-full bg-violet-400/80 absolute" />
                  <span className="text-[8px] font-mono text-violet-400 mt-6 z-10 font-bold uppercase tracking-widest">
                    GPS LOCKED: {message.customMediaData.latitude}, {message.customMediaData.longitude}
                  </span>
                </div>
              </div>
            ) : (
              <p className="break-words select-text font-sans">
                {highlightMatch(message.content, searchQuery)}
              </p>
            )}

            {/* Translation render block */}
            {message.translation && (
              <div className="mt-2 pt-2 border-t border-white/10 text-[10px] text-violet-300 italic bg-violet-950/20 p-1.5 rounded-lg">
                <span className="text-[8px] font-mono uppercase bg-violet-500/20 px-1 rounded mr-1">Translated</span>
                {message.translation}
              </div>
            )}

            {/* Reactions Block */}
            {message.reactions && message.reactions.length > 0 && (
              <div 
                onClick={(e) => {
                  e.stopPropagation();
                  onShowReactionDetails?.(message.id);
                }}
                className={`flex flex-wrap items-center gap-1.5 mt-2 ${isMe ? 'justify-end' : 'justify-start'} group/reacts bg-black/15 hover:bg-black/30 p-1 rounded-xl transition-all cursor-pointer`}
              >
                {message.reactions.map(r => {
                  const userReacted = r.userIds.includes(currentUserId);
                  return (
                    <div 
                      key={r.emoji} 
                      onClick={(e) => {
                        e.stopPropagation();
                        onReact(message.id, r.emoji);
                      }}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-sans flex items-center gap-1 border transition-all cursor-pointer select-none active:scale-90 ${
                        userReacted 
                          ? 'bg-violet-600/30 border-white/10 text-white shadow-inner font-bold' 
                          : 'bg-slate-900/80 border-white/5 hover:border-white/10 text-zinc-300'
                      }`}
                    >
                      <span className="transform hover:scale-125 transition-transform">{r.emoji}</span> 
                      <span className="text-[10px] opacity-80">{r.userIds.length}</span>
                    </div>
                  );
                })}
                <span className="text-[8.5px] font-mono text-violet-400/70 opacity-0 group-hover/reacts:opacity-100 transition-all px-1">Details</span>
              </div>
            )}

            {/* Bottom detail row */}
            <div className="flex items-center justify-end gap-1 mt-1 text-[8.5px] opacity-75 font-mono select-none">
              {message.isEdited && <span className="opacity-40 italic text-[7.5px] mr-1">edited</span>}
              <span className="opacity-60"><RelativeTime timestamp={message.timestamp} /></span>
              {isMe && (
                <div className="flex items-center">
                  {(message.isOfflineUnsent || message.status === 'failed') && !isUploadingAttachment ? (
                    <button type="button" onClick={() => onRetry?.(message)} className="ml-1 rounded-md border border-orange-300/20 bg-orange-400/10 px-1.5 py-0.5 text-[8px] font-bold text-orange-200">Retry</button>
                  ) : message.status === 'sending' ? (
                    <Check className="w-3 h-3 text-white/30 animate-pulse" />
                  ) : message.status === 'sent' ? (
                    <Check className="w-3 h-3 text-white/40" />
                  ) : (
                    <CheckCheck className={`w-3 h-3 ${message.status === 'read' ? 'text-violet-300' : 'text-white/50'}`} />
                  )}
                </div>
              )}
              {isMe && groupRecipientCount > 0 && message.status !== 'failed' && (
                <span className="ml-1 text-[8px] text-white/45" title="Group members who have read this message">
                  {groupReadCount}/{groupRecipientCount} read{groupDeliveredCount > groupReadCount ? ` · ${groupDeliveredCount - groupReadCount} delivered` : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      {showReactionPicker && (
        <div className={`absolute z-40 ${isMe ? 'right-2' : 'left-10'} bottom-full mb-2 w-[min(320px,calc(100vw-3rem))] rounded-2xl border border-violet-300/20 bg-[#0b0920]/[.98] p-2 shadow-2xl backdrop-blur-xl`} role="dialog" aria-label="Choose a message reaction">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-violet-200">Choose a reaction</span>
            <button type="button" onClick={() => setShowReactionPicker(false)} aria-label="Close reaction picker" className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {MESSAGE_REACTION_OPTIONS.map(emoji => (
              <button key={emoji} type="button" onClick={() => { onReact(message.id, emoji); setShowReactionPicker(false); }} aria-label={`React with ${emoji}`} className="flex min-h-10 items-center justify-center rounded-lg text-xl transition-colors hover:bg-violet-500/20 active:scale-95">{emoji}</button>
            ))}
          </div>
        </div>
      )}
      {activeContextMessageId === message.id && (
        <div className={`absolute z-30 ${isMe ? 'right-3' : 'left-12'} top-full mt-2 w-[min(310px,calc(100vw-5rem))] rounded-2xl border border-violet-300/15 bg-[#0b0920] p-2 shadow-2xl`} role="menu" aria-label="Message actions">
          <div className="mb-1 flex items-center justify-between px-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-violet-200">Message actions</span>
            <button type="button" onClick={() => onToggleContextMenu(null)} aria-label="Close message actions" className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-4 gap-1">
            <button type="button" role="menuitem" onClick={() => { onReply(message); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><Quote className="h-4 w-4"/><span className="text-[10px]">Reply</span></button>
            <button type="button" role="menuitem" onClick={() => { void copyMessage(); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><Copy className="h-4 w-4"/><span className="text-[10px]">Copy</span></button>
            <button type="button" role="menuitem" onClick={() => { setShowReactionPicker(true); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><span className="text-lg">😊</span><span className="text-[10px]">React</span></button>
            <button type="button" role="menuitem" onClick={() => { onStar?.(message); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><Star className="h-4 w-4"/><span className="text-[10px]">{message.isStarred ? 'Unstar' : 'Star'}</span></button>
            {isMe && !message.mediaStoragePath && message.customMediaType !== 'sticker' && <button type="button" role="menuitem" onClick={() => { onEdit(message); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><Edit className="h-4 w-4"/><span className="text-[10px]">Edit</span></button>}
            <button type="button" role="menuitem" onClick={() => { onPin(message); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><Pin className="h-4 w-4"/><span className="text-[10px]">{isPinned ? 'Unpin' : 'Pin'}</span></button>
            <button type="button" role="menuitem" onClick={() => setShowMessageInfo(value => !value)} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><Info className="h-4 w-4"/><span className="text-[10px]">Info</span></button>
            <button type="button" role="menuitem" onClick={() => { onSelectMessage?.(message); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-violet-200 hover:bg-violet-500/15"><CheckSquare className="h-4 w-4"/><span className="text-[10px]">Select</span></button>
            {isMe && <button type="button" role="menuitem" onClick={() => { onDelete(message.id, true); onToggleContextMenu(null); }} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-4 w-4"/><span className="text-[10px]">Delete</span></button>}
          </div>
          {showMessageInfo && (
            <div className="mt-2 rounded-xl border border-white/10 bg-black/25 p-3 text-[11px] text-zinc-300">
              <div className="flex items-center justify-between"><span>Delivery status</span><strong className="capitalize text-violet-200">{message.status}</strong></div>
              {isMe && <div className="mt-1 flex items-center justify-between"><span>Read receipts</span><strong className="text-violet-200">{groupRecipientCount > 0 ? `${groupReadCount}/${groupRecipientCount} read · ${groupDeliveredCount}/${groupRecipientCount} delivered` : message.status === 'read' ? 'Read' : message.status === 'delivered' ? 'Delivered' : 'Not read yet'}</strong></div>}
              <div className="mt-1 text-zinc-500">Sent {new Date(message.timestamp).toLocaleString()}</div>
            </div>
          )}
          <button type="button" onClick={() => { setShowMessageInfo(false); onToggleContextMenu(null); }} className="mt-1 flex min-h-9 w-full items-center justify-center gap-1 rounded-lg text-[11px] text-zinc-400 hover:bg-white/5"><X className="h-3 w-3"/>Close</button>
        </div>
      )}
    </motion.div>
  );
}
