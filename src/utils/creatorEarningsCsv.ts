import type { CreatorGiftEarning } from '../services/creatorEarningsService';

function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Spreadsheet formula injection protection for creator-controlled gift labels.
  if (/^[\u0000-\u0020]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function buildCreatorEarningsCsv(records: CreatorGiftEarning[]): string {
  const rows: Array<Array<string | number | null>> = [
    ['Date', 'Gift', 'Quantity', 'Nominal Gift Value NEX', 'Creator Share NEX', 'Status', 'Test Only'],
    ...records.map(record => [record.createdAt, record.giftName, record.quantity, record.grossNex, record.testOnly ? 0 : record.creatorShareNex, record.testOnly ? 'test_only_not_withdrawable' : record.status, record.testOnly ? 'yes' : 'no']),
  ];
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}
