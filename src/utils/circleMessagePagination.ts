export interface CircleMessagePageRecord {
  id: string;
  createdAtMs: number;
}

/**
 * Merge an older page with the live message window without duplicating
 * documents that may have appeared in both snapshots. Results stay oldest-first.
 */
export function mergeCircleMessagePages<T extends CircleMessagePageRecord>(
  current: readonly T[],
  incoming: readonly T[],
): T[] {
  const byId = new Map<string, T>();
  for (const message of incoming) byId.set(message.id, message);
  for (const message of current) byId.set(message.id, message);
  return [...byId.values()].sort((left, right) =>
    left.createdAtMs - right.createdAtMs || left.id.localeCompare(right.id),
  );
}
