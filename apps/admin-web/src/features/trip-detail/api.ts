import type {
  RoundSnapshotResponse,
  RoundTransitionResponse,
  TripDetailResponse,
} from '@tour/shared';
import { apiFetch, apiPost } from '../../lib/api';

export const getTripDetail = (tripId: string) =>
  apiFetch<TripDetailResponse>(`/api/trips/${tripId}`);

export const getRoundSnapshot = (roundId: string) =>
  apiFetch<RoundSnapshotResponse>(`/api/rounds/${roundId}/snapshot`);

export const openRound = (roundId: string, closePrevious = false) =>
  apiPost<RoundTransitionResponse>(`/api/rounds/${roundId}/open`, { closePrevious });

export const closeRound = (roundId: string) =>
  apiPost<RoundTransitionResponse>(`/api/rounds/${roundId}/close`, {});
