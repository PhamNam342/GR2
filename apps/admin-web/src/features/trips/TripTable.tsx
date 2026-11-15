import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Trip } from './types';
import StatusBadge from '../../components/StatusBadge/StatusBadge';
import './TripTable.css';

interface TripTableProps {
  trips: Trip[];
  total: number;
  page: number;
  onPageChange: (page: number) => void;
}

export default function TripTable({ trips, total, page, onPageChange }: TripTableProps) {
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div className="trip-table-wrapper">
      <table className="trip-table">
        <thead>
          <tr>
            <th>Trip</th>
            <th>Thời gian</th>
            <th>Hành khách</th>
            <th>Round</th>
            <th>Trạng thái</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {trips.map(trip => (
            <tr key={trip.id}>
              <td className="trip-table-name">{trip.name}</td>
              <td>
                {trip.startDate === trip.endDate
                  ? trip.startDate
                  : `${trip.startDate}–${trip.endDate}`}
              </td>
              <td>{trip.passengerCount}</td>
              <td>{trip.roundCount}</td>
              <td>
                <StatusBadge status={trip.status} />
              </td>
              <td className="trip-table-action">
                <ChevronRight size={16} className="trip-table-chevron" />
              </td>
            </tr>
          ))}
          {trips.length === 0 && (
            <tr>
              <td colSpan={6} className="trip-table-empty">
                Không tìm thấy Trip nào.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="trip-table-footer">
        <span className="trip-table-info">
          Hiển thị {start}–{end} trong {total} Trip
        </span>
        <div className="trip-table-pagination">
          <button
            className="trip-page-btn"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Trang trước"
          >
            <ChevronLeft size={14} />
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              className={`trip-page-btn${p === page ? ' trip-page-btn-active' : ''}`}
              onClick={() => onPageChange(p)}
            >
              {p}
            </button>
          ))}
          <button
            className="trip-page-btn"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Trang sau"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
