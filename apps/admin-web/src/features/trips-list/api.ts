import type { TripListResponse, TripListStatus } from '@tour/shared';
import { apiFetch } from '../../lib/api';

export function listTrips(params: { status?: TripListStatus; q?: string }) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  const query = qs.toString();
  return apiFetch<TripListResponse>(`/api/trips${query ? `?${query}` : ''}`);
}
