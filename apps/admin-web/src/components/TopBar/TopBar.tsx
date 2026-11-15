import { Link, useLocation } from 'react-router-dom';
import { Bell, ChevronDown, ChevronRight } from 'lucide-react';
import './TopBar.css';

export default function TopBar() {
  const { pathname } = useLocation();

  const isCreateTrip = pathname === '/trips/create';

  return (
    <header className="topbar">
      <div className="topbar-breadcrumb">
        {isCreateTrip ? (
          <div className="topbar-breadcrumb-trail">
            <Link to="/trips" className="topbar-breadcrumb-link">
              Trips
            </Link>
            <ChevronRight size={14} className="topbar-breadcrumb-sep" />
            <span className="topbar-breadcrumb-active">Tạo Trip</span>
          </div>
        ) : (
          <span className="topbar-breadcrumb-title">
            {pathname === '/trips' ? 'Trips' : 'Admin'}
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
