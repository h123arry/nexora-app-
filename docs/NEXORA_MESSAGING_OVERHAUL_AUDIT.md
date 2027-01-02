# NEXORA Messaging Overhaul: Code Audit and Product References

**Status:** Working audit and implementation backlog. This document distinguishes verified repository behaviour from proposed work.
**Scope:** One-to-one conversations first, group chats second, Circle conversations as a related community surface.
**Design direction:** WhatsApp-level everyday usability with Telegram-inspired group controls, expressed in NEXORA's existing Midnight Luxury design system. Borrow interaction patterns, not another product's branding or layout.

## 1. Verified baseline in the current repository

### One-to-one messaging already present
- Firestore real-time conversation and message listeners; the active conversation loads the newest 50 messages and older history in cursor-based pages of 50.
- Optimistic local text sending, retryable failed messages, and persisted outgoing-message field allowlisting.
- Private R2-backed image, video, audio, document, and voice-note attachments; upload progress, cancellation, retry, and private media resolution.
- Voice recording and playback controls, playback speed, and seeking; PR #753 adds 1×/1.5×/2× speed selection and single-active-note playback.
- Reply-to-message references, emoji reactions, sender-side edit/delete, pinning, starring, message selection, and copy.
- Typing state, delivered/read receipts, push activity delivery, and message requests with accept/decline/block flows.
- Cross-device conversation pin/archive/mute preferences.
- Unread and Favorites filters across direct and group conversations are being added in this overhaul PR; favorite state is stored in account-owned, cross-device inbox preferences.
- In-conversation search highlights loaded messages and now exposes a loaded-history result count, older-page loading, next/previous result navigation, active-result highlighting, and Enter/Shift+Enter shortcuts. It is progressive client-side history search, not a server-side full-history search index.
- Direct voice/video call entry points are wired to the existing call-launch event.

### Group messaging already present
- Server-authenticated group creation and management endpoints.
- Owner/admin/member roles, permission settings for group info, adding members, and sending messages.
- Membership subcollection indexes, paginated member lists, and server-side member search.
- Invite links and QR display/scanning, member add/remove, admin assignment, leave-group flow.
- Group media and link gallery; PR #753 replaces the fixed recent-100 window with 50-message cursor pagination, media-type filters, and shared audio playback.
- Per-recipient delivered/read receipt model and group receipt counts.
- Shared message actions including replies, reactions, pinning, starring, and attachments.

### Circles are a separate community conversation surface
- Joined members can subscribe to Circle messages in real time and send text messages.
- Circle polls and voting are separate from direct/group chat message models.
- Circle chat keeps the latest 50 messages live. PR #797 adds bounded cursor pagination for older history and deduplicates older pages against live snapshots; merge and device acceptance are pending. Circle chat still has no reply/reaction layer or media attachments in the current chat model. Stable Firestore message IDs remain the message-list keys.
- Do not merge Circle discussion into private DMs or weaken Circle membership checks to reuse chat permissions.

## 2. High-priority work queue

### P0 — correctness, delivery, and privacy
1. Keep delivery/read receipts monotonic across multiple devices and overlapping snapshots. **Implemented in PR #753:** client-side transition checks, write-only receipt updates to avoid extra Firestore reads, matching security-rule guards, and regression tests.
2. Audit send idempotency and retry paths for text, voice, and attachments. A retry must never create a second visible message after the first write actually succeeded.
3. Verify upload cancellation cleans up temporary previews, abort controllers, and orphaned R2 objects where supported.
4. Verify blocked users, pending requests, removed group members, banned/suspended accounts, and private attachment access on both client and server.
5. Ensure unread counts and chat previews reconcile after sends, deletes, message requests, reconnects, and multiple-device activity.
6. Test reconnect/offline states: queued drafts, retry affordances, stale indicators, and duplicate prevention.

### P1 — one-to-one everyday experience
1. **Partially implemented in PR #753:** progressive older-page scanning, a loaded-history result count, next/previous result navigation, and jumps to matching messages. Remaining: sender filters and a server-side/full-history index. Do not imply the whole history was searched until all pages are scanned.
2. **Implemented in PR #753:** add an Unread filter and a Favorites filter backed by account-owned, cross-device inbox preferences, while preserving pin, archive, mute, and message-request behaviour.
3. Make media delivery feel immediate: stable pending bubble position, clear progress, cancel, retry, and edge-to-edge image/video presentation.
4. Complete message details: consistent sent/delivered/read states, per-message info, and accessible controls.
5. Polish reply navigation, edited/deleted states, reaction picker, attachment previews, voice-note recording and playback, and keyboard/system-back behaviour. The current translation affordance was wired to an empty callback, so it has been removed rather than left as a dead action; restore it only with a real translation service and clear language/result UX.
6. Add per-chat notification and media preferences with clear cross-device persistence.

### P1 — group experience
1. Make group info a complete, fast, edge-to-edge surface with OS back navigation, photo crop/position controls, description expansion, and paginated member lists.
2. Add clear admin capability controls and audit every privileged action on the server. Never trust client-side role flags.
3. **Implemented in PR #753:** shared group media and links now load in bounded 50-message cursor pages, with a Load older shared media action and All/Photos/Videos/Audio/Files filters. Continue with larger-group performance testing.
4. Add high-value group interactions: pinned-message overview, polls with close times and optional anonymous voting, event/invite cards, @all with admin-only rules at scale, mentions/replies, and controlled recent-history catch-up for members joining later.
5. Evaluate member tags, mention/reply inbox filters, and starting a side group from an existing group. Add only where the existing group model and moderation policies support them.
6. Add granular join approval, invite expiry/revocation, anti-spam limits, and notification controls.
7. Test large groups for listener count, query fan-out, unread receipt writes, and member-list responsiveness.

### P2 — Circle conversation consistency
1. Add bounded cursor pagination for Circle chat history while keeping the latest 50 messages realtime.
2. Review Circle message permissions, membership revocation, moderation, and abuse reporting.
3. Consider rich attachments, replies, reactions, and pinned announcements only where they fit the Circle model and are backed by Circle-specific authorization.
4. Keep Circle polls/events and community governance integrated without making Circle chat a second private messenger.

## 3. Product references

These are product-behaviour references, not code dependencies:

- WhatsApp Messaging: chat filters, pinned messages, formatting, reactions, translation, voice-note speed/transcripts, HD media, and file controls. https://www.whatsapp.com/messaging
- WhatsApp 2026 group upgrades: poll closing times, anonymous voting, short edit window for polls, @all mentions with admin-only limits in larger groups, and creating a side group from an existing group. https://about.fb.com/news/2026/08/were-upgrading-your-whatsapp-group-chats/
- WhatsApp group catch-up and inbox filters: recent message history for new members, longer-lived pinned messages, group status, and filters for unread mentions/replies. https://blog.whatsapp.com/never-miss-what-matters-in-your-group-chats
- WhatsApp Group Chats: group events, polls, pinned updates, join approvals, and disappearing messages. https://www.whatsapp.com/groups
- WhatsApp Help — pin messages: duration choices and group permission behaviour. https://faq.whatsapp.com/294619079641794/
- WhatsApp Help — reactions: message and media reactions. https://faq.whatsapp.com/424198503229937/
- WhatsApp Help — disappearing messages: 24-hour, 7-day, and 90-day timers, with group admin controls. https://faq.whatsapp.com/515705483748188/
- Telegram FAQ: group search, sender filters, replies, mentions, granular admin rights, member permissions, and large-group operations. https://www.telegram.org/faq
- Telegram Group Chats: contextual reply navigation and mentions. https://telegram.org/tour/groups

## 4. Acceptance standard

A feature is not complete because its button renders. For each change:
- Verify the client interaction, loading/empty/error states, and system-back behaviour.
- Verify Firestore rules and server authorization independently of the UI.
- Add unit/rules tests for edge cases and regression paths.
- Test two real accounts and at least one group with multiple members.
- Test slow network, offline/reconnect, retry, duplicate-send, and cross-device updates.
- Keep private media private; do not make billing-dependent Firebase changes or weaken access checks to hide quota symptoms.
- Merge and deploy only after the relevant CI checks pass, then verify production behaviour.

## 5. Explicit non-goals
- Do not replace the existing chat collections or introduce a parallel messenger.
- Do not copy WhatsApp/Telegram branding or their exact UI.
- Do not claim end-to-end encryption unless the key-management and protocol implementation actually provides it.
- Do not claim a full-history search until older messages are actually searched.
