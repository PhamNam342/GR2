import type { Trip } from './types';

/** Mock data – thay bằng API call thật sau */
export const mockTrips: Trip[] = [
  {
    id: '1',
    name: 'Hà Nội – Hạ Long 3 ngày',
    startDate: '20/10/2026',
    endDate: '22/10/2026',
    passengerCount: 60,
    roundCount: 3,
    status: 'RUNNING',
  },
  {
    id: '2',
    name: 'Đà Nẵng – Hội An',
    startDate: '05/11/2026',
    endDate: '07/11/2026',
    passengerCount: 48,
    roundCount: 2,
    status: 'PLANNED',
  },
  {
    id: '3',
    name: 'Sapa 2 ngày',
    startDate: '12/09/2026',
    endDate: '13/09/2026',
    passengerCount: 36,
    roundCount: 2,
    status: 'COMPLETED',
  },
  {
    id: '4',
    name: 'Ninh Bình 1 ngày',
    startDate: '28/08/2026',
    endDate: '28/08/2026',
    passengerCount: 52,
    roundCount: 1,
    status: 'COMPLETED',
  },
];
