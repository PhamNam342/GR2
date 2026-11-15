import { Search } from 'lucide-react';
import type { TripStatus } from '../../components/StatusBadge/StatusBadge';
import './TripFilters.css';

type FilterTab = 'ALL' | TripStatus;

interface TripFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  activeTab: FilterTab;
  onTabChange: (tab: FilterTab) => void;
}

const tabs: { key: FilterTab; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PLANNED', label: 'PLANNED' },
  { key: 'RUNNING', label: 'RUNNING' },
  { key: 'COMPLETED', label: 'COMPLETED' },
];

export default function TripFilters({
  search,
  onSearchChange,
  activeTab,
  onTabChange,
}: TripFiltersProps) {
  return (
    <div className="trip-filters">
      <div className="trip-search-wrapper">
        <Search size={16} className="trip-search-icon" />
        <input
          className="trip-search-input"
          type="text"
          placeholder="Tìm theo tên hoặc mã Trip"
          value={search}
          onChange={e => onSearchChange(e.target.value)}
        />
      </div>
      <div className="trip-filter-tabs">
        {tabs.map(tab => (
          <button
            key={tab.key}
            className={`trip-filter-tab${activeTab === tab.key ? ' trip-filter-tab-active' : ''}`}
            onClick={() => onTabChange(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export type { FilterTab };
