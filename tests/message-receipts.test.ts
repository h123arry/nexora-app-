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

test('Firestore rules prevent direct and group receipt regression', async () => {
  const rules = await (await import('node:fs/promises')).readFile(
    new URL('../firestore.rules', import.meta.url),
    'utf8',
  );
  assert.match(rules, /resource\.data\.get\('status', ''\) != 'read' \|\| request\.resource\.data\.status == 'read'/);
  assert.match(rules, /previousReceipt\.get\('status', ''\) != 'read' \|\| nextReceipt\.status == 'read'/);
});

test('receipt writes use a transaction and the monotonic transition guard', async () => {
  const service = await (await import('node:fs/promises')).readFile(
    new URL('../src/services/dataService.ts', import.meta.url),
    'utf8',
  );
  assert.match(service, /runTransaction\(db, async transaction =>/);
  assert.match(service, /new FieldPath\('recipientReceipts', uid as string, 'status'\)/);
  assert.match(service, /shouldAdvanceMessageReceipt\(current, status\)/);
  assert.match(service, /shouldAdvanceMessageReceipt\(snapshot\.get\('status'\), status\)/);
});
