import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeCircleMessagePages } from '../src/utils/circleMessagePagination';

test('merges older Circle message pages in chronological order', () => {
  const current = [
    { id: 'm3', createdAtMs: 300 },
    { id: 'm4', createdAtMs: 400 },
  ];
  const older = [
    { id: 'm1', createdAtMs: 100 },
    { id: 'm2', createdAtMs: 200 },
  ];
  assert.deepEqual(mergeCircleMessagePages(current, older), [
    { id: 'm1', createdAtMs: 100 },
    { id: 'm2', createdAtMs: 200 },
    { id: 'm3', createdAtMs: 300 },
    { id: 'm4', createdAtMs: 400 },
  ]);
});

test('deduplicates documents shared by a live snapshot and an older page', () => {
  const current = [
    { id: 'm2', createdAtMs: 200, content: 'updated' },
    { id: 'm3', createdAtMs: 300, content: 'latest' },
  ];
  const incoming = [
    { id: 'm1', createdAtMs: 100, content: 'older' },
    { id: 'm2', createdAtMs: 200, content: 'stale' },
  ];
  assert.deepEqual(mergeCircleMessagePages(current, incoming), [
    { id: 'm1', createdAtMs: 100, content: 'older' },
    { id: 'm2', createdAtMs: 200, content: 'updated' },
    { id: 'm3', createdAtMs: 300, content: 'latest' },
  ]);
});
