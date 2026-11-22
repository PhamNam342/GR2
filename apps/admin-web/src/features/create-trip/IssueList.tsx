import { useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronRight, XCircle } from 'lucide-react';
import type { SheetIssue } from '@tour/shared';
import { Chip } from '../../components/ui';
import { issueLocation } from './issues';

interface Props {
  issues: SheetIssue[];
  severity: 'ERROR' | 'WARNING';
  onSelect?: (issue: SheetIssue) => void;
  /** Số mục hiện trước khi bấm "Xem tất cả" */
  limit?: number;
  /** Thay tiêu đề mặc định (ví dụ lỗi do server trả về khi tạo Trip) */
  title?: ReactNode;
}

/** Danh sách lỗi (đỏ, chặn) hoặc cảnh báo (vàng) – Figma: Issue row. Bấm để nhảy tới dòng. */
export default function IssueList({ issues, severity, onSelect, limit = 6, title }: Props) {
  const [expanded, setExpanded] = useState(false);
  const items = issues.filter(i => i.severity === severity);
  if (items.length === 0) return null;

  const isError = severity === 'ERROR';
  const shown = expanded ? items : items.slice(0, limit);
  const Icon = isError ? XCircle : AlertTriangle;
  const rowClass = `issue-row ${isError ? 'issue-row-error' : 'issue-row-warning'}`;

  return (
    <section className="issue-list-v2" aria-label={isError ? 'Lỗi' : 'Cảnh báo'}>
      <div
        className="issue-row-title"
        style={{ color: isError ? 'var(--c-danger)' : 'var(--c-warning)' }}
      >
        <Icon size={16} />
        {title ?? (isError ? `${items.length} lỗi cần sửa` : `${items.length} cảnh báo cần xem`)}
        <Chip tone={isError ? 'danger' : 'warning'}>{isError ? 'Lỗi · chặn' : 'Cảnh báo'}</Chip>
      </div>
      {shown.map((issue, index) => {
        const where = issueLocation(issue);
        const body = (
          <>
            <Icon size={18} />
            <span className="issue-row-text">
              <span className="issue-row-title">{issue.message}</span>
              {where && <span className="issue-row-desc">{where}</span>}
            </span>
          </>
        );
        const key = `${issue.code}-${issue.tab}-${issue.row}-${index}`;
        return onSelect && issue.row ? (
          <button
            key={key}
            type="button"
            className={`${rowClass} issue-row-link`}
            onClick={() => onSelect(issue)}
          >
            {body}
            <ChevronRight size={16} />
          </button>
        ) : (
          <div key={key} className={rowClass}>
            {body}
          </div>
        );
      })}
      {items.length > limit && (
        <button type="button" className="link-button" onClick={() => setExpanded(v => !v)}>
          {expanded ? 'Thu gọn' : `Xem tất cả ${items.length} mục`}
        </button>
      )}
    </section>
  );
}
