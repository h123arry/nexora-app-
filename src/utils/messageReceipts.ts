export type MessageReceiptStatus = 'sent' | 'delivered' | 'read';

const RECEIPT_RANK: Record<MessageReceiptStatus, number> = {
  sent: 0,
  delivered: 1,
  read: 2,
};

/** Receipt state is monotonic: a late delivery event must never undo a read receipt. */
export function shouldAdvanceMessageReceipt(
  current: unknown,
  next: 'delivered' | 'read',
): boolean {
  const currentRank = current === 'read' || current === 'delivered' || current === 'sent'
    ? RECEIPT_RANK[current]
    : -1;
  return RECEIPT_RANK[next] > currentRank;
}
