import assert from 'node:assert/strict';
import test from 'node:test';
import { createSecureId, secureRandomInt } from '../src/utils/secureId';

test('createSecureId returns unique prefixed identifiers', () => {
  const ids = Array.from({ length: 256 }, () => createSecureId('test'));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(id => /^test-[0-9a-f-]{32,36}$/i.test(id)));
});

test('secureRandomInt stays within inclusive bounds', () => {
  for (let i = 0; i < 500; i += 1) {
    const value = secureRandomInt(4, 9);
    assert.ok(Number.isInteger(value));
    assert.ok(value >= 4 && value <= 9);
  }
  assert.equal(secureRandomInt(7, 7), 7);
});

test('secureRandomInt rejects invalid or unbounded ranges', () => {
  assert.throws(() => secureRandomInt(2.5, 8), /valid integer range/);
  assert.throws(() => secureRandomInt(9, 8), /valid integer range/);
  assert.throws(() => secureRandomInt(0, 0x100000000), /range is too large/);
});
