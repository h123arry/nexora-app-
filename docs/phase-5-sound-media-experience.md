# Phase 5 — Sound and Media Experience

## Sound experience
- Central Web Audio synthesis avoids large binary sound packs and keeps cues local to the app.
- Per-device controls cover notification, interface, gift-delivery and live-session sounds.
- Preferences are schema-normalized, tolerate unavailable local storage, and default safely.
- Notification cues route through one sound service; playback is best-effort and never blocks notification delivery.
- Only known event IDs can produce audio. The preview is initiated by a direct user gesture to satisfy browser autoplay policy.

## Media reliability foundation retained
- Existing owner-scoped Storage paths, MIME/extension validation, media lifecycle, upload finalization transaction, bounded video preloading, watch-time integrity and media worker remain authoritative.
- The worker can generate image variants, video renditions, HLS VOD and poster frames when deployed and configured. Source code alone is not proof of live processing or CDN delivery.
- No fake media URLs, synthetic analytics, fabricated metadata or placeholder transcoding states are introduced.

## Verification
- Automated tests cover defaults, partial preference records and malformed persisted values.
- Full CI must validate type-check, unit tests, Functions build, rules/emulator suites and production build.

## Operational boundary
The sound layer is browser-local. It does not request microphone permission, capture audio or upload audio. Live transport, transcoding, signed CDN delivery and provider configuration remain separately gated by the existing Phase 3 deployment runbook.

## Phase 5 reliability completion work

- The sound catalogue now includes dedicated spark, comment and share cues in addition to notification, interface, gift and live-session cues. Spark interactions in the video player trigger the shared engine; all playback remains optional and preference-gated.
- Interrupted media uploads retain their Firestore asset record as `failed` with a bounded failure category/message, rather than deleting the record. The same media ID and owner-scoped path can be retried through the existing upload service; storage cleanup is best-effort.
- The playback manager releases speculative video elements when the document is backgrounded, supports explicit per-URL preload release, and reduces the preload budget for metadata-only preparation.
- Media worker event redelivery can reclaim a stale `processing` lease after 15 minutes, while a live processing token remains protected. This supports Eventarc retry after worker termination without allowing concurrent workers to claim an active job.

## Remaining owner-controlled acceptance gates

Source changes cannot prove Cloud Run, Eventarc, CDN signing, private-origin permissions or real staging playback are configured. Those require the staging deployment procedure in the Phase 3 video intelligence runbook. Do not mark those external gates as passed from repository CI alone.


## Studio soundtrack and export refinements

- Studio now decodes the selected soundtrack and renders its waveform against the shared timeline playhead, with waveform scrubbing for direct seek (`f67bf1c8`).
- Studio export audio passes through a conservative peak-protection policy to reduce clipping risk (`93a6a119`). This does not replace device-level audio/video synchronization acceptance or loudness measurement.
- Custom video cover frames are captured and published through the owner-bound R2 media lifecycle (`93b5bf7a`).

## Reusable creator sound library

The reusable sound flow is implemented as a public catalogue backed by Firestore metadata and the existing R2 media pipeline (not Firebase Storage):

- Creators can import an audio file in Studio before adding video clips, preview it, and publish it independently as a reusable sound.
- Supported formats follow the R2 audio allowlist; uploads are capped at 50 MiB and 30 minutes.
- Publishing requires an explicit declaration that the creator owns the audio or has permission to share it.
- Public catalogue entries retain immutable creator identity and source metadata. Draft entries are owner-only.
- Sound audio is uploaded as an R2 media asset with purpose=sound. Firestore publication is bound to the exact verified owner, media ID, R2 storage path, content type and size.
- Playback is authenticated and streamed through the Nexora API from a short-lived R2-signed request. It supports byte-range requests for seeking and does not expose a permanent public object URL.
- Studio can search and use a community sound. The resulting video post stores the sound ID, title and original creator identity.
- Video sound attribution opens the corresponding sound detail surface, where the sound can be previewed and reused.
- A creator cannot republish a selected community sound as their own from the Studio sound library.
- Removed catalogue entries are no longer discoverable or playable. Their R2 source object remains inaccessible through the sound endpoint and is eligible for later cleanup.

## Sound catalogue operational boundaries

- The R2 media service must be configured in the target environment. The client does not silently fall back to Firebase Storage for this feature.
- Sound discovery filters by published status using Firestore's built-in single-field index and sorts the latest catalogue results client-side. No new composite index or billing-gated index deployment is required.
- Firestore and R2 security rules are enforced independently. Sound publication is denied unless the referenced R2 media asset is verified and owner-bound.
- Rights confirmation is a creator declaration, not automated copyright detection or a guarantee that every upload is lawful. A full moderation/takedown workflow and automated rights matching are separate future work.
