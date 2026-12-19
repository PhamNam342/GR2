/** Gom xe theo Trip, nhãn trạng thái, bộ lọc – dùng cho trang Xe */

import type { BusListItem } from '@tour/shared';
import { type Tone } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { formatYmd } from '../../lib/format';

export const vnDate = (value: string | null) => formatYmd(value, '');

export type TripRef = BusListItem['trips'][number];
export type TripStatus = TripRef['status'];
export type Filter = 'ACTIVE' | 'DONE' | 'ALL';

export const TRIP_STATUS: Record<TripStatus, { label: string; tone: Tone | 'info' }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  READY: { label: 'Sắp diễn ra', tone: 'info' },
  IN_PROGRESS: { label: 'Đang chạy', tone: 'success' },
  COMPLETED: { label: 'Đã xong', tone: 'brand' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

/** Thứ tự nhóm: đang chạy → sắp diễn ra (gần nhất trước) → đã xong (mới nhất trước) → nháp */
export const STATUS_ORDER: Record<TripStatus, number> = {
  IN_PROGRESS: 0,
  READY: 1,
  COMPLETED: 2,
  CANCELLED: 3,
  DRAFT: 4,
};

export const isActive = (s: TripStatus) => s === 'READY' || s === 'IN_PROGRESS';
export const inFilter = (s: TripStatus, f: Filter) =>
  f === 'ALL' || (f === 'ACTIVE' ? isActive(s) : s === 'COMPLETED' || s === 'CANCELLED');

export interface Row {
  bus: BusListItem;
  /** null = xe chưa thuộc Trip nào */
  trip: TripRef | null;
}

export interface Group {
  key: string;
  trip: TripRef | null;
  rows: Row[];
}

export const tripDates = (t: TripRef) =>
  t.startDate
    ? t.endDate && t.endDate !== t.startDate
      ? `${vnDate(t.startDate)} – ${vnDate(t.endDate)}`
      : vnDate(t.startDate)
    : 'Chưa đặt ngày';

export const errorText = (err: unknown) =>
  err instanceof ApiError
    ? err.status === 413
      ? 'Ảnh quá 5 MB'
      : err.message
    : 'Không kết nối được máy chủ';

/** Gom xe theo Trip (một xe có thể thuộc nhiều Trip → xuất hiện ở mỗi Trip) */
export function groupByTrip(items: BusListItem[]): Group[] {
  const groups = new Map<string, Group>();
  const unused: Row[] = [];
  for (const bus of items) {
    if (bus.trips.length === 0) unused.push({ bus, trip: null });
    for (const trip of bus.trips) {
      const g = groups.get(trip.tripId) ?? { key: trip.tripId, trip, rows: [] };
      g.rows.push({ bus, trip });
      groups.set(trip.tripId, g);
    }
  }
  const sorted = [...groups.values()].sort((a, b) => {
    const ta = a.trip as TripRef;
    const tb = b.trip as TripRef;
    const byStatus = STATUS_ORDER[ta.status] - STATUS_ORDER[tb.status];
    if (byStatus) return byStatus;
    const da = ta.startDate ?? '9999';
    const db = tb.startDate ?? '9999';
    return ta.status === 'COMPLETED' || ta.status === 'CANCELLED'
      ? db.localeCompare(da)
      : da.localeCompare(db);
  });
  sorted.forEach(g => g.rows.sort((a, b) => a.trip!.busCode.localeCompare(b.trip!.busCode)));
  if (unused.length) sorted.push({ key: 'unused', trip: null, rows: unused });
  return sorted;
}
