# NEXORA ORIGIN
## Creative provenance, attribution, and remix lineage

**Status:** Foundation specification. This document defines the engineering contract; it does not claim that Origin is implemented, deployed, or capable of proving the truth of uploaded media.

## Product promise

NEXORA Origin helps creators and viewers understand where a piece of media came from, which NEXORA-native creative steps are known, who contributed to a derivative, and which permissions apply. It should make attribution useful and understandable without turning provenance into surveillance or an unreliable authenticity score.

## Existing systems to integrate

Origin must extend, not replace:
- The existing Create and MediaCreationEngine camera/composer flows.
- Lensverse and creator-owned Lens Studio.
- NEXORA Studio projects, exports, and local/cloud draft lifecycle.
- Existing post/media asset references and private-media access controls.
- Creator profiles, Creator Dashboard, analytics, Nex Coin ledger, Giftverse, and moderation/report workflows.

Before implementation, inspect the current source paths and reuse their established IDs, storage references, server callables, rules, and test conventions. Do not introduce a parallel media store or creator identity model.

## Trust model and user-facing states

Every media item may have one or more independent signals:
1. **NEXORA-created** — a trusted NEXORA creation path recorded the initial asset event.
2. **Creator-declared** — the creator disclosed a tool, edit, collaboration, or source.
3. **Credential-verified** — an attached C2PA Content Credential passed cryptographic and trust-list validation.
4. **Lineage-recorded** — NEXORA has a valid chain of parent/derivative events.
5. **Unknown / unavailable** — the platform has insufficient evidence.
6. **Credential-invalid / lineage-conflict** — a signature, binding, ownership, or parent relationship failed validation.

These are not a single authenticity score. A valid credential proves that signed assertions are bound to an asset and have not been tampered with under the credential's trust model; it does not prove that depicted events are true, that all edits are disclosed, or that the signer owns the underlying rights. Missing credentials must never be treated as evidence of deception.

## Proposed data model

Use the existing Firestore ownership and media conventions after source audit. The following is a logical model, not permission to create client-writable collections blindly.

### Media origin record
- assetId: existing canonical media asset identifier.
- ownerUid: server-verified account owner.
- originKind: nexora_capture | nexora_studio | external_upload | generated | imported.
- contentDigest: server-computed digest for a specific immutable rendition; never trust a client-supplied digest.
- mimeType, byteSize, createdAt, schemaVersion.
- credentialState: absent | verified | invalid | unsupported | pending.
- credentialSummary: privacy-reviewed, allow-listed assertions only; never persist arbitrary manifest text as trusted UI content.
- visibility: derived from the underlying media's existing access policy, not a new public bypass.

### Provenance event
- eventId: secure, idempotent event identifier.
- assetId, actorUid, eventType, createdAt.
- parentAssetIds: bounded references to source assets.
- contributionRole: original_creator | editor | remixer | collaborator | platform_processing.
- toolId and toolVersion when known.
- disclosureSource: trusted_tool | creator_declaration | imported_credential.
- permissionSnapshot: the source owner's applicable remix/attribution permission at the time of the action.
- integrityStatus: server-derived validation result.

Events are append-only from clients' perspective. Corrections happen through explicit superseding or dispute events, not silent history rewriting. Store only metadata required for attribution and integrity; do not copy private source media into public lineage records.

### Remix relationship
- Directed edge from a derivative asset to one or more parent assets.
- Server validates parent visibility/access, permission, ownership, cycle prevention, and bounded depth.
- A private or deleted parent must not leak its title, thumbnail, caption, creator identity, or media URL to unauthorized viewers. The UI may show a generic unavailable-source marker where appropriate.

## Trust boundaries

- The client may request a provenance event but cannot assign ownership, verify credentials, choose trusted status, or mint rewards.
- Trusted server code resolves authenticated actor identity, reads source permissions, computes content digests, validates parent edges, and writes the event atomically where possible.
- Firestore Rules deny direct client mutation of protected origin, credential, and lineage state.
- Public reads return a minimal projection only after applying the source media's visibility and block/moderation rules.
- All consequential actions are rate-limited, idempotent, auditable, and safe under retries.
- Credential parsing must be bounded by file size, manifest size, nesting depth, supported algorithms, and processing time. Reject malformed or unsupported data safely.
- Never use EXIF GPS, device identifiers, or private capture metadata in public views by default.

## C2PA interoperability

Use the published C2PA specification and maintained validator/tooling rather than inventing a proprietary signature format. Validation should:
- Verify manifest structure, signature, certificate/trust status, and asset binding.
- Preserve the distinction between verified, invalid, unsupported, and absent credentials.
- Extract only allow-listed display fields and preserve original credential bytes only where retention and privacy policy allow.
- Avoid stripping valid credentials during supported media processing where practical; if a transform invalidates the original binding, create a new derivative record that references the source and clearly states that the derivative has its own validation status.
- Treat creator declarations and platform logs as useful provenance signals, not cryptographic proof.

## User experience

### Viewer
- A compact Origin entry in the media details menu.
- A readable timeline: created, edited, remixed, collaborated, exported.
- Clear labels for verified credentials versus creator-declared or platform-recorded events.
- A parent/derivative graph with bounded depth and privacy-safe unavailable nodes.
- No alarmist warning for ordinary uploads without credentials.

### Creator
- Attribution preview before publishing.
- Source credit and collaborator selection.
- Per-asset remix permission controls, with clear defaults and change history.
- Ability to correct a declaration, report misuse, request attribution correction, and appeal a disputed lineage edge.
- Exportable provenance summary for their own content.

## Reward and reputation boundaries

Origin may provide verified events to existing creator analytics and creator-economy services. It must not directly issue Nex Coins, create paid status, or alter trust/reputation. Any future originality reward programme requires separate anti-fraud rules, eligibility, budget controls, auditability, and approval. A content hash or first-upload timestamp alone is not sufficient proof of authorship or rights ownership.

## O1 implementation baseline

The first O1 increment is connected to the existing trusted Cloud Storage finalization trigger:
- The trigger streams the immutable uploaded object generation and computes a SHA-256 digest without loading the full asset into memory.
- A generation-scoped, idempotent upload event and private media-origin record are committed in the same Firestore transaction as the existing media lifecycle transition.
- Initial records use the neutral `upload_ingest` or `studio_export` origin kind and the `uploader` contribution role. This records that an account uploaded the bytes to NEXORA; it does **not** claim that the uploader created the work or owns its rights.
- Credential state begins as `absent`, lineage as `unlinked`, and disclosure as `unknown`. No authenticity claim is inferred from an upload.
- Firestore Rules allow owner-only reads and deny all client writes to origin records and event history.
- Account deletion and temporary Studio-export expiry cascade through origin event subcollections before deleting their parent records, preventing orphaned private provenance history.
- Policy and emulator tests cover record validation, stable generation IDs, privacy, and client-write denial.

This is an initial upload-provenance foundation only. Remix lineage, creator declarations, C2PA validation, public viewer projections, UI integration, deletion propagation, and staging/device acceptance remain outstanding until separately implemented and verified.

## Delivery sequence

### O1 — Audit and provenance foundation
- Map current media asset IDs, upload/transcode paths, creator IDs, Studio export paths, Lensverse paths, Firestore rules, server callables, and deletion lifecycle.
- Define a versioned schema that reuses existing canonical identifiers.
- Add server-side digest and event policy helpers with deterministic tests.
- Add append-only server write path and owner-scoped reads.
- Add rules and emulator tests proving clients cannot forge or mutate provenance.

### O2 — Creative DNA and remix lineage
- Add explicit remix/edit entry points to supported Create and Studio flows.
- Initial backend increment: authenticated callable records one-to-five source assets for an already-uploaded derivative, with idempotent event IDs, same-owner source validation, cycle prevention, and an eight-level graph-depth cap. Cross-account remix permissions remain denied until O3 creator controls exist.
- Resolve parent asset IDs server-side and validate permissions before derivative publication.
- Persist multi-parent lineage and prevent cycles, cross-account leaks, and unbounded graph traversal.
- Add a privacy-safe lineage viewer.

### O3 — Attribution and creator controls
- Initial backend increment: creators can set a per-asset remix policy (`closed` by default or `allow_with_attribution`) through an authenticated callable; changes append an owner-private audit event.
- Creator opt-in is necessary but not sufficient for cross-account remix. The current callable has no canonical asset-to-post visibility mapping, so cross-account lineage is now explicitly fail-closed; same-account remix remains available. Re-enable cross-account remix only after authoritative checks cover both-direction blocks, private-account follower approval, source-post visibility, and deletion/hidden/unavailable states.
- Source media must still exist, be processed, and match its server-recorded owner. Clients cannot write permission or attribution records directly.
- Creator controls are now exposed in the existing Create publishing flow and NEXORA Studio export panel. Both default to closed; opting in updates only newly uploaded media after the server reports the asset as uploaded/ready, then calls the owner-authenticated policy endpoint. A failed verification or policy update blocks publishing rather than silently claiming the permission was saved.
- Cross-account remix now requires exactly one canonical post bound to the source media asset, an explicitly public source post, matching source creator ownership, no private-account setting, no deleted/hidden/archived/draft/restricted state, and no block in either direction. The server checks the existing account preference records and rejects ambiguous or missing post bindings. Emulator tests cover public allow, private/follower-only deny, both-direction blocks, ambiguous bindings, and owner mismatch.
- Private-account remix remains disabled. The repository's canonical follow edge currently records a follow relationship but does not provide a verified accepted-follow request state, so the platform cannot safely distinguish an approved follower from an unapproved request. Do not infer approval from a plain follow edge.
- Creator correction requests, source-creator accept/reject responses, requester disputes, moderator-only dispute queue and final decisions, audit events, and idempotent inbox/push notifications are implemented. The creator inbox and claim-gated staff review panel are integrated into Activity and the Creator Dashboard's Origin & Attribution tab. Origin case transitions create idempotent in-app notifications, and Notifications includes a dedicated Origin & Attribution filter. The creator can preview the saved lineage snapshot for an owned derivative before submitting a correction request.
- The server continues to treat lineage as an immutable historical record. Corrections and final review decisions are appended to the case/audit workflow; they do not silently rewrite the original lineage. Creator declarations are not proof of authorship or rights ownership.
- Remaining O3 acceptance is a production/staging device pass and an operational policy review for staff adjudication. Private-account remix must remain closed until a canonical accepted-follower authorization model is implemented and tested.

### O4 — Credential interoperability
- **Initial O4 increment implemented:** the isolated Cloud Run media worker uses the maintained Content Authenticity Initiative Node SDK to inspect the exact immutable uploaded source generation before Sharp/FFmpeg transformations.
- The worker records only a bounded credential verdict and allow-listed validation codes; it does not persist arbitrary assertion text, author names, GPS, or raw manifest data in public-facing records.
- The SDK's `Trusted` validation state is the only state mapped to `verified`; `Valid` maps to `untrusted`, `Invalid` to `invalid`, missing validation output to `pending`, and a reader failure to `unsupported`. A missing manifest is `absent`.
- Credential inspection is generation-bound and reconciled across the asynchronous Storage finalizer and Cloud Run worker, so either event order preserves the same source-generation result.
- The media worker container is pinned to patched Node.js 22.23.4+ as required by the current SDK's documented TLS prerequisite. Credential inspection is performed on the original upload because transformed renditions may not retain the original C2PA binding.
- Native O4 integration coverage now includes an upstream CAI-signed fixture that validates as well-formed but untrusted, an ordinary image with no credential, a tampered-byte test that requires the SDK to report an invalid asset binding, malformed-source handling as unsupported, and a real image transcode check that refuses to carry the source credential verdict onto the rendition. The owner-only attribution preview now exposes the bounded credential state and allow-listed validation codes with an explicit explanation that C2PA does not prove truth or rights ownership. Remaining O4 validation: add a trusted fixture anchored in the approved production trust list, an invalid-signature fixture with a deterministic expected state, malformed-manifest and unsupported-format fixtures, and a post-transcode binding assertion; configure and review the production trust-anchor policy before surfacing a verified badge. No signing or credential-minting key has been introduced.

### O5 — Creator insights and fair recognition
- Added an owner-authenticated creator-insights callable and a Creator Dashboard panel for recorded remix activity.
- The first increment reports attributed source uses, distinct remixers, remixes created by the account, self-remix uses, deep lineage uses (depth 6+), and repeated source reuse patterns.
- Metrics are explicitly scoped to the latest 500 platform remix events and display the sample size/cap; they are not lifetime totals. The query returns aggregates only and does not expose other creators' identities. Deep-lineage counts include only events with an explicitly recorded depth; legacy events without that field remain unknown.
- Repeated-use and deep-lineage patterns are review signals, not findings of copying, fraud, or rights violations. No financial rewards or ranking boosts are calculated from these metrics.

### O6 — Cross-feature integration
- Integrate supported Create, Lensverse, Studio, posts, Giftverse media, and Discovery surfaces.
- Preserve existing camera, filters, upload, watermark, media worker, and creator flows.
- Do not show Origin controls where the underlying media path cannot provide reliable evidence.

### O7 — Security and release readiness
- Complete unit, rules, emulator, cross-account, retry, deletion, performance, accessibility, and mobile tests.
- Run full repository CI.
- Record staging/device acceptance separately from automated test success.
- No production readiness claim until required provider configuration and live acceptance checks pass.

## Required test matrix

- Forged owner, actor, parent asset, credential state, and content digest.
- Unauthorized access to private, blocked, removed, or deleted source media.
- Duplicate event retries and concurrent derivative creation.
- Self-parenting, cycles, excessive parents, excessive depth, and malformed references.
- Creator permission changes between preview and publish.
- C2PA absent, malformed, unsupported, invalid signature, untrusted signer, valid signature, and asset-binding mismatch.
- Re-encoding, resizing, transcoding, watermarking, and metadata stripping.
- Account deletion/export and source deletion with dependent derivatives.
- Public lineage projection must not expose private captions, URLs, GPS, device IDs, or hidden creator identity.
- Mobile low-memory and offline failure paths.

## Completion criteria

Origin is not complete until each shipped stage has real UI integration, trusted server behavior, restrictive rules, durable persistence, cross-account tests, retry/deletion handling, accessible mobile UI, passing CI, and explicit external/staging gates. Documentation or a UI badge alone does not count as implementation.


## O3 attribution correction baseline

- Added owner-only attribution preview for an asset's immutable recorded lineage.
- Added private correction cases tied to a derivative's recorded lineage event. The derivative creator submits a reason; only the attributed source creator can accept or reject it.
- The original requester can dispute a decided case. Case history remains separate from the immutable lineage event; accepting a correction does not silently rewrite provenance.
- Added a private case inbox scoped to the requester and attributed source creator.
- The creator inbox, claim-gated staff queue, final decisions, audit events, idempotent in-app notifications, and Firestore Emulator lifecycle tests are implemented. Create now persists the stable IDs of uploaded media on the post, including multi-media posts, and cross-account source checks resolve both primary and array-bound asset references. Staff reviewers must be independent of both creators in the case; the server rejects self-review even when a participant has a moderator claim. The operational adjudication policy is documented in `docs/NEXORA_ORIGIN_DISPUTE_REVIEW_POLICY.md`. Evidence attachments are not enabled; staff must not request sensitive identity documents or private media through informal channels.
- Cross-account remix is enabled only for uniquely bound, explicitly public source posts after server-side ownership, privacy, hidden/deleted-state, and both-direction block checks. Private-account remix remains disabled until a canonical accepted-follower authorization model exists.


## Public Origin lineage viewer

- The feed exposes a **View NEXORA Origin** action only for posts with a media asset and an explicitly public audience, and the UI is gated by VITE_NEXORA_ORIGIN_VIEWER_ENABLED (default off).
- The authenticated callable rechecks the derivative post, active account ownership, immutable remix event, an explicit allow-with-attribution or owner-remix permission snapshot, each source asset owner, and unique source-post binding at read time.
- A source is linked only while its account and post remain available/public, its account is not private, and viewer/source, viewer/derivative, and derivative/source block relationships remain clear. Missing, deleted, ambiguous or private sources are shown as unavailable. The payload includes only a profile-navigation reference for a currently public source; it does not return source post IDs or media asset IDs.
- The public projection returns only public source-post identity fields. It never returns source media URLs, private account details, raw credential data, or C2PA trust status.
- The viewer shows direct recorded parents only; it does not claim the lineage proves authorship, rights ownership, or factual truth.
- Keep the feature flag unset/false until the callable is deployed with matching Firestore policy and account-deletion cleanup for origin records is verified.
