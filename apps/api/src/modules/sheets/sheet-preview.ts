import {
  SHEET_TABS,
  type SheetIssue,
  type SheetPreviewResponse,
  type SheetTabKey,
} from '@tour/shared';
import type { RawSpreadsheet } from './google-sheets.client.js';
import { parseSheet, type RawTabs } from './sheet-parser.js';
import { sameName } from './sheet-text.util.js';
import {
  applyGuideAccounts,
  sortIssues,
  validateSheet,
  type ValidationContext,
} from './sheet-validator.js';

export type GuideLookup = (
  email: string,
) => Promise<{ role: string; isActive: boolean } | null>;

/**
 * Ghép các bước: dữ liệu thô từ Google → chuẩn hóa → kiểm tra → trạng thái tài khoản Guide.
 * Dùng chung cho API (có database) và lệnh chạy thử `sheet:preview` (không có database).
 */
export async function buildSheetPreview(
  raw: RawSpreadsheet,
  ctx: ValidationContext,
  guideLookup?: GuideLookup,
  readAt = new Date(),
): Promise<SheetPreviewResponse> {
  const issues: SheetIssue[] = [];
  const tabs: RawTabs = {};

  for (const [key, name] of Object.entries(SHEET_TABS) as [
    SheetTabKey,
    string,
  ][]) {
    const title = raw.tabTitles.find((t) => sameName(t, name));
    if (title && raw.values[title]) {
      tabs[key] = raw.values[title];
    } else {
      issues.push({
        severity: 'ERROR',
        code: 'SHEET_TAB_MISSING',
        tab: name,
        message: `Sheet chưa có tab "${name}". Các tab hiện có: ${raw.tabTitles.join(', ') || '(không có)'}`,
      });
    }
  }

  const parsed = parseSheet(tabs);
  issues.push(...parsed.issues, ...validateSheet(parsed.data, ctx));
  if (guideLookup) {
    issues.push(...(await applyGuideAccounts(parsed.data, guideLookup)));
  }

  const sorted = sortIssues(issues);
  const { data } = parsed;
  return {
    sheet: {
      spreadsheetId: raw.spreadsheetId,
      title: raw.title,
      readAt: readAt.toISOString(),
    },
    summary: {
      passengers: data.passengers.length,
      joining: data.passengers.filter((p) => p.joining).length,
      buses: data.buses.length,
      rounds: data.rounds.length,
      guides: data.guides.length,
      assignments: data.assignments.length,
      errors: sorted.filter((i) => i.severity === 'ERROR').length,
      warnings: sorted.filter((i) => i.severity === 'WARNING').length,
    },
    data,
    issues: sorted,
  };
}

export const REQUIRED_TAB_NAMES: string[] = Object.values(SHEET_TABS);
