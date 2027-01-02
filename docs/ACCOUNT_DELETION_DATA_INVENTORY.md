# NEXORA Account Deletion Data Inventory

This inventory describes the trusted account-deletion cleanup contract. It is a source and test checklist, not a claim that every external provider or production data store has been exercised.

## Circle and community records

When a member account is deleted, the trusted worker must:

- Delete the account's `communities/{communityId}/members/{uid}`, `mutes/{uid}`, and `bans/{uid}` records across every Circle.
- Remove the UID from denormalized `admins`, `moderators`, `bannedUsers`, `mutedUsers`, and `pendingMembers` arrays; redact `creatorId` when the Circle has a different owner.
- Remove deleted-authored post IDs from the Circle's `pinnedPosts` array before recursively deleting those posts.
- Remove the account's RSVP from each Circle event and decrement the event attendee count transactionally.
- Remove the account's vote from each Circle poll and decrement the matching option count transactionally.
- Delete Circle posts, messages, announcements, and reports authored by the deleted account.
- Redact the deleted UID and free-text moderation notes from retained reports and audit events where the account was the actor, target, or reviewer.
- Remove invitations created by the account.

When the deleted account owns a Circle, the current policy is **recursive deletion of the Circle and all nested Firestore records**. Ownership is not transferred automatically. A future transfer flow must require explicit owner consent and a separately verified recipient before account deletion can proceed.

## Preserved records

- Other members' Circle memberships, posts, messages, votes, RSVPs, and moderation state are preserved.
- Moderation records that remain necessary for accountability are retained with account references and free-text notes removed.
- Circle-owned records are not kept after owner deletion; nested collections must not be orphaned.
- The existing worker removes `mediaAssets` and `privateChatMediaAssets` metadata plus Firebase Storage user-owned prefixes.
- Before Firestore metadata is deleted, the worker obtains a Google service identity token and calls the leased internal R2 cleanup endpoint. The endpoint removes `users/{uid}/media/`, `processed/{uid}/`, and the account's private-chat media prefixes, including orphaned objects under those owner-scoped prefixes.
- R2 cleanup is fail-closed: a missing R2 configuration, invalid service identity, stale lease, or failed object deletion prevents the account-deletion worker from continuing. Production defaults to `https://nexoraapp.com.ng`; non-production Firebase projects must explicitly configure `NEXORA_INTERNAL_API_URL` and, if needed, `NEXORA_INTERNAL_API_AUDIENCE` to their matching HTTPS server. No new Google Cloud API or billing enablement is required.

## Operational safeguards

- Queries are paginated in bounded batches.
- Event RSVP and poll vote counters are adjusted transactionally.
- Account deletion remains paused while a creator payout is in a non-terminal provider state.
- This cleanup must pass Firestore Emulator tests for cross-Circle membership removal, actor/target redaction, owner recursive deletion, and preservation of other members' data.
- Production deployment must continue to use the pinned project and explicit function allowlist. Do not enable Google Cloud APIs or billing as a side effect of deployment.

## Future Circle data

Any new Circle subcollection or denormalized UID field must be added to this inventory and the cleanup tests before it is considered production-ready. At minimum, review new membership, role, moderation, invite, event, poll, post, message, report, media, and audit records.
