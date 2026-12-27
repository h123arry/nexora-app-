# NEXORA Search Architecture

## Product contract

NEXORA Search is the in-app discovery entry point. It searches NEXORA data only; it is not a web search engine and it does not expose private conversations or private content.

The Search landing state is intentionally restrained:
- Search field.
- Recent searches, stored per signed-in user on the current device.
- Suggested people, with profile navigation and follow actions.

When a query is entered, results are drawn from the server-side universal index and the paginated public directory. Results should use compact, scannable rows rather than large discovery cards or a row of category chips.

## Searchable NEXORA records

The universal index supports:
- Registered people (publicly discoverable accounts, whether or not they have posted).
- Public posts and videos.
- Public Pages and Circles.
- Live sessions.
- Public events, polls, announcements and Page channel updates.
- Active business services.
- Hashtags derived from matching public posts and videos.

Private messages, private chat history, private posts, invite-only Circles, private Pages, suspended accounts and content hidden by block relationships are not public search results.

## Architecture

### Client

- `src/components/ExploreView.tsx`: Search UI, recent searches, suggested people, result navigation and pagination.
- `src/services/firebase/universalSearchService.ts`: calls the authenticated `searchNexora` callable.
- `src/services/firebase/directorySearchService.ts`: calls the authenticated `searchNexoraDirectory` callable.

The directory result set is merged with universal results without hiding people, Pages or Circles merely because another search source returned a hit. Duplicate entities are removed by stable entity ID.

### Server

- `functions/src/universalSearch.ts`: normalization, prefix and typo-tolerant candidate lookup, relevance ranking, cursor pagination and visibility rechecks.
- `functions/src/directorySearch.ts`: username/display-name prefix search, Pages/Circles directory lookup, pagination and privacy/block filtering.
- `functions/src/index.ts`: authenticated callable endpoints, Firestore write triggers and the admin-only index backfill callable.

The universal search projection is stored in the server-managed `searchIndex` collection. Clients must not read or write this collection directly.

### User indexing

`indexPublicProfileForSearch` listens to `users/{userId}` create/update/delete events. It indexes a profile independently of post creation. This is the key guarantee that a registered member can be found without publishing content.

The separate directory search queries the `users` collection by username and display-name prefixes. It is also independent of posts.

## Privacy and safety rules

Search must enforce visibility on the server, not rely on hiding results in the UI:
- Exclude the signed-in viewer's own account from people discovery.
- Exclude seed/demo profiles.
- Exclude active banned or suspended accounts.
- Respect both `privacy.isPrivate` and `privacy.isPrivateAccount`.
- Respect blocks in privacy, messaging and feed preference lists in both directions.
- Private profiles are returned only when the viewer follows them.
- Recheck Page and Circle visibility at query time.
- Exclude private posts, invite-only Circles, deleted/removed records and other ineligible source records.

Do not weaken Firestore rules or expose the `searchIndex` collection to make search work.

## Existing data and index backfill

Firestore write triggers index new and changed records. They do not automatically populate the search index for every historical document that existed before the triggers were deployed.

The admin-only `backfillNexoraSearchIndex` callable processes one source in batches of 100. Supported source names are:
`users`, `posts`, `pages`, `communities`, `liveSessions`, `circlePosts`, `circleEvents`, `circlePolls`, `circleAnnouncements`, `pageServices`, and `pageUpdates`.

For a complete historical index:
1. Deploy the current Functions code and Firestore indexes/rules through the approved release process.
2. As an authorized administrator, call `backfillNexoraSearchIndex` for each supported source.
3. Pass each returned `nextCursor` into the next call for that same source until `done: true`.
4. Record the completion of each source. Do not assume the index is complete merely because the callable or UI exists.
5. Verify representative accounts with and without posts, private accounts, blocked accounts, public posts, Pages and Circles.

The callable is restricted to users with an admin/founder/super-admin claim. Do not attempt to bypass that check or run the backfill with a normal user account.

## Query behavior and known limits

- Universal search accepts 2–80 characters and evaluates up to six query terms.
- Directory search accepts 2–40 characters and matches username/display-name prefixes.
- Universal search normalizes case, accents and punctuation; directory search normalizes case and Unicode compatibility forms.
- Results are paginated with opaque query-bound cursors.
- Typo fallback is bounded and is not a general fuzzy-search engine.
- Firestore is not a full-text search engine. If product requirements later demand language-aware stemming, broad fuzzy matching, typo correction across every term or very large-scale ranking, evaluate a dedicated search provider separately. Do not add one without an explicit product and infrastructure decision.

## Verification

Run from the repository root:

```sh
npm run lint
npm run functions:build
npm run test:engagement
```

The engagement suite includes the directory and universal search emulator tests. These tests require the Firestore Emulator. The release owner must also verify that the deployed Firestore triggers and Functions are active and complete the historical backfill before claiming full production-wide discoverability.

## Reference documentation

- [Cloud Firestore query limitations](https://firebase.google.com/docs/firestore/query-data/queries)
- [Cloud Firestore index management](https://firebase.google.com/docs/firestore/query-data/indexing)
- [Apple: Design intuitive search experiences](https://developer.apple.com/videos/play/wwdc2026/292/)

