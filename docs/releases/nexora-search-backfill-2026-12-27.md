# NEXORA production search backfill status — 2026-12-27

## Historical index backfill

<badge>Complete</badge>

- Firebase project: `nexora-prod-voiceharrison`
- Firestore database: `default`
- Execution: production Workload Identity Federation with the existing deployment service account
- Workflow run: [52179272887](https://github.com/h123arry/nexora-app-/actions/runs/52179272887)
- Backfill implementation: the same `syncUniversalSearchRecord` helper used by the Functions indexers
- Safety: preflight cap of 5,000 source documents; observed upper-bound count was 359; no billing or API enablement changes were made
- Result: 123 valid source documents processed and the index verified by kind counts

| Indexed kind | Documents |
|---|---:|
| People | 77 |
| Posts | 16 |
| Videos | 28 |
| Circles | 2 |
| Pages | 0 |
| Live sessions | 0 |
| Events | 0 |
| Services | 0 |
| Updates | 0 |
| Polls | 0 |
| Announcements | 0 |
| **Total indexed** | **123** |

The preflight collection-group counts are an upper bound because collection-group queries also see documents outside the expected Circle/Page parent paths. The runner indexed only records matching the documented source paths and existing eligibility rules. The one-time runner and workflow were removed from the repository after the successful run; the completed progress record remains in Firestore.

## What is not released yet

The historical index is populated, but this does **not** mean global Search is fully live:

1. The production Functions deployment workflow successfully targeted the correct project and deployed Firestore rules.
2. The Functions deployment then stopped because `cloudbuild.googleapis.com` is disabled and the GitHub deployment identity cannot enable it.
3. No Firebase Functions were deployed by that attempt. Search callables, directory callables and write triggers therefore still need a successful production Functions deployment.
4. The Render web service has not been deployed with the merged Search and profile UI changes. Automatic deployment is disabled.
5. The three-account founder/admin bootstrap is still outstanding. Account UIDs must not be committed to the repository or exposed in public workflow logs; use the secure one-time bootstrap process.

## Safe release order

1. Confirm whether Cloud Build API can be enabled without violating the project's no-billing requirement. Do not enable billing or paid services without explicit approval.
2. Deploy the approved Firebase Functions and verify the Search/directory callables and indexing triggers in the production project.
3. Verify search results for public profiles with and without posts, public posts/videos, Pages, Circles, and private/blocked/restricted accounts.
4. Complete the secure founder/admin bootstrap and verify the claims.
5. Deploy the Render web app only after the backend is ready, then run production smoke tests.

The index backfill is complete; the Functions and web release gates remain open.
