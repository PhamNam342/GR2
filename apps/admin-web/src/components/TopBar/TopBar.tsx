import { Link, useLocation } from 'react-router-dom';
import { Bell, ChevronDown, ChevronRight } from 'lucide-react';
import './TopBar.css';

export default function TopBar() {
  const { pathname } = useLocation();

  const isCreateTrip = pathname.startsWith('/trips/create');
  const createTripStep: Record<string, string> = {
    '/trips/create/sheet': 'Xác nhận dữ liệu từ Sheet',
    '/trips/create/manual': 'Nhập thủ công',
    '/trips/create/review': 'Xem lại và tạo',
  };
  const subStep = createTripStep[pathname];
  const isTripDetail = !isCreateTrip && /^\/trips\/[^/]+$/.test(pathname);

  return (
    <header className="topbar">
      <div className="topbar-breadcrumb">
        {isCreateTrip ? (
          <div className="topbar-breadcrumb-trail">
            <Link to="/trips" className="topbar-breadcrumb-link">
              Trips
            </Link>
            <ChevronRight size={14} className="topbar-breadcrumb-sep" />
            {subStep ? (
              <>
                <Link to="/trips/create" className="topbar-breadcrumb-link">
                  Tạo Trip
                </Link>
                <ChevronRight size={14} className="topbar-breadcrumb-sep" />
                <span className="topbar-breadcrumb-active">{subStep}</span>
              </>
            ) : (
              <span className="topbar-breadcrumb-active">Tạo Trip</span>
            )}
          </div>
        ) : isTripDetail ? (
          <div className="topbar-breadcrumb-trail">
            <Link to="/trips" className="topbar-breadcrumb-link">
              Trips
            </Link>
            <ChevronRight size={14} className="topbar-breadcrumb-sep" />
            <span className="topbar-breadcrumb-active">Chi tiết Trip</span>
          </div>
        ) : (
          <span className="topbar-breadcrumb-title">
            {pathname === '/trips' ? 'Trips' : pathname === '/buses' ? 'Xe' : 'Admin'}
          </span>
        )}
      </div>

      <div className="topbar-right">
        <button className="topbar-notification" aria-label="Thông báo">
          <Bell size={18} strokeWidth={2} />
        </button>

        <div className="topbar-user">
          <span className="topbar-avatar">N</span>
          <span className="topbar-username">Nam</span>
          <ChevronDown size={14} className="topbar-caret" />
        </div>
      </div>
    </header>
  );
}
