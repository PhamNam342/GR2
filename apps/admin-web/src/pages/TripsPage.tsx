import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import TripStatsCards from '../features/trips/TripStatsCards';
import TripFilters from '../features/trips/TripFilters';
import type { FilterTab } from '../features/trips/TripFilters';
import TripTable from '../features/trips/TripTable';
import { mockTrips } from '../features/trips/mockData';
import './TripsPage.css';

export default function TripsPage() {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [page, setPage] = useState(1);

  const filteredTrips = useMemo(() => {
    let result = mockTrips;

    // Filter by status tab
    if (activeTab !== 'ALL') {
      result = result.filter(t => t.status === activeTab);
    }

    // Filter by search
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(t => t.name.toLowerCase().includes(q));
    }

    return result;
  }, [search, activeTab]);

  // Reset to page 1 when filter changes
  const handleTabChange = (tab: FilterTab) => {
    setActiveTab(tab);
    setPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  return (
    <div className="trips-page">
      <div className="trips-page-header">
        <div>
          <h1 className="trips-page-title">Trips</h1>
          <p className="trips-page-subtitle">Quản lý các chuyến đi và theo dõi điểm danh.</p>
        </div>
        <Link className="trips-create-btn" to="/trips/create">
          <Plus size={16} strokeWidth={2.5} />
          <span>Tạo Trip</span>
        </Link>
      </div>

      <TripStatsCards trips={mockTrips} />

      <TripFilters
        search={search}
        onSearchChange={handleSearchChange}
        activeTab={activeTab}
        onTabChange={handleTabChange}
      />

      <TripTable
        trips={filteredTrips}
        total={filteredTrips.length}
        page={page}
        onPageChange={setPage}
      />
    </div>
  );
}
