import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { SheetIssueSeverity } from '@tour/shared';
import { columnLetter } from '../../lib/format';
import { rowKey } from './issues';

export interface GridColumn<T> {
  /** Tiêu đề cột – trùng tên cột trong thông báo lỗi để tô ô bị lỗi */
  label: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: string;
}

interface Props<T extends { row: number }> {
  tab: string;
  rows: T[];
  columns: GridColumn<T>[];
  rowSeverity: Map<string, SheetIssueSeverity>;
  cellSeverity: Map<string, SheetIssueSeverity>;
  /** Dòng đang được chọn từ danh sách lỗi */
  highlightRow?: number | null;
  onlyIssues?: boolean;
  pageSize?: number;
  emptyText?: string;
}

/**
 * Bảng hiển thị giống bảng tính: hàng chữ cái cột, số dòng gốc trên Sheet,
 * tô đỏ / vàng dòng và ô có vấn đề.
 */
export default function SheetGrid<T extends { row: number }>({
  tab,
  rows,
  columns,
  rowSeverity,
  cellSeverity,
  highlightRow,
  onlyIssues = false,
  pageSize = 30,
  emptyText = 'Không có dữ liệu',
}: Props<T>) {
  const [showAll, setShowAll] = useState(false);

  const visibleRows = useMemo(
    () => (onlyIssues ? rows.filter(r => rowSeverity.has(rowKey(tab, r.row))) : rows),
    [rows, onlyIssues, rowSeverity, tab],
  );

  // Cuộn tới dòng được chọn
  useEffect(() => {
    if (!highlightRow) return;
    const timer = setTimeout(() => {
      document.getElementById(`sheet-row-${tab}-${highlightRow}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 50);
    return () => clearTimeout(timer);
  }, [highlightRow, tab]);

  // Dòng được chọn từ danh sách lỗi nằm ngoài trang đầu → hiện tất cả để thấy
  const highlightHidden =
    highlightRow != null && visibleRows.findIndex(r => r.row === highlightRow) >= pageSize;
  const shown = showAll || highlightHidden ? visibleRows : visibleRows.slice(0, pageSize);
  const hidden = visibleRows.length - shown.length;

  return (
    <div className="sheet-grid-wrap">
      <table className="sheet-grid">
        <thead>
          <tr className="sheet-grid-letters">
            <th aria-hidden="true" />
            {columns.map((c, i) => (
              <th key={c.label} aria-hidden="true">
                {columnLetter(i)}
              </th>
            ))}
          </tr>
          <tr className="sheet-grid-header">
            <th className="sheet-grid-rownum">1</th>
            {columns.map(c => (
              <th key={c.label} style={{ width: c.width, textAlign: c.align }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.length === 0 && (
            <tr>
              <td className="sheet-grid-empty" colSpan={columns.length + 1}>
                {onlyIssues ? 'Không có dòng nào có vấn đề' : emptyText}
              </td>
            </tr>
          )}
          {shown.map(r => {
            const n = r.row;
            const severity = rowSeverity.get(rowKey(tab, n));
            const classes = [
              severity === 'ERROR' ? 'row-error' : severity === 'WARNING' ? 'row-warning' : '',
              highlightRow === n ? 'row-highlight' : '',
            ].join(' ');
            return (
              <tr key={n} id={`sheet-row-${tab}-${n}`} className={classes}>
                <td className="sheet-grid-rownum">{n}</td>
                {columns.map(c => {
                  const cell = cellSeverity.get(`${rowKey(tab, n)}|${c.label}`);
                  return (
                    <td
                      key={c.label}
                      style={{ textAlign: c.align }}
                      className={
                        cell === 'ERROR' ? 'cell-error' : cell === 'WARNING' ? 'cell-warning' : ''
                      }
                    >
                      {c.render(r)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {hidden > 0 && (
        <button
          type="button"
          className="link-button sheet-grid-more"
          onClick={() => setShowAll(true)}
        >
          … và {hidden} dòng nữa – hiện tất cả
        </button>
      )}
    </div>
  );
}
