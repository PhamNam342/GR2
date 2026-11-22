import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bus, MapPin, Users, UserCheck, SlidersHorizontal, LogOut } from 'lucide-react';
import './Sidebar.css';
import { apiFetch, setAccessToken } from '../../lib/api';

const navItems = [
  { label: 'Trips', icon: MapPin, path: '/trips' },
  { label: 'Hành khách', icon: Users, path: '/passengers' },
  { label: 'Xe', icon: Bus, path: '/buses' },
  { label: 'Tài khoản', icon: UserCheck, path: '/accounts' },
];

const systemItems = [{ label: 'Cài đặt', icon: SlidersHorizontal, path: '/settings' }];

export default function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();

  async function handleLogout() {
    // Thu hồi phiên phía server (blacklist access token, xóa cookie refresh)
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAccessToken(null);
    navigate('/login');
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="sidebar-brand-icon" aria-hidden="true">
          <Bus size={20} strokeWidth={2.2} />
        </div>
        <div className="sidebar-brand-text">
          <strong>Tour Attendance</strong>
          <small>Admin</small>
        </div>
      </div>

      <nav className="sidebar-nav">
        <p className="sidebar-section-label">QUẢN LÝ</p>
        <ul className="sidebar-menu">
          {navItems.map(item => {
            const Icon = item.icon;
            const isTripsActive = item.path === '/trips' && location.pathname.startsWith('/trips');
            return (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  className={({ isActive }) =>
                    `sidebar-link${isActive || isTripsActive ? ' sidebar-link-active' : ''}`
                  }
                >
                  <span className="sidebar-link-icon">
                    <Icon size={18} strokeWidth={2} />
                  </span>
                  <span>{item.label}</span>
                </NavLink>
              </li>
            );
          })}
        </ul>

        <p className="sidebar-section-label">HỆ THỐNG</p>
        <ul className="sidebar-menu">
          {systemItems.map(item => {
            const Icon = item.icon;
            return (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  className={({ isActive }) =>
                    `sidebar-link${isActive ? ' sidebar-link-active' : ''}`
                  }
                >
                  <span className="sidebar-link-icon">
                    <Icon size={18} strokeWidth={2} />
                  </span>
                  <span>{item.label}</span>
                </NavLink>
              </li>
            );
          })}
          <li>
            <button className="sidebar-link sidebar-logout" onClick={handleLogout}>
              <span className="sidebar-link-icon">
                <LogOut size={18} strokeWidth={2} />
              </span>
              <span>Đăng xuất</span>
            </button>
          </li>
        </ul>
      </nav>
    </aside>
  );
}
