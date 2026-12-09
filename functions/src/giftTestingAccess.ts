/**
 * NEXORA founder-only GiftVerse QA entitlement.
 *
 * This is deliberately scoped to catalogue purchasing and creator gift delivery.
 * It is not a wallet credit, finance-admin claim, payout entitlement, or general
 * account privilege. Test transactions never enter the spendable NEX ledger.
 */
const UNLIMITED_GIFT_TESTER_UIDS = new Set([
  'ZlpgbY3xwhXRA8rw4fMRmBZzxyA2',
]);

export function hasUnlimitedGiftTestingAccess(uid: unknown): boolean {
  return typeof uid === 'string' && UNLIMITED_GIFT_TESTER_UIDS.has(uid);
}
