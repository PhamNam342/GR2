import './StatCard.css';

interface StatCardProps {
  label: string;
  value: number;
  color?: 'default' | 'blue' | 'orange' | 'green';
}

export default function StatCard({ label, value, color = 'default' }: StatCardProps) {
  return (
    <div className="stat-card">
      <span className="stat-card-label">{label}</span>
      <span className={`stat-card-value stat-card-value-${color}`}>{value}</span>
    </div>
  );
}
