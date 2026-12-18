import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import type { AttendanceStatus, TripDetailResponse } from '@tour/shared';
import { EmptyState, Notice } from '../../components/ui';
import { initials } from '../../components/ui/initials';
import { imageVariant } from '../buses/api';
import { formatPhone } from '../../lib/format';
import { STATUS, shortDateTime } from './labels';
import type { Passenger, Round } from './types';
import PassengerRow from './PassengerRow';

/** Bảng điểm danh: lọc theo Xe / trạng thái / tìm kiếm, Guide của Xe, từng hành khách */
export default function AttendancePanel({
  trip,
  tripId,
  round,
  passengers,
  counts,
  busById,
  guideName,
  highlight,
  snapLoading,
  onRefresh,
}: {
  trip: TripDetailResponse;
  tripId: string;
  round: Round;
  passengers: Passenger[];
  counts: Record<AttendanceStatus, number>;
  busById: Map<string, TripDetailResponse['buses'][number]>;
  guideName: Map<string, string>;
  highlight: Record<string, number>;
  snapLoading: boolean;
  onRefresh: () => void;
}) {
  const [busFilter, setBusFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | 'ALL'>('ALL');
  const [query, setQuery] = useState('');

  const visible = passengers.filter(p => {
    if (busFilter !== 'ALL' && p.assignedTripBusId !== busFilter) return false;
    if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    return (
      !q ||
      p.fullName.toLowerCase().includes(q) ||
      p.passengerCode.toLowerCase().includes(q) ||
      (p.phone ?? '').includes(q)
    );
  });

  return (
    <section className="ui-card ui-card-flush">
      <div className="td-toolbar">
        <div className="ui-segmented" role="group" aria-label="Lọc theo xe">
          <button
            type="button"
            aria-pressed={busFilter === 'ALL'}
            onClick={() => setBusFilter('ALL')}
          >
            Tất cả xe
          </button>
          {trip.buses.map(b => {
            const list = passengers.filter(p => p.assignedTripBusId === b.tripBusId);
            const marked = list.filter(p => p.status === 'PRESENT' || p.status === 'ABSENT').length;
            const need = list.filter(p => p.status !== 'EXCUSED').length;
            const guide = round.guides.find(g => g.tripBusId === b.tripBusId);
            return (
              <button
                key={b.tripBusId}
                type="button"
                aria-pressed={busFilter === b.tripBusId}
                title={guide ? `Guide: ${guide.fullName}` : 'Chưa có Guide'}
                onClick={() => setBusFilter(b.tripBusId)}
              >
                {b.imageUrl && (
                  <img
                    className="bus-thumb"
                    src={imageVariant(b.imageUrl, 'c_fill,w_48,h_48')}
                    alt=""
                  />
                )}
                {b.code}{' '}
                <span className="muted">
                  {marked}/{need}
                </span>
              </button>
            );
          })}
        </div>
        <select
          className="form-select td-status-select"
          value={statusFilter}
          aria-label="Lọc theo trạng thái"
          onChange={e => setStatusFilter(e.target.value as AttendanceStatus | 'ALL')}
        >
          <option value="ALL">Mọi trạng thái</option>
          {(Object.keys(STATUS) as AttendanceStatus[]).map(s => (
            <option key={s} value={s}>
              {STATUS[s].label} ({counts[s]})
            </option>
          ))}
        </select>
        <div className="td-search">
          <Search size={16} className="muted" />
          <input
            className="form-input"
            type="search"
            value={query}
            placeholder="Tìm tên, mã, SĐT"
            aria-label="Tìm hành khách"
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label="Tải lại"
          onClick={onRefresh}
        >
          {snapLoading ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
        </button>
      </div>

      {busFilter !== 'ALL' && (
        <div className="td-guide-line">
          {(() => {
            const g = round.guides.find(x => x.tripBusId === busFilter);
            return g ? (
              <>
                <span className="ui-avatar ui-avatar-sm">{initials(g.fullName)}</span>
                Guide {round.title}: <strong>{g.fullName}</strong>
                {g.phone && (
                  <a href={`tel:${g.phone}`} className="link-button">
                    {g.phone}
                  </a>
                )}
              </>
            ) : (
              <span className="text-warning">Xe này chưa có Guide trong {round.title}</span>
            );
          })()}
          {(() => {
            const bus = busById.get(busFilter);
            return bus ? (
              <>
                <span className="muted">·</span>
                {bus.driverName || bus.driverPhone ? (
                  <span>
                    Tài xế <strong>{bus.driverName ?? '(chưa có tên)'}</strong>
                    {bus.driverPhone && (
                      <>
                        {' '}
                        <a href={`tel:${bus.driverPhone}`} className="link-button">
                          {formatPhone(bus.driverPhone)}
                        </a>
                      </>
                    )}
                  </span>
                ) : (
                  <span className="muted">Chưa có tài xế</span>
                )}
                <Link
                  to={`/buses?bus=${bus.busId}&trip=${tripId}`}
                  className="link-button"
                  style={{ marginLeft: 'auto' }}
                >
                  {bus.imageUrl ? 'Xem / đổi ảnh xe' : 'Thêm ảnh xe'} {bus.plate}
                </Link>
              </>
            ) : null;
          })()}
        </div>
      )}

      {round.status === 'DRAFT' && (
        <div style={{ padding: '0 20px' }}>
          <Notice tone="info" title="Round chưa mở">
            Danh sách bên dưới là trạng thái ban đầu. Guide điểm danh được sau khi Round mở (tự mở{' '}
            {shortDateTime(round.scheduledAt)}).
          </Notice>
        </div>
      )}

      {!snapLoading && visible.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Không có khách phù hợp"
          description="Thử bỏ bộ lọc hoặc tìm theo từ khóa khác."
        />
      ) : (
        <div className="ui-table-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="ui-table">
            <thead>
              <tr>
                <th>Hành khách</th>
                <th>Số điện thoại</th>
                <th>Xe</th>
                <th>Trạng thái</th>
                <th>Cập nhật</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody aria-busy={snapLoading}>
              {visible.map(p => (
                // key đổi khi có cập nhật → dòng gắn lại, chạy hiệu ứng nháy một lần
                <PassengerRow
                  key={`${p.tripPassengerId}-${highlight[p.tripPassengerId] ?? 0}`}
                  p={p}
                  busCode={id => (id ? (busById.get(id)?.code ?? '?') : null)}
                  guideName={id => (id ? (guideName.get(id) ?? 'Admin') : 'Hệ thống')}
                  flash={Boolean(highlight[p.tripPassengerId])}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
