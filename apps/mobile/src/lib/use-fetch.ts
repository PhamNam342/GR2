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

export function formatDate(ymd: string | null): string {
  return ymd ? ymd.split('-').reverse().join('/') : '—';
}
