import { BrowserRouter, Route, Routes } from 'react-router-dom';
import LandingPage from '../pages/LandingPage';
import LoginPage from '../pages/LoginPage';
import AdminLayout from '../components/AdminLayout/AdminLayout';
import TripsPage from '../pages/TripsPage';
import CreateTripPage from '../pages/CreateTripPage';
import SheetConfirmPage from '../pages/SheetConfirmPage';
import ReviewTripPage from '../pages/ReviewTripPage';
import ManualEntryPage from '../pages/ManualEntryPage';
import TripDetailPage from '../pages/TripDetailPage';
import BusesPage from '../pages/BusesPage';
import AccountsPage from '../pages/AccountsPage';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import ForgotPasswordConfirmPage from '../pages/ForgotPasswordConfirmPage';
import { CreateTripWizardProvider } from '../features/create-trip/CreateTripWizardProvider';

/** Bảng route của Admin Web (Landing và Login dùng chung với Guide) */
function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/quen-mat-khau" element={<ForgotPasswordPage />} />
        <Route path="/quen-mat-khau/xac-nhan" element={<ForgotPasswordConfirmPage />} />
        {/* Admin routes with sidebar + topbar layout */}
        <Route element={<AdminLayout />}>
          <Route path="/trips" element={<TripsPage />} />
          {/* Tạo Trip: 3 bước dùng chung dữ liệu wizard, chưa ghi DB tới bước cuối */}
          <Route path="/trips/create" element={<CreateTripWizardProvider />}>
            <Route index element={<CreateTripPage />} />
            <Route path="sheet" element={<SheetConfirmPage />} />
            <Route path="manual" element={<ManualEntryPage />} />
            <Route path="review" element={<ReviewTripPage />} />
          </Route>
          <Route path="/trips/:tripId" element={<TripDetailPage />} />
          <Route path="/buses" element={<BusesPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
        </Route>
        <Route path="*" element={<LandingPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
