import { useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, AlertTriangle, XCircle } from 'lucide-react';
import { Notice, PageHeader } from '../components/ui';
import BusStep from '../features/create-trip/manual/BusStep';
import GuideStep from '../features/create-trip/manual/GuideStep';
import PassengerStep from '../features/create-trip/manual/PassengerStep';
import RoundStep from '../features/create-trip/manual/RoundStep';
import { checkManual } from '../features/create-trip/manual-checks';
import { checkReview } from '../features/create-trip/review-checks';
import Stepper from '../features/create-trip/Stepper';
import { useCreateTripWizard, wizardData } from '../features/create-trip/wizard-context';
import '../features/create-trip/wizard.css';

export default function ManualEntryPage() {
  const navigate = useNavigate();
  const { state } = useCreateTripWizard();
  const { manual, trip } = state;

  const [submitted, setSubmitted] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const data = useMemo(() => wizardData(state), [state]);
  const review = useMemo(
    () =>
      checkReview(trip, data.passengers, data.buses, data.rounds, data.guides, data.assignments),
    [trip, data],
  );
  const local = useMemo(() => checkManual(manual, data), [manual, data]);
  const allErrors = [
    ...local.filter(i => i.severity === 'error').map(i => i.message),
    ...review.errors,
  ];
  const allWarnings = [
    ...local.filter(i => i.severity === 'warning').map(i => i.message),
    ...review.warnings,
  ];

  // Chưa qua bước 1 (vd. mở thẳng link) → quay lại
  if (state.mode !== 'manual' || !trip.name.trim()) return <Navigate to="/trips/create" replace />;

  function next() {
    setSubmitted(true);
    if (allErrors.length > 0) {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    navigate('/trips/create/review');
  }

  return (
    <div className="ui-page" ref={topRef}>
      <PageHeader
        title="Nhập thủ công"
        subtitle={`${trip.name} · ${trip.startDate} – ${trip.endDate}. Làm lần lượt Round → Xe → Guide → Hành khách; hệ thống sẽ tự tạo Google Sheet sau khi tạo Trip.`}
      />
      <Stepper current={2} />

      {submitted && allErrors.length > 0 && (
        <Notice tone="error" title={`Còn ${allErrors.length} lỗi cần sửa trước khi xem lại`}>
          <ul className="local-issues">
            {allErrors.slice(0, 8).map(m => (
              <li key={m} className="is-error">
                <XCircle size={14} /> {m}
              </li>
            ))}
            {allErrors.length > 8 && (
              <li className="muted">… và {allErrors.length - 8} lỗi khác</li>
            )}
          </ul>
        </Notice>
      )}

      <RoundStep data={data} submitted={submitted} />

      <BusStep submitted={submitted} />

      <GuideStep data={data} review={review} />

      <PassengerStep data={data} submitted={submitted} />

      {allWarnings.length > 0 && (
        <Notice tone="warning" title={`${allWarnings.length} cảnh báo – vẫn có thể tạo Trip`}>
          <ul className="local-issues">
            {allWarnings.slice(0, 6).map(m => (
              <li key={m} className="is-warning">
                <AlertTriangle size={14} /> {m}
              </li>
            ))}
          </ul>
        </Notice>
      )}

      <div className="wizard-footer">
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/trips/create')}>
          Quay lại
        </button>
        <span className="wizard-footer-spacer" />
        {allErrors.length > 0 && (
          <span className="wizard-footer-note">
            <AlertCircle size={16} /> Còn {allErrors.length} lỗi
          </span>
        )}
        <button type="button" className="btn btn-primary" onClick={next}>
          Tiếp tục: Xem lại
        </button>
      </div>
    </div>
  );
}
