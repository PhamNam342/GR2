import type { CreateTripRequest } from '@tour/shared';
import { cloneTabs } from '../../sheets/__fixtures__/sample-sheet.js';
import { parseSheet } from '../../sheets/sheet-parser.js';

export const SAMPLE_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit';

/**
 * Body POST /api/trips dựng từ Sheet mẫu (10 khách, 3 xe, 3 Round, 7 Guide):
 * P006 không tham gia Round 2, P008 không tham gia Round 2 và 3, P010 không tham gia chuyến.
 */
export function sampleCreateTripRequest(
  status: 'DRAFT' | 'READY' = 'READY',
  mutateTabs?: (tabs: Record<string, string[][]>) => void,
): CreateTripRequest {
  const tabs = cloneTabs();
  mutateTabs?.(tabs);
  const { data } = parseSheet({
    passengers: tabs['Hành khách'],
    buses: tabs['Xe'],
    rounds: tabs['Round'],
    guides: tabs['Guide'],
    assignments: tabs['Phân công'],
  });
  return {
    status,
    trip: {
      name: 'Hạ Long T10',
      code: 'HL-T10',
      startDate: '20/10/2026',
      endDate: '22/10/2026',
      sheetUrl: SAMPLE_SHEET_URL,
    },
    ...data,
  };
}
