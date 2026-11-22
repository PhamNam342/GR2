import type {
  SheetAssignment,
  SheetBus,
  SheetGuide,
  SheetPassenger,
  SheetRound,
} from '@tour/shared';
import type { TripInfo } from './wizard-context';

export interface ReviewCheck {
  errors: string[];
  warnings: string[];
  /** Ô Xe × Round bị trùng Guide: `${busCode}|${roundOrder}` */
  conflictSlots: Set<string>;
}

const DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** "dd/MM/yyyy" → mốc ms đầu ngày / cuối ngày giờ Việt Nam; null nếu sai */
export function parseVnDate(value: string, edge: 'start' | 'end'): number | null {
  const m = DATE_RE.exec(value.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(
    y,
    mo - 1,
    d,
    edge === 'start' ? 0 : 23,
    edge === 'start' ? 0 : 59,
    edge === 'start' ? 0 : 59,
    edge === 'start' ? 0 : 999,
  );
  const check = new Date(utc);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return utc - 7 * 3600_000;
}

/**
 * Kiểm tra lại ngay trên trình duyệt sau khi Admin sửa ở bước 3.
 * Server vẫn kiểm tra lại toàn bộ khi tạo Trip – đây chỉ để báo sớm.
 */
export function checkReview(
  trip: TripInfo,
  passengers: SheetPassenger[],
  buses: SheetBus[],
  rounds: SheetRound[],
  guides: SheetGuide[],
  assignments: SheetAssignment[],
): ReviewCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const conflictSlots = new Set<string>();

  if (!trip.name.trim()) errors.push('Chưa nhập tên Trip');
  if (!trip.code.trim()) errors.push('Chưa nhập mã Trip');
  const start = parseVnDate(trip.startDate, 'start');
  const end = parseVnDate(trip.endDate, 'end');
  if (start === null) errors.push('Ngày bắt đầu phải có dạng dd/MM/yyyy');
  if (end === null) errors.push('Ngày kết thúc phải có dạng dd/MM/yyyy');
  if (start !== null && end !== null) {
    if (end < start) errors.push('Ngày kết thúc trước ngày bắt đầu');
    for (const r of rounds) {
      if (!r.startAt) continue;
      const at = new Date(r.startAt).getTime();
      if (at < start || at > end) errors.push(`${r.name} nằm ngoài thời gian Trip`);
    }
  }

  const joining = passengers.filter(p => p.joining);
  if (joining.length === 0) errors.push('Chưa có hành khách nào tham gia');

  // Một Guide không được giao 2 xe trong cùng Round
  for (const r of rounds) {
    const byGuide = new Map<string, string[]>();
    for (const a of assignments.filter(x => x.roundOrder === r.order)) {
      byGuide.set(a.guideEmail, [...(byGuide.get(a.guideEmail) ?? []), a.busCode]);
    }
    for (const [email, busCodes] of byGuide) {
      if (busCodes.length < 2) continue;
      const name = guides.find(g => g.email === email)?.fullName ?? email;
      errors.push(`${name} được giao ${busCodes.join(', ')} trong ${r.name}`);
      busCodes.forEach(b => conflictSlots.add(`${b}|${r.order}`));
    }
  }

  const missing = buses.flatMap(b =>
    rounds.filter(r => !assignments.some(a => a.busCode === b.code && a.roundOrder === r.order)),
  ).length;
  if (missing > 0) warnings.push(`${missing} ô Xe × Round chưa có Guide`);

  for (const b of buses) {
    const count = joining.filter(p => p.busCode === b.code).length;
    if (b.capacity !== null && count > b.capacity) {
      warnings.push(`${b.code} có ${count} khách, vượt sức chứa ${b.capacity}`);
    }
  }

  // Bắt buộc: điểm danh từng Round cần biết khách thuộc xe nào (server cũng chặn)
  const noBus = joining.filter(p => !p.busCode).length;
  if (noBus > 0) errors.push(`${noBus} hành khách tham gia chưa được xếp xe`);

  const newAccounts = guides.filter(g => g.account === 'WILL_CREATE').length;
  if (newAccounts > 0) warnings.push(`${newAccounts} Guide sẽ được tạo tài khoản mới khi tạo Trip`);

  return { errors, warnings, conflictSlots };
}
