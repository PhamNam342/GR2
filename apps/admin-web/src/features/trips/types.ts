import type { TripStatus } from '../../components/StatusBadge/StatusBadge';

export interface Trip {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  passengerCount: number;
  roundCount: number;
  status: TripStatus;
}
