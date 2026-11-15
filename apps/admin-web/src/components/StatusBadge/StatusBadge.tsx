import './StatusBadge.css';

export type TripStatus = 'PLANNED' | 'RUNNING' | 'COMPLETED';

interface StatusBadgeProps {
  status: TripStatus;
}

const labels: Record<TripStatus, string> = {
  PLANNED: 'PLANNED',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
};

export default function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span className={`status-badge status-badge-${status.toLowerCase()}`}>{labels[status]}</span>
  );
}
