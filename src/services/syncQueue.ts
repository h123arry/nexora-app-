export interface PendingAction {
  id: string;
  action: 'saveUser' | 'savePost' | 'addComment' | 'addFollow' | 'removeFollow' | 'addNotification' | 'createPage' | 'createCommunity' | 'report' | 'saveDraft' | 'logActivity' | 'sendMessage' | 'updatePrivacy';
  payload: any;
  timestamp: number;
  retryCount: number;
}

/**
 * Keep failed work while preserving actions added or updated during a flush.
 * Successful entries from the original snapshot are intentionally removed.
 */
export function mergePendingActions(
  initialQueue: PendingAction[],
  failedActions: PendingAction[],
  latestQueue: PendingAction[],
): PendingAction[] {
  const initialById = new Map(initialQueue.map(item => [item.id, item]));
  const failedById = new Map(failedActions.map(item => [item.id, item]));
  const mergedQueue = new Map<string, PendingAction>();

  for (const latest of latestQueue) {
    const initial = initialById.get(latest.id);
    const failed = failedById.get(latest.id);
    const wasAddedDuringFlush = !initial;
    const wasUpdatedDuringFlush = Boolean(initial && latest.timestamp > initial.timestamp);

    if (wasAddedDuringFlush || wasUpdatedDuringFlush) {
      // Preserve edits made during the flush, but carry forward the retry
      // count from the failed attempt for the same action.
      mergedQueue.set(latest.id, failed
        ? { ...latest, retryCount: failed.retryCount }
        : latest);
    } else if (failed) {
      // The unchanged snapshot must not overwrite the incremented retry count.
      mergedQueue.set(latest.id, failed);
    }
    // Successful unchanged snapshot entries are intentionally removed.
  }

  // A failed action must survive even if another part of the app removed it
  // from the live queue while the original snapshot was being processed.
  for (const failed of failedActions) {
    if (!mergedQueue.has(failed.id)) mergedQueue.set(failed.id, failed);
  }

  return [...mergedQueue.values()];
}

/** Retain failed work indefinitely; retry limits must never delete user data. */
export function retainFailedAction(action: PendingAction): PendingAction {
  const currentRetryCount = Number.isSafeInteger(action.retryCount) && action.retryCount >= 0 ? action.retryCount : 0;
  return { ...action, retryCount: Math.min(Number.MAX_SAFE_INTEGER, currentRetryCount + 1) };
}
