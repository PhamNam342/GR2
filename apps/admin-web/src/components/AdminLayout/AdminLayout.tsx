import { Outlet } from 'react-router-dom';
import Sidebar from '../Sidebar/Sidebar';
import TopBar from '../TopBar/TopBar';
import './AdminLayout.css';
import '../../styles/admin-ui.css';

export default function AdminLayout() {
  return (
    <div className="admin-layout">
      <Sidebar />
      <div className="admin-main">
        <TopBar />
        <div className="admin-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
