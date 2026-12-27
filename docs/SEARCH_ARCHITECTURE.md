# NEXORA Search Architecture

## Product contract

NEXORA Search is the in-app discovery entry point. It searches NEXORA data only; it is not a web search engine and it never exposes another user's private content.

The global Search modal and Explore search landing states are intentionally restrained:
- Search field.
- Recent conversations from the signed-in user's inbox.
- Suggested people, with profile navigation.

When a query is entered, results are drawn from the server-side universal index and the paginated public directory, with the viewer's own recent chat summaries searched locally in both search surfaces, and saved posts and VOH AI history searched locally in the global modal. Results use compact, scannable rows rather than large discovery cards, shortcut grids or trending-category chips.

## Searchable NEXORA records

The universal index supports:
- Registered people (publicly discoverable accounts, whether or not they have posted).
- Public posts and videos.
- Public Pages and Circles.
- Live sessions.
- Public events, polls, announcements and Page channel updates.
- Active business services.
- Hashtags derived from matching public posts and videos.

Another user's private content is never exposed. Public search excludes private posts, invite-only Circles, private Pages, suspended accounts and content hidden by block relationships. The viewer may search their own inbox's recent chat summaries, saved posts and VOH AI history locally; this does not search or index full private message history.

## Architecture

### Client

- `src/components/UniversalSearchModal.tsx`: primary global Search UI, recent conversations, suggested people, compact results and local search of the viewer's own chats/saved/AI history.
- `src/components/ExploreView.tsx`: Explore-tab search with the same recent-chat landing, chat-summary matching and public result navigation.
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

Production backfill completion and the remaining Functions/web release gates are recorded in [the 2026-12-27 production status report](./releases/nexora-search-backfill-2026-12-27.md). The index being populated does not mean the Search callables or write triggers are deployed.

## Query behavior and known limits

- Universal search accepts 2–80 characters and evaluates up to six query terms.
- Directory search accepts 2–40 characters and matches username/display-name prefixes.
- Universal search normalizes case, accents and punctuation; directory search normalizes case and Unicode compatibility forms and accepts an optional leading `@` for username searches.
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

