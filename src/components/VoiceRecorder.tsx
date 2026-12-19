import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Mic, Trash2, Send, Play, Pause, X } from 'lucide-react';
import { selectVoiceRecordingMimeType } from '../utils/chatMediaPolicy';

interface VoiceRecorderProps {
  onSendMessage: (audioBlob: Blob, duration: number) => Promise<void> | void;
  onCancel: () => void;
}

type Point = { x: number; y: number };

export default function VoiceRecorder({ onSendMessage, onCancel }: VoiceRecorderProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [timer, setTimer] = useState(0);
  const [waveform, setWaveform] = useState<number[]>(Array.from({ length: 32 }, () => 3));
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [gesture, setGesture] = useState<'idle' | 'cancel' | 'lock'>('idle');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tenthsRef = useRef(0);
  const pointerHeldRef = useRef(false);
  const pointerStartRef = useRef<Point | null>(null);
  const stopAfterStartRef = useRef(false);
  const cancelAfterStartRef = useRef(false);
  const lockAfterStartRef = useRef(false);
  const discardRef = useRef(false);
  const sendingRef = useRef(false);
  const startingRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const analyserSamplesRef = useRef<Uint8Array | null>(null);

  const closeAudioContext = () => {
    analyserRef.current = null;
    analyserSamplesRef.current = null;
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context && context.state !== 'closed') void context.close().catch(() => undefined);
  };

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const startTimer = () => {
    stopTimer();
    timerRef.current = setInterval(() => {
      tenthsRef.current += 1;
      setTimer(tenthsRef.current);
      const analyser = analyserRef.current;
      const samples = analyserSamplesRef.current;
      let level = 3;
      if (analyser && samples) {
        analyser.getByteTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) { const normalized = (sample - 128) / 128; energy += normalized * normalized; }
        level = Math.max(3, Math.min(28, Math.round(Math.sqrt(energy / samples.length) * 72)));
      }
      setWaveform(previous => [...previous.slice(-31), level]);
    }, 100);
  };

  useEffect(() => () => {
    stopTimer();
    streamRef.current?.getTracks().forEach(track => track.stop());
    closeAudioContext();
  }, []);

  const sendRecordedAudio = async (blob: Blob, duration: number) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);
    setSendError('');
    try {
      await onSendMessage(blob, duration);
      setRecordedBlob(null);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Voice note could not be sent. Please retry.');
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const stopAndSend = () => {
    pointerHeldRef.current = false;
    stopTimer();
    discardRef.current = false;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.requestData(); } catch { /* Some mobile recorders do not expose requestData reliably. */ }
      recorder.stop();
    }
    setIsRecording(false);
    setIsLocked(false);
    setGesture('idle');
    if (navigator.vibrate) navigator.vibrate(35);
  };

  const discardRecording = () => {
    pointerHeldRef.current = false;
    stopAfterStartRef.current = false;
    stopTimer();
    discardRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    closeAudioContext();
    setIsRecording(false);
    setIsLocked(false);
    setIsPaused(false);
    setRecordedBlob(null);
    setGesture('idle');
    onCancel();
  };

  const startRecording = async () => {
    if (recorderRef.current?.state === 'recording' || startingRef.current || sendingRef.current) return;
    startingRef.current = true;
    stopAfterStartRef.current = false;
    cancelAfterStartRef.current = false;
    lockAfterStartRef.current = false;
    discardRef.current = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Voice recording is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: {
        echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      } });
      streamRef.current = stream;
      const mimeType = selectVoiceRecordingMimeType(type => {
        try { return MediaRecorder.isTypeSupported(type); } catch { return false; }
      });
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      try {
        const Context = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Context) {
          const context = new Context();
          const analyser = context.createAnalyser();
          analyser.fftSize = 256;
          context.createMediaStreamSource(stream).connect(analyser);
          audioContextRef.current = context;
          analyserRef.current = analyser;
          analyserSamplesRef.current = new Uint8Array(analyser.fftSize);
          if (context.state === 'suspended') await context.resume();
        }
      } catch { closeAudioContext(); }
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = event => {
        if (event.data?.size) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        setSendError('Recording was interrupted. Please record again.');
        setIsRecording(false);
        stopTimer();
        stream.getTracks().forEach(track => track.stop());
      };
      recorder.onstop = () => {
        const actualType = (recorder.mimeType || chunksRef.current.find(chunk => chunk.type)?.type || mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
        const blob = new Blob(chunksRef.current, { type: actualType });
        stream.getTracks().forEach(track => track.stop());
        closeAudioContext();
        if (streamRef.current === stream) streamRef.current = null;
        if (discardRef.current) {
          discardRef.current = false;
          return;
        }
        if (!blob.size) {
          setSendError('No audio was captured. Hold the microphone a little longer and try again.');
          return;
        }
        const duration = Math.max(1, Math.ceil(tenthsRef.current / 10));
        setRecordedBlob(blob);
        setRecordedDuration(duration);
        void sendRecordedAudio(blob, duration);
      };
      tenthsRef.current = 0;
      setTimer(0);
      setWaveform(Array.from({ length: 32 }, () => 3));
      recorder.start(250);
      startingRef.current = false;
      setIsRecording(true);
      setIsPaused(false);
      const lockedAfterPermission = lockAfterStartRef.current;
      setIsLocked(lockedAfterPermission);
      lockAfterStartRef.current = false;
      startTimer();
      if (navigator.vibrate) navigator.vibrate(25);
      // If the finger was released while Android was still displaying the
      // microphone permission prompt, stop only after the recorder is live.
      if (cancelAfterStartRef.current) {
        cancelAfterStartRef.current = false;
        window.setTimeout(() => { if (recorder.state !== 'inactive') discardRecording(); }, 100);
      } else if (!lockedAfterPermission && (stopAfterStartRef.current || !pointerHeldRef.current)) {
        stopAfterStartRef.current = false;
        window.setTimeout(() => { if (recorder.state !== 'inactive') stopAndSend(); }, 300);
      }
    } catch (error) {
      startingRef.current = false;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      closeAudioContext();
      setIsRecording(false);
      stopTimer();
      setSendError(error instanceof Error ? error.message : 'Microphone access is unavailable. Check permission and try again.');
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (isSending || isLocked) return;
    event.preventDefault();
    pointerHeldRef.current = true;
    stopAfterStartRef.current = false;
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional. */ }
    void startRecording();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!pointerHeldRef.current || !pointerStartRef.current) return;
    const dx = event.clientX - pointerStartRef.current.x;
    const dy = event.clientY - pointerStartRef.current.y;
    if (dx < -78) {
      setGesture('cancel');
      pointerHeldRef.current = false;
      if (isRecording) discardRecording();
      else cancelAfterStartRef.current = true;
    } else if (dy < -78) {
      setGesture('lock');
      pointerHeldRef.current = false;
      if (isRecording) {
        setIsLocked(true);
        setGesture('idle');
        if (navigator.vibrate) navigator.vibrate([15, 25, 15]);
      } else {
        lockAfterStartRef.current = true;
      }
    } else {
      setGesture('idle');
    }
  };

  const handlePointerCancel = () => {
    pointerHeldRef.current = false;
    if (isRecording) discardRecording();
    else cancelAfterStartRef.current = true;
    pointerStartRef.current = null;
  };

  const handlePointerUp = () => {
    if (!pointerHeldRef.current) return;
    pointerHeldRef.current = false;
    if (isRecording) stopAndSend();
    else stopAfterStartRef.current = true;
    pointerStartRef.current = null;
  };

  const togglePause = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (recorder.state === 'recording') {
      recorder.pause();
      stopTimer();
      setIsPaused(true);
    } else if (recorder.state === 'paused') {
      recorder.resume();
      startTimer();
      setIsPaused(false);
    }
  };

  const formattedTime = () => {
    const seconds = Math.floor(timer / 10);
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  };

  return (
    <div className="relative flex min-w-0 w-full items-center gap-3 px-3 py-2.5 bg-[var(--nx-surface,#0b1020)] border border-white/[0.07] rounded-2xl select-none">
      {recordedBlob && !isRecording ? (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button type="button" onClick={discardRecording} disabled={isSending} className="shrink-0 p-2 text-zinc-400 hover:text-white" aria-label="Discard voice note"><Trash2 className="h-4 w-4" /></button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-white"><span className="h-2 w-2 rounded-full bg-white/70" /> Voice note · {recordedDuration}s</div>
            <div className="mt-2 flex h-5 items-center gap-[2px] overflow-hidden" aria-hidden="true">{waveform.map((height, index) => <span key={index} className="w-[2px] shrink-0 rounded-full bg-white/65" style={{ height: `${Math.max(3, height)}px` }} />)}</div>
            {sendError && <p role="status" className="mt-1 truncate text-[10px] text-rose-300">{sendError}</p>}
          </div>
          <button type="button" onClick={() => void sendRecordedAudio(recordedBlob, recordedDuration)} disabled={isSending} className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-[#090b12] disabled:opacity-60">
            {isSending ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/20 border-t-black" /> : <Send className="h-3.5 w-3.5" />}
            {isSending ? 'Sending' : sendError ? 'Retry' : 'Send'}
          </button>
        </div>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className={`h-2 w-2 shrink-0 rounded-full ${isRecording ? (isPaused ? 'bg-amber-400' : 'bg-rose-500') : 'bg-white/35'}`} />
            <span className="shrink-0 font-mono text-xs tabular-nums text-white/85">{formattedTime()}</span>
            <div className="flex h-7 min-w-0 flex-1 items-center gap-[3px] overflow-hidden" aria-label="Recording waveform">
              {waveform.map((height, index) => <motion.span key={index} className={`w-[2px] shrink-0 rounded-full ${isRecording ? 'bg-white/75' : 'bg-white/20'}`} animate={{ height: `${height}px` }} transition={{ duration: 0.09 }} />)}
            </div>
          </div>
          {isRecording && !isLocked && (
            <span className={`shrink-0 text-[10px] ${gesture === 'cancel' ? 'text-rose-300' : gesture === 'lock' ? 'text-white' : 'text-white/45'}`}>
              {gesture === 'cancel' ? 'Release to cancel' : gesture === 'lock' ? 'Lock recording' : '←   ↑'}
            </span>
          )}
          {isLocked ? (
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={togglePause} className="rounded-full p-2.5 text-white/70 hover:bg-white/10" aria-label={isPaused ? 'Resume recording' : 'Pause recording'}>{isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>
              <button type="button" onClick={discardRecording} className="rounded-full p-2.5 text-white/65 hover:text-rose-300" aria-label="Cancel recording"><X className="h-4 w-4" /></button>
              <button type="button" onClick={stopAndSend} className="rounded-full bg-white p-3 text-[#090b12]" aria-label="Send voice note"><Send className="h-4 w-4" /></button>
            </div>
          ) : (
            <button
              type="button"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              disabled={isSending}
              className={`touch-none rounded-full p-3.5 transition-colors disabled:opacity-50 ${isRecording ? 'bg-rose-500 text-white' : 'bg-white text-[#090b12]'}`}
              aria-label={isRecording ? 'Release to send voice note' : 'Hold to record voice note'}
            >
              <Mic className={`h-4 w-4 ${isRecording ? 'animate-pulse' : ''}`} />
            </button>
          )}
        </>
      )}
      {sendError && !recordedBlob && <p role="status" className="absolute -top-7 left-1 right-1 truncate text-[10px] text-rose-300">{sendError}</p>}
    </div>
  );
}
