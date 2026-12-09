import test from 'node:test';
import assert from 'node:assert/strict';
import { hasUnlimitedGiftTestingAccess } from '../src/giftTestingAccess.ts';

test('unlimited GiftVerse testing is restricted to the supplied founder UID', () => {
  assert.equal(hasUnlimitedGiftTestingAccess('ZlpgbY3xwhXRA8rw4fMRmBZzxyA2'), true);
  assert.equal(hasUnlimitedGiftTestingAccess('another-user-id'), false);
  assert.equal(hasUnlimitedGiftTestingAccess(''), false);
  assert.equal(hasUnlimitedGiftTestingAccess(null), false);
  assert.equal(hasUnlimitedGiftTestingAccess(undefined), false);
});
