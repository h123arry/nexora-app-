# Rate-limit record retention

Transient rate-limit documents must not accumulate indefinitely. The Firestore index configuration enables TTL on the `expiresAt` timestamp for:

- `payoutOtpRateLimits`
- `ngnBankLookupRateLimits`
- `chatMediaRateLimits`
- `chatMediaPlaybackRateLimits`

The bank-lookup limiter writes `expiresAt` as a Firestore-compatible Date/Timestamp. The other three collections already write Date/Timestamp values.

TTL is asynchronous cleanup, not a real-time security boundary. Expired documents can remain visible until Firestore processes the deletion; rate-limit decisions must continue to use window counters and timestamps, never the assumption that TTL already removed a record.

The field overrides disable unnecessary single-field indexes on these expiry-only fields. A repository regression test verifies all four TTL policies.

Deploying `firestore.indexes.json` applies the TTL configuration to the selected Firebase project. This change does not deploy indexes or alter the production project. Staging verification and explicit owner approval are required before deployment.
