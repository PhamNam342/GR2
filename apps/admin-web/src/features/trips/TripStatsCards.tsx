import type { Trip } from './types';
import StatCard from '../../components/StatCard/StatCard';
import './TripStatsCards.css';

interface TripStatsCardsProps {
  trips: Trip[];
}

export default function TripStatsCards({ trips }: TripStatsCardsProps) {
  const running = trips.filter(t => t.status === 'RUNNING').length;
  const planned = trips.filter(t => t.status === 'PLANNED').length;
  const completed = trips.filter(t => t.status === 'COMPLETED').length;

  return (
    <div className="trip-stats-row">
      <StatCard label="Đang chạy" value={running} color="blue" />
      <StatCard label="Sắp diễn ra" value={planned} color="orange" />
      <StatCard label="Đã hoàn thành" value={completed} color="green" />
    </div>
  );
}
