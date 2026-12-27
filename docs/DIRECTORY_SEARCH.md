# NEXORA directory search

The directory callable is a server-backed, paginated prefix search. It complements the universal search index so registered members, Pages and public Circles can be discovered even when they have not published searchable posts.

## Searchable entities

- Registered public member usernames and display names, including accounts with no posts or an empty display name (username is used as the searchable title).
- Public Page usernames and display names.
- Public Circle names.
- Optional leading `@` for username searches.

The client requests results through the authenticated `searchNexoraDirectory` callable. Queries are normalized and limited to 2–40 characters. Results are cursor-paginated and bounded per category. The global Search modal and Explore search merge directory results with universal-index hits and deduplicate by stable entity ID.

## Privacy and moderation

The server enforces visibility; client-side filtering is not the security boundary.

- Exclude the viewer's own profile and seed/demo profiles.
- Exclude banned and actively suspended accounts.
- Exclude accounts blocked by the viewer or accounts that block the viewer.
- Return private profiles only when the viewer already follows them.
- Exclude private or suspended Pages and non-public Circles.
- Exclude Circle users listed in the Circle's banned-user array.
- Do not return email addresses, phone numbers, private settings, wallet fields or moderation metadata.

The universal search index separately excludes private posts, invite-only Circles, private Pages, deleted content and other ineligible source records. Private messages are never indexed or searched server-side. The viewer's own recent chat summaries, saved posts and VOH AI history are searched locally only where described in the search architecture.

## Release requirements

The 2026-12-27 historical index backfill is complete, but the production Functions deployment is still blocked by the disabled Cloud Build API. See [the production status report](./releases/nexora-search-backfill-2026-12-27.md). Do not declare directory or universal Search live until the corresponding callables and indexing triggers are deployed and verified.

Production release requires all Search callables and Firestore indexing triggers to be deployed through the production Functions workflow. The server-managed `searchIndex` collection must remain inaccessible to clients.

Historical records are not automatically indexed by deploying write triggers. After the Functions release, an authorized administrator must run `backfillNexoraSearchIndex` for every documented source, passing each returned cursor until `done: true`. Verify representative accounts, public content, Pages and Circles, plus private, blocked and restricted-account exclusions before declaring search fully operational.

See [SEARCH_ARCHITECTURE.md](./SEARCH_ARCHITECTURE.md) for the complete data-source list, backfill procedure and verification contract.
