import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, CheckCircle2, ChevronDown, ChevronRight, KeyRound } from 'lucide-react';
import { initials } from '../ui/initials';
import { getMe, type Me } from '../../features/accounts/api';
import ChangePasswordDialog from '../../features/accounts/ChangePasswordDialog';
import './TopBar.css';

const TITLES: Record<string, string> = {
  '/trips': 'Trips',
  '/buses': 'Xe',
  '/accounts': 'Tài khoản',
};

export default function TopBar() {
  const { pathname } = useLocation();
  const [me, setMe] = useState<Me | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getMe()
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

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
          <span className="topbar-breadcrumb-title">{TITLES[pathname] ?? 'Admin'}</span>
        )}
      </div>

      <div className="topbar-right">
        <button className="topbar-notification" aria-label="Thông báo">
          <Bell size={18} strokeWidth={2} />
        </button>

        <div ref={menuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="topbar-user"
            style={{ border: 0, background: 'transparent', font: 'inherit', cursor: 'pointer' }}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(o => !o)}
          >
            <span className="topbar-avatar">{me ? initials(me.fullName) : '…'}</span>
            <span className="topbar-username">{me?.fullName ?? ''}</span>
            <ChevronDown size={14} className="topbar-caret" />
          </button>
          {menuOpen && (
            <div className="acc-menu" role="menu" style={{ width: 230 }}>
              {me && (
                <p className="muted" style={{ margin: '4px 10px 6px', fontSize: 12 }}>
                  {me.email}
                </p>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setChanging(true);
                }}
              >
                <KeyRound size={14} style={{ marginRight: 8, verticalAlign: -2 }} />
                Đổi mật khẩu
              </button>
            </div>
          )}
        </div>
      </div>
      {changing && (
        <ChangePasswordDialog
          onClose={() => setChanging(false)}
          onDone={message => {
            setChanging(false);
            setToast(message);
          }}
        />
      )}
      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            right: 24,
            bottom: 24,
            zIndex: 60,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            padding: '12px 16px',
            borderRadius: 10,
            background: '#182230',
            color: '#fff',
            fontSize: 14,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <CheckCircle2 size={16} color="#32d583" /> {toast}
        </div>
      )}
    </header>
  );
}
