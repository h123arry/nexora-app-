import test from 'node:test';
import assert from 'node:assert/strict';
import { giftDeliveryReferences, isEligiblePublicPostGift, validateGiftDeliveryInput } from '../functions/src/giftDeliveryPolicy.ts';

const valid = {
  recipientId: 'creator_123', giftId: 'dragon-01', quantity: 2,
  contextType: 'live', contextId: 'live_session_1', idempotencyKey: 'request_key_12345',
};

test('validates bounded gift delivery requests', () => {
  assert.deepEqual(validateGiftDeliveryInput(valid), valid);
  assert.throws(() => validateGiftDeliveryInput({ ...valid, quantity: 21 }));
  assert.throws(() => validateGiftDeliveryInput({ ...valid, quantity: 0 }));
  const postGift = { ...valid, contextType: 'post', contextId: 'post_123' };
  assert.deepEqual(validateGiftDeliveryInput(postGift), postGift);
  assert.throws(() => validateGiftDeliveryInput({ ...valid, contextType: 'unsupported' }));
  assert.throws(() => validateGiftDeliveryInput({ ...valid, idempotencyKey: 'short' }));
  assert.throws(() => validateGiftDeliveryInput({ ...valid, recipientId: 'bad/id' }));
});

test('creates stable, opaque ledger references for retries', () => {
  const first = giftDeliveryReferences('sender_1', 'request_key_12345');
  const retry = giftDeliveryReferences('sender_1', 'request_key_12345');
  const other = giftDeliveryReferences('sender_2', 'request_key_12345');
  assert.deepEqual(first, retry);
  assert.notEqual(first.transactionId, other.transactionId);
  assert.match(first.transactionId, /^gift_[a-f0-9]+$/);
  assert.match(first.requestId, /^gift_req_[a-f0-9]+$/);
});

test('post gifts are restricted to the public post creator and active posts', () => {
  const eligible = { exists: true, creatorId: 'creator_123', recipientId: 'creator_123', audience: 'public' };
  assert.equal(isEligiblePublicPostGift(eligible), true);
  assert.equal(isEligiblePublicPostGift({ ...eligible, exists: false }), false);
  assert.equal(isEligiblePublicPostGift({ ...eligible, creatorId: 'someone_else' }), false);
  assert.equal(isEligiblePublicPostGift({ ...eligible, audience: 'followers' }), false);
  assert.equal(isEligiblePublicPostGift({ ...eligible, isArchived: true }), false);
  assert.equal(isEligiblePublicPostGift({ ...eligible, isDraft: true }), false);
});
