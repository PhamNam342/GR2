import type { AccountAssignment, AccountListItem, AccountSession } from '@tour/shared';
import type { Tone } from '../../components/ui';

export const ROLE_LABEL = { ADMIN: 'Admin', GUIDE: 'Guide' } as const;

export function statusOf(u: Pick<AccountListItem, 'isActive'>): {
  label: string;
  tone: Tone | 'info';
} {
  return u.isActive
    ? { label: 'Hoạt động', tone: 'success' }
    : { label: 'Đã khóa', tone: 'danger' };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "Vừa xong" · "08:12 hôm nay" · "Hôm qua" · "12/11/2026" */
export function lastSeen(iso: string | null, now = new Date()): string {
  if (!iso) return 'Chưa đăng nhập';
  const d = new Date(iso);
  const diffMin = (now.getTime() - d.getTime()) / 60_000;
  if (diffMin < 2) return 'Vừa xong';
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())} hôm nay`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Hôm qua';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function shortDateTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** Dòng phụ dưới "Hạ Long 3N2Đ · Xe 01" */
export function assignmentState(a: AccountAssignment): { text: string; className: string } {
  if (a.roundStatus === 'OPENED') {
    return { text: `Đang chạy · Round ${a.roundNo}/${a.roundCount}`, className: 'acc-ok' };
  }
  if (a.roundStatus === 'CLOSED') return { text: 'Đã xong', className: 'muted' };
  return { text: `Sắp tới · ${shortDateTime(a.scheduledAt)}`, className: 'acc-info' };
}

export function deviceLabel(s: AccountSession): string {
  const app =
    s.client === 'guide-app' ? 'App Guide' : s.client === 'admin-web' ? 'Admin Web' : 'Thiết bị';
  const platform =
    s.platform === 'ios'
      ? 'iPhone'
      : s.platform === 'android'
        ? 'Android'
        : s.platform === 'web'
          ? 'Trình duyệt'
          : null;
  return platform ? `${app} · ${platform}` : app;
}
