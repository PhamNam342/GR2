import type { SheetIssue, SheetIssueSeverity } from '@tour/shared';

/** Tên tab trong Sheet (trùng SHEET_TABS của @tour/shared; khai báo lại để không import runtime CJS) */
export const TAB_LABELS = {
  passengers: 'Hành khách',
  buses: 'Xe',
  rounds: 'Round',
  guides: 'Guide',
  assignments: 'Phân công',
} as const;

export type TabKey = keyof typeof TAB_LABELS;

export function tabKeyOf(label: string | undefined): TabKey | null {
  const entry = Object.entries(TAB_LABELS).find(([, v]) => v === label);
  return entry ? (entry[0] as TabKey) : null;
}

export function rowKey(tab: string | undefined, row: number | undefined): string {
  return `${tab ?? ''}|${row ?? ''}`;
}

/** Mức nặng nhất của từng dòng: dùng tô màu dòng trong bảng */
export function severityByRow(issues: SheetIssue[]): Map<string, SheetIssueSeverity> {
  const map = new Map<string, SheetIssueSeverity>();
  for (const issue of issues) {
    if (!issue.row) continue;
    const key = rowKey(issue.tab, issue.row);
    if (issue.severity === 'ERROR' || !map.has(key)) map.set(key, issue.severity);
  }
  return map;
}

/** Ô bị lỗi: `${tab}|${row}|${column}` */
export function issueCells(issues: SheetIssue[]): Map<string, SheetIssueSeverity> {
  const map = new Map<string, SheetIssueSeverity>();
  for (const issue of issues) {
    if (!issue.row || !issue.column) continue;
    const key = `${rowKey(issue.tab, issue.row)}|${issue.column}`;
    if (issue.severity === 'ERROR' || !map.has(key)) map.set(key, issue.severity);
  }
  return map;
}

export function issueLocation(issue: SheetIssue): string {
  const parts = [issue.tab, issue.row ? `dòng ${issue.row}` : null].filter(Boolean);
  return parts.join(' · ');
}
