import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { cache } from '../storage/storage';

/**
 * GET có lưu bản sao trên máy: mở app khi mất mạng vẫn có dữ liệu lần trước.
 */
export function useCachedFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const fresh = await api<T>(path);
      setData(fresh);
      setError(null);
      setStale(false);
      void cache.set(`get:${path}`, fresh);
    } catch (err) {
      setError((err as Error).message);
      setStale(true);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void cache.get<T>(`get:${path}`).then(saved => {
      if (cancelled) return;
      if (saved) {
        setData(saved);
        setLoading(false);
      }
      void load();
    });
    return () => {
      cancelled = true;
    };
  }, [path, load]);

  return { data, error, loading, stale, reload: load };
}

export function formatTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** "17:30" nếu là hôm nay, ngược lại "07:00 · 19/12" */
export function formatClock(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${time} · ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
}

/** "18/12 – 20/12" (bỏ năm nếu là năm nay) */
export function formatDateRange(from: string | null, to: string | null): string {
  const short = (ymd: string | null) => {
    if (!ymd) return '—';
    const [y, m, d] = ymd.split('-');
    return Number(y) === new Date().getFullYear() ? `${d}/${m}` : `${d}/${m}/${y}`;
  };
  return from === to ? short(from) : `${short(from)} – ${short(to)}`;
}

/** "Thứ Sáu, 18/12" */
export function formatToday(): string {
  const d = new Date();
  const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return `${days[d.getDay()]}, ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
}

export function formatDate(ymd: string | null): string {
  return ymd ? ymd.split('-').reverse().join('/') : '—';
}
