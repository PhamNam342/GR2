import { CheckCircle2, CircleDashed, UserX, XCircle } from 'lucide-react';
import type { AttendanceStatus } from '@tour/shared';
import { StatCard } from '../../components/ui';

/** 4 ô thống kê + thanh tiến độ điểm danh của Round đang chọn */
export default function AttendanceStats({
  counts,
  needed,
  done,
}: {
  counts: Record<AttendanceStatus, number>;
  needed: number;
  done: number;
}) {
  return (
    <>
      <div className="ui-stat-grid td-stats">
        <StatCard
          compact
          icon={CheckCircle2}
          tone="success"
          label={`Có mặt${needed ? ` · ${Math.round((counts.PRESENT / needed) * 100)}%` : ''}`}
          value={counts.PRESENT}
        />
        <StatCard compact icon={XCircle} tone="danger" label="Vắng" value={counts.ABSENT} />
        <StatCard
          compact
          icon={CircleDashed}
          tone="neutral"
          label="Chưa điểm danh"
          value={counts.UNMARKED}
        />
        <StatCard
          compact
          icon={UserX}
          tone="warning"
          label="Không tham gia"
          value={counts.EXCUSED}
        />
      </div>
      <div className="td-progress" aria-label={`Hoàn thành ${done}/${needed}`}>
        <span
          className="td-progress-present"
          style={{ width: `${needed ? (counts.PRESENT / needed) * 100 : 0}%` }}
        />
        <span
          className="td-progress-absent"
          style={{ width: `${needed ? (counts.ABSENT / needed) * 100 : 0}%` }}
        />
      </div>
    </>
  );
}
