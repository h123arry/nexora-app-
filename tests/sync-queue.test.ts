import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mergePendingActions, retainFailedAction, type PendingAction } from '../src/services/syncQueue';

const action = (id: string, retryCount = 0): PendingAction => ({
  id, action: 'savePost', payload: { id }, timestamp: 1, retryCount,
});

describe('offline sync queue persistence', () => {
  it('keeps failed actions after more than five retries', () => {
    const failed = retainFailedAction(action('post-1', 5));
    assert.equal(failed.retryCount, 6);
    assert.equal(failed.id, 'post-1');
  });

  it('keeps retry counts safe and bounded at the numeric limit', () => {
    const failed = retainFailedAction(action('post-2', Number.MAX_SAFE_INTEGER));
    assert.equal(failed.retryCount, Number.MAX_SAFE_INTEGER);
  });

  it('normalizes a legacy missing retry counter safely', () => {
    const legacy = { ...action('post-legacy'), retryCount: undefined } as unknown as PendingAction;
    assert.equal(retainFailedAction(legacy).retryCount, 1);
  });

  it('preserves actions added while an earlier queue snapshot is syncing', () => {
    const original = action('old');
    const added = action('new');
    assert.deepEqual(mergePendingActions([original], [], [original, added]), [added]);
  });

  it('keeps failed work while removing successful work', () => {
    const failed = action('failed', 1);
    const successful = action('successful');
    assert.deepEqual(mergePendingActions([failed, successful], [failed], [failed, successful]), [failed]);
  });

  it('preserves the incremented retry count instead of the stale live-queue snapshot', () => {
    const initial = action('retry');
    const failed = retainFailedAction(initial);
    const merged = mergePendingActions([initial], [failed], [initial]);
    assert.equal(merged[0].retryCount, 1);
  });

  it('keeps a concurrent payload edit and the failed attempt retry count', () => {
    const initial = action('retry');
    const failed = retainFailedAction(initial);
    const latest = { ...initial, payload: { id: 'retry', content: 'edited during sync' }, timestamp: 2 };
    const merged = mergePendingActions([initial], [failed], [latest]);
    assert.equal(merged[0].payload.content, 'edited during sync');
    assert.equal(merged[0].retryCount, 1);
  });
});
