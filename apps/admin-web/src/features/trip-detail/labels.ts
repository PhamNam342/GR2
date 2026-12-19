import type { AttendanceStatus, TripDetailResponse } from '@tour/shared';
import { ROUND_STATUS_LABEL } from '@tour/shared';
import { type Tone } from '../../components/ui';
import type { Round } from './types';

export const STATUS: Record<AttendanceStatus, { label: string; tone: Tone | 'info' }> = {
  PRESENT: { label: 'Có mặt', tone: 'success' },
  ABSENT: { label: 'Vắng', tone: 'danger' },
  UNMARKED: { label: 'Chưa điểm danh', tone: 'neutral' },
  EXCUSED: { label: 'Không tham gia', tone: 'warning' },
};

export const ROUND_STATUS: Record<Round['status'], { label: string; tone: Tone | 'info' }> = {
  DRAFT: { label: ROUND_STATUS_LABEL.DRAFT, tone: 'neutral' },
  OPENED: { label: ROUND_STATUS_LABEL.OPENED, tone: 'success' },
  CLOSED: { label: ROUND_STATUS_LABEL.CLOSED, tone: 'brand' },
};

export const TRIP_STATUS: Record<TripDetailResponse['status'], string> = {
  DRAFT: 'Nháp',
  READY: 'Sắp diễn ra',
  IN_PROGRESS: 'Đang chạy',
  COMPLETED: 'Đã hoàn thành',
  CANCELLED: 'Đã hủy',
};

/** ISO → "08:30 15/10" (giờ máy) – dùng cho giờ mở / đóng Round */
export const shortDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      })
    : '—';
