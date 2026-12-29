import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldAdvanceMessageReceipt } from '../src/utils/messageReceipts';

test('message receipts only move forward', () => {
  assert.equal(shouldAdvanceMessageReceipt('sent', 'delivered'), true);
  assert.equal(shouldAdvanceMessageReceipt('sent', 'read'), true);
  assert.equal(shouldAdvanceMessageReceipt('delivered', 'read'), true);
  assert.equal(shouldAdvanceMessageReceipt('read', 'delivered'), false);
  assert.equal(shouldAdvanceMessageReceipt('read', 'read'), false);
  assert.equal(shouldAdvanceMessageReceipt('delivered', 'delivered'), false);
});

test('unknown and missing receipt states can advance to delivered or read', () => {
  assert.equal(shouldAdvanceMessageReceipt(undefined, 'delivered'), true);
  assert.equal(shouldAdvanceMessageReceipt('queued', 'read'), true);
});
