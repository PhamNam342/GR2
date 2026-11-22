import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Copy, FileSpreadsheet, Info, Loader2, PencilLine } from 'lucide-react';
import { Card, Chip, Field, Notice, PageHeader } from '../components/ui';
import { ApiError } from '../lib/api';
import { getSheetServiceAccount, previewSheet } from '../features/create-trip/api';
import Stepper from '../features/create-trip/Stepper';
import { validateTripInfo, type TripInfoErrors } from '../features/create-trip/trip-info';
import { useCreateTripWizard, type ImportMode } from '../features/create-trip/wizard-context';
import '../features/create-trip/wizard.css';

interface ReadError {
  code?: string;
  message: string;
}

/** Bước 1 – Thông tin Trip và chọn cách nhập dữ liệu (Figma: Admin / Tạo Trip / 1 Thông tin) */
export default function CreateTripPage() {
  const navigate = useNavigate();
  const { state, setTrip, setMode, setPreview, reset } = useCreateTripWizard();
  const { trip, mode } = state;

  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<ReadError | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [serviceEmail, setServiceEmail] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getSheetServiceAccount()
      .then(res => setServiceEmail(res.email || null))
      .catch(() => setServiceEmail(null));
  }, []);

  // Sau lần bấm "Tiếp tục" đầu tiên thì kiểm tra lại mỗi khi sửa
  const errors: TripInfoErrors = submitted ? validateTripInfo(trip, mode) : {};

  function chooseMode(next: ImportMode) {
    setMode(next);
    setReadError(null);
  }

  async function copyEmail() {
    if (!serviceEmail) return;
    try {
      await navigator.clipboard.writeText(serviceEmail);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // trình duyệt chặn clipboard – người dùng tự bôi đen
    }
  }

  async function next() {
    setSubmitted(true);
    const found = validateTripInfo(trip, mode);
    if (Object.keys(found).length > 0) return;

    if (mode === 'manual') {
      navigate('/trips/create/manual');
      return;
    }
    setReadError(null);
    setReading(true);
    try {
      const preview = await previewSheet({
        sheetUrl: trip.sheetUrl.trim(),
        startDate: trip.startDate.trim() || undefined,
        endDate: trip.endDate.trim() || undefined,
      });
      setPreview(preview);
      navigate('/trips/create/sheet');
    } catch (err) {
      setReadError(
        err instanceof ApiError
          ? { code: err.code, message: err.message }
          : { message: 'Không kết nối được máy chủ, thử lại' },
      );
    } finally {
      setReading(false);
    }
  }

  const errorCount = Object.keys(errors).length;

  return (
    <div className="ui-page">
      <PageHeader
        title="Tạo Trip mới"
        subtitle="Nhập thông tin chuyến đi, rồi chọn cách đưa dữ liệu hành khách, xe, Round và Guide vào hệ thống."
      />
      <Stepper current={1} />

      {errorCount > 0 && (
        <Notice
          tone="error"
          title={`Kiểm tra lại ${errorCount} trường được đánh dấu đỏ trước khi tiếp tục.`}
        />
      )}

      <Card title="Thông tin Trip" subtitle="Các trường có dấu * là bắt buộc">
        <div className="trip-info-grid">
          <Field
            id="tripName"
            label="Tên Trip *"
            value={trip.name}
            onChange={v => setTrip({ name: v })}
            placeholder="VD: Hà Nội – Hạ Long 3 ngày"
            error={errors.name}
          />
          <Field
            id="tripCode"
            label="Mã Trip *"
            value={trip.code}
            onChange={v => setTrip({ code: v.toUpperCase() })}
            placeholder="VD: TRIP-2026-10-A"
            error={errors.code}
          />
          <Field
            id="startDate"
            label="Ngày bắt đầu *"
            value={trip.startDate}
            onChange={v => setTrip({ startDate: v })}
            placeholder="dd/MM/yyyy"
            inputMode="numeric"
            error={errors.startDate}
          />
          <Field
            id="endDate"
            label="Ngày kết thúc *"
            value={trip.endDate}
            onChange={v => setTrip({ endDate: v })}
            placeholder="dd/MM/yyyy"
            inputMode="numeric"
            error={errors.endDate}
          />
        </div>
      </Card>

      <Card
        title="Cách nhập dữ liệu"
        subtitle="Chọn một cách. Dù chọn cách nào, mỗi Trip đều có một Google Sheet để Admin chỉnh sửa và đồng bộ 2 chiều."
      >
        <div className="method-grid" role="radiogroup" aria-label="Cách nhập dữ liệu">
          <div
            role="radio"
            tabIndex={0}
            aria-checked={mode === 'sheet'}
            className={`method-card ${mode === 'sheet' ? 'method-card-selected' : ''}`}
            onClick={() => chooseMode('sheet')}
            onKeyDown={e =>
              (e.key === ' ' || e.key === 'Enter') &&
              e.target === e.currentTarget &&
              chooseMode('sheet')
            }
          >
            <div className="method-card-header">
              <span className="method-radio" />
              <span className="method-icon">
                <FileSpreadsheet size={20} />
              </span>
              <strong className="method-card-title">Nhập từ Google Sheet</strong>
              <Chip tone="info">Khuyến nghị</Chip>
            </div>
            <p className="method-card-desc">
              Dán link Sheet có sẵn. Hệ thống đọc hành khách, Round và Guide theo xe, rồi cho bạn
              kiểm tra trước khi nhập.
            </p>
            {mode === 'sheet' && (
              <div onClick={e => e.stopPropagation()} className="form-group">
                <Field
                  id="sheetUrl"
                  label="Link Google Sheet"
                  type="url"
                  value={trip.sheetUrl}
                  onChange={v => setTrip({ sheetUrl: v })}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void next();
                  }}
                  placeholder="https://docs.google.com/spreadsheets/d/…/edit"
                  error={errors.sheetUrl}
                  help="Sheet cần có 5 tab: Hành khách, Xe, Round, Guide, Phân công"
                />
                {serviceEmail && (
                  <p className="sheet-share-hint">
                    Chia sẻ Sheet (quyền Người xem) cho
                    <code className="sheet-share-email">{serviceEmail}</code>
                    <button type="button" className="link-button" onClick={copyEmail}>
                      <Copy size={12} /> {copied ? 'Đã sao chép' : 'Sao chép'}
                    </button>
                  </p>
                )}
              </div>
            )}
            {mode === 'sheet' && readError && (
              <div onClick={e => e.stopPropagation()}>
                <Notice tone="error" title="Không đọc được Sheet">
                  {readError.code === 'SHEET_NOT_SHARED' && serviceEmail
                    ? 'Hệ thống chưa có quyền đọc Sheet. Mở Sheet → Chia sẻ → thêm email ở trên với quyền Người xem, rồi bấm Tiếp tục lại.'
                    : readError.message}
                </Notice>
              </div>
            )}
          </div>

          <div
            role="radio"
            tabIndex={0}
            aria-checked={mode === 'manual'}
            className={`method-card ${mode === 'manual' ? 'method-card-selected' : ''}`}
            onClick={() => chooseMode('manual')}
            onKeyDown={e => (e.key === ' ' || e.key === 'Enter') && chooseMode('manual')}
          >
            <div className="method-card-header">
              <span className="method-radio" />
              <span className="method-icon">
                <PencilLine size={20} />
              </span>
              <strong className="method-card-title">Nhập thủ công</strong>
            </div>
            <p className="method-card-desc">
              Tự thêm Round, xe, Guide và hành khách ngay trên web. Phù hợp khi chưa có sẵn dữ liệu.
            </p>
            <div className="method-note">
              <Info size={16} />
              <span>Hệ thống sẽ tự tạo Google Sheet cho Trip sau khi bạn bấm Tạo Trip.</span>
            </div>
          </div>
        </div>
      </Card>

      <div className="wizard-footer">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            reset();
            navigate('/trips');
          }}
        >
          Hủy
        </button>
        <span className="wizard-footer-spacer" />
        {errorCount > 0 && (
          <span className="wizard-footer-note">
            <AlertCircle size={16} /> Còn {errorCount} trường cần sửa
          </span>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={reading}
          onClick={() => void next()}
        >
          {reading ? (
            <>
              <Loader2 size={16} className="spin" /> Đang đọc Sheet…
            </>
          ) : mode === 'sheet' ? (
            'Tiếp tục: Đọc dữ liệu từ Sheet'
          ) : (
            'Tiếp tục: Nhập thủ công'
          )}
        </button>
      </div>
    </div>
  );
}
