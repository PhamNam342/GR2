import type { RoundSnapshotResponse, TripDetailResponse } from '@tour/shared';

export type Round = TripDetailResponse['rounds'][number];
export type Passenger = RoundSnapshotResponse['passengers'][number];
