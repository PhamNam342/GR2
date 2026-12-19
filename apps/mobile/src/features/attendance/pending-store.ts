import { cache } from '../../storage/storage';

/**
 * Đếm số thao tác điểm danh chờ gửi của MỌI Round (mỗi Round có outbox riêng trong use-round).
 * Màn Tài khoản dùng để cảnh báo trước khi đăng xuất.
 */
const KEY = 'outbox:counts';
let counts: Record<string, number> | null = null;

async function load(): Promise<Record<string, number>> {
  counts ??= (await cache.get<Record<string, number>>(KEY)) ?? {};
  return counts;
}

export async function setPendingCount(roundId: string, n: number): Promise<void> {
  const c = await load();
  if ((c[roundId] ?? 0) === n) return;
  if (n > 0) c[roundId] = n;
  else delete c[roundId];
  await cache.set(KEY, c);
}

export async function totalPending(): Promise<number> {
  const c = await load();
  return Object.values(c).reduce((a, b) => a + b, 0);
}
