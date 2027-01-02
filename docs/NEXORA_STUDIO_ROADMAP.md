# NEXORA Studio · Engineering Roadmap

NEXORA Studio is an in-app editing workspace inside the existing Create experience. It must continue to use the existing NEXORA identity, authenticated Firebase media upload path, and post publishing path. It is not a separate app and must not become a mock editor with nonfunctional controls.

## Product principles

- Mobile-first editing that remains usable on mid-range Android devices.
- A real rendered output is required for every effect or edit described as applied.
- Keep source media intact until the creator confirms an export.
- Save drafts per signed-in account and never mix drafts between accounts on a shared device.
- Prefer progressive disclosure: a clear preview and timeline first, advanced controls when needed.
- Reuse the existing media lifecycle, creator templates, post model and publishing safeguards.
- Do not claim a feature is live until browser compatibility and export behavior have been verified.

## Current implementation

### Foundation (merged in PR #206)

- Studio entry from the Create menu.
- Multi-clip import, per-clip trim in/out, split at playhead, drag-to-reorder and remove.
- Bounded 40-step project-wide undo/redo history, including keyboard shortcuts and edit restoration across timeline, audio and title settings.
- Browser-side canvas + MediaRecorder WebM render, with an optional server-rendered MP4 download through the existing FFmpeg media worker.
- Source clip audio and optional soundtrack mixed through Web Audio when supported.
- Multiple independently timed text layers with separate colour, placement, font size, opacity, scale and rotation; edits are previewed and baked into export.
- User-authored text motion keyframes for opacity, scale, rotation and vertical offset, interpolated in preview and export with existing entrance animation curves.
- Creator-imported PNG, JPEG and WebP image layers with independent timing, position, scale, rotation and opacity; layers are included in preview and export.
- Independently timed subtitle segments with a separate track from the post caption, live preview, local autosave, undo/redo and burned-in export.
- Shared global playhead with seek mapping across concatenated source clips, plus visual video, audio, image, text and subtitle lanes. Selecting a lane segment seeks the preview to its global timeline start.
- Continuous sequential preview playback advances automatically from each trimmed clip to the next while preserving the global playhead and synchronized soundtrack/voiceover; the final clip stops cleanly.
- Timeline-synchronized preview playback for soundtrack and voiceover, including voiceover start offsets, soundtrack looping, seek correction, fade envelopes and music ducking. Original clip audio remains attached to the selected video source.
- Balanced and high-quality WebM export bitrate presets with explicit browser capability checks.
- Explicit 720p and 1080p export resolution controls preserving portrait, square and landscape framing.
- On-screen post caption.
- Per-account IndexedDB project autosave.
- Export upload through the authenticated Firebase media service and post creation through the existing NEXORA post path.
- Explicit capability errors when the browser cannot render the selected output.

### Editing controls (this tranche)

- Portrait 9:16, square 1:1 and landscape 16:9 output canvases.
- Preview aspect ratio follows the selected export format.
- Per-clip source audio volume and independent soundtrack volume.
- Microphone-recorded voiceover saved as a separate, timed audio track with independent volume and export mixing.
- Independent soundtrack and voiceover fade-in/fade-out envelopes, with optional automatic music ducking during narration.
- Pure audio-mix and waveform policies covered by focused unit tests.
- Decoded voiceover waveform preview and in-editor audio playback for supported recordings.
- Multi-layer title placement, timing, transforms and interpolated fade, zoom, slide-up and pop entrance/exit animation presets, with policy validation tests.
- Optional fade-through-black and 0.6-second cross-dissolve transitions, composited in preview and rendered export.

## Remaining delivery phases

### Phase 3 · Timeline and motion
- [x] Independent video, audio, image, text and subtitle lanes with a shared seekable playhead and clip-aware global seeking.
- [x] Continuous preview synchronization for source video, soundtrack and voiceover, including shared-playhead seeking and audio envelopes.
- [x] User-authored keyframes for text opacity, scale, rotation and vertical offset, with interpolation shared by preview and export.
- [x] User-authored keyframes for image/sticker position, scale, rotation and opacity, with preview/export interpolation.
- [x] User-authored video-layer keyframes for position, scale, rotation and opacity, with preview/export interpolation.
- [x] Cross-dissolve transition composited across adjacent clips in preview and export, with equal-power outgoing/incoming source-audio blending.

### Phase 4 · Audio and captions
- [x] Decoded soundtrack waveform with timeline scrubbing (merged in `f67bf1c8`). Multi-region voiceover editing remains future work.
- [x] Live mix preview with timeline-synchronized soundtrack and voiceover playback; device-level audio/video sync acceptance remains required.
- [x] Rights-cleared NEXORA soundtrack library with creator-owned original sound imports, creator rights confirmation, cross-creator reuse, preview, immutable attribution and authenticated playback (merged in `56942da76c`; live in production). No unlicensed commercial tracks.
- [x] Caption/subtitle tracks with timed segments, editable text and accessible defaults.
- [x] Conservative Studio export peak protection against clipped audio peaks (merged in `93a6a119`). Device-level audio/video sync acceptance remains required.

### Phase 5 · Visual toolkit
- Text styles, title templates and reusable branded layouts.
- Stickers, shapes, overlays and creator-owned asset imports.
- Color controls and non-destructive filters.
- [x] Custom video cover-frame selection and publishing through the authenticated R2 media lifecycle (merged in `93b5bf7a`).
- NEXORA brand-safe templates that use the existing logo assets, never a replacement logo.

### Phase 6 · Export and publishing
- [x] Balanced and high-quality WebM bitrate presets.
- [x] Explicit 720p and 1080p export dimensions for portrait, square and landscape formats; device-specific performance acceptance remains.
- [x] Validate rendered WebM output metadata (format, non-empty payload, duration and selected dimensions) before download or publish; failed validation preserves the local draft.
- [x] Server-rendered MP4 download path with owner-authenticated signed URLs and scheduled temporary-asset cleanup; production availability still depends on deploying the Cloud Run worker/Eventarc pipeline.
- [x] Firebase resumable publishing upload with live progress, user cancellation and retry without re-rendering the export.
- Publish to posts and Reels through the existing publishing pipeline.
- [x] Versioned cloud draft manifests with private Studio-only Storage-backed source media, owner-only Firestore access, revision conflict detection and cross-device restore.
- [x] Local IndexedDB remains the fast recovery layer; cloud sync retries manually and automatically after local autosave.
- [x] Browser-side export validation for duration, dimensions, supported WebM MIME type and decodable metadata before the export is marked ready.
- Deeper server-side validation for codecs, audio-track presence and second-account playback remains required.

### Phase 7 · Quality and release
- Automated timeline policy tests and browser media integration tests.
- Mobile Android Chrome, iOS Safari and desktop browser acceptance.
- Large-file memory limits, low-storage behavior, offline recovery and thermal/performance checks.
- Accessibility review for keyboard, screen reader, contrast and touch targets.
- No rollout claims until staging uploads and two-account publishing checks pass.

## Known limitations

- Studio first renders a verified WebM intermediate; Download MP4 converts it through the server worker when that pipeline is deployed. Local WebM remains available if server conversion is unavailable.
- Voiceover waveform decoding is capped at 30 MB per recording to avoid excessive memory use on mobile devices; larger recordings remain attachable and exportable but do not receive a generated waveform preview.
- Studio drafts are saved in IndexedDB and backed up to a private, versioned Firestore manifest with source media in a dedicated owner-only Studio Storage path. Concurrent edits are rejected rather than silently overwriting another device. Browser/device acceptance and recovery drills remain required.
- The shared timeline seeks across video clips and shows independently timed visual/audio lanes. Preview playback now advances sequentially across trimmed clips while soundtrack and voiceover follow the global playhead, with voiceover offsets, soundtrack looping, fade envelopes and music ducking. Device-specific sync acceptance remains outstanding.
- Fade-through-black and cross-dissolve are separate transition modes; cross-dissolve uses a fixed 0.6-second visual and equal-power audio overlap.
- The editor supports multiple title layers and a dedicated timed subtitle track. Automatic speech-to-text transcription and continuous synchronized playback across all audio and visual lanes remain future work.
- Browser export has not been manually verified on every supported mobile browser; CI type-check/build and repository tests do not replace device acceptance testing.

## Release gates

1. CI, type-check, unit tests, security rules and production build pass.
2. At least one supported Android browser exports and plays a multi-clip video with original audio, soundtrack, title and transition.
3. The same account can close and restore a project; a different account cannot see it.
4. Exported media uploads through the existing Firebase lifecycle and is playable from a second signed-in account.
5. Failed export/upload preserves the source project and gives an actionable retry path.
6. The final PR is merged only after the required checks and the release gates that apply to the tranche are complete.
