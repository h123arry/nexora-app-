import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('mobile voice recording uses hold, slide-to-cancel, slide-to-lock and release-to-send gestures', async () => {
  const source = await read('src/components/VoiceRecorder.tsx');
  assert.match(source, /onPointerDown=\{handlePointerDown\}/);
  assert.match(source, /onPointerMove=\{handlePointerMove\}/);
  assert.match(source, /onPointerUp=\{handlePointerUp\}/);
  assert.match(source, /dx < -78/);
  assert.match(source, /dy < -78/);
  assert.match(source, /cancelAfterStartRef/);
  assert.match(source, /startingRef/);
  assert.match(source, /lockAfterStartRef/);
  assert.match(source, /recorder\.start\(250\)/);
  assert.match(source, /recordedBlob/);
  assert.match(source, /createMediaStreamSource/);
  assert.match(source, /getByteTimeDomainData/);
  assert.match(source, /sendError/);
});

test('chat image and video uploads appear inline with progress and a cancel action', async () => {
  const inbox = await read('src/components/NewInboxView.tsx');
  const bubble = await read('src/components/MessageBubble.tsx');
  assert.match(inbox, /customMediaType: 'uploading_attachment'/);
  assert.match(inbox, /uploadControllersRef/);
  assert.match(inbox, /pendingUploadFilesRef/);
  assert.match(inbox, /onProgress: progress => setLocalMessages/);
  assert.match(inbox, /onCancelUpload=\{cancelPendingAttachmentUpload\}/);
  assert.match(bubble, /uploadPreviewUrl/);
  assert.ok(bubble.includes('max-w-[92%]'));
  assert.ok(bubble.includes('max-w-[min(82vw,480px)]'));
  assert.match(bubble, /uploadProgress/);
  assert.match(bubble, /Cancel upload/);
  assert.match(bubble, /onRetry\?\.\(message\)/);
  assert.match(bubble, /Retry sending this attachment/);
});

test('voice notes use inline transfer progress and a waveform playback experience', async () => {
  const inbox = await read('src/components/NewInboxView.tsx');
  const bubble = await read('src/components/MessageBubble.tsx');
  const recorder = await read('src/components/VoiceRecorder.tsx');
  assert.match(inbox, /type: 'voice', url: uploaded\.storagePath/);
  assert.match(inbox, /The voice note uploaded, but its message could not be saved/);
  assert.match(inbox, /uploadType: 'audio'/);
  assert.match(recorder, /Hold to record voice note/);
  assert.match(bubble, /Voice note waveform/);
  assert.match(bubble, /Voice note uploading/);
  assert.match(bubble, /Seek voice note/);
  assert.match(recorder, /if \(sendingRef\.current\) return/);
  assert.match(recorder, /setRecordedBlob\(null\)/);
  assert.match(recorder, /catch \(error\) \{\s*setSendError/);
  assert.match(bubble, /toggleVoicePlayback/);
  assert.doesNotMatch(bubble, /rounded-xl border border-white\/10 bg-black\/25 p-2/);
});

test('profile-grid video playback uses the same repeatable qualified-view path as feed playback', async () => {
  const profile = await read('src/components/ProfileView.tsx');
  const viewer = await read('src/components/ImmersiveVideoViewer.tsx');
  const player = await read('src/components/NexoraVideoPlayer.tsx');
  const server = await read('server.ts');
  assert.match(profile, /<ImmersiveVideoViewer/);
  assert.match(viewer, /<NexoraVideoPlayer/);
  assert.match(viewer, /isActive=\{isCurrent\}/);
  assert.match(player, /viewSessionId: requestViewSessionId/);
  assert.match(player, /viewSessionIdRef\.current = ''/);
  assert.match(server, /lastViewSessionId/);
  assert.match(server, /sameVideoSession/);
});

test('voice note remains available for retry until the message is confirmed sent', async () => {
  const recorder = await read('src/components/VoiceRecorder.tsx');
  const send = recorder.slice(recorder.indexOf('const sendRecordedAudio'), recorder.indexOf('const stopAndSend'));
  assert.ok(send.indexOf('await onSendMessage(blob, duration)') < send.indexOf('setRecordedBlob(null)'));
  assert.match(send, /catch \(error\) \{\s*setSendError/);
  assert.match(recorder, /onClick=\{\(\) => void sendRecordedAudio\(recordedBlob, recordedDuration\)\}/);
  assert.match(recorder, /\{isSending \? 'Sending' : sendError \? 'Retry' : 'Send'\}/);
  assert.match(send, /if \(sendingRef\.current\) return/);
});

test('direct and group message receipts distinguish sent, delivered and read states', async () => {
  const bubble = await read('src/components/MessageBubble.tsx');
  const inbox = await read('src/components/NewInboxView.tsx');
  assert.match(bubble, /message\.status === 'sending'/);
  assert.match(bubble, /message\.status === 'sent'/);
  assert.match(bubble, /message\.status === 'read' \? 'text-violet-300'/);
  assert.match(bubble, /\{groupReadCount\}\/\{groupRecipientCount\} read/);
  assert.match(bubble, /groupDeliveredCount > groupReadCount/);
  assert.match(inbox, /recipientReceipts \|\| \{\}\)\)\.filter\(receipt => receipt\.status === 'read'\)/);
  assert.match(inbox, /recipientReceipts \|\| \{\}\)\)\.filter\(receipt => receipt\.status === 'delivered' \|\| receipt\.status === 'read'\)/);
});
