import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './CreateTripPage.css';

type ImportMethod = 'sheet' | 'manual';

export default function CreateTripPage() {
  const navigate = useNavigate();

  // Form states initialized with sample values from design
  const [tripName, setTripName] = useState('Hà Nội – Hạ Long 3 ngày');
  const [tripCode, setTripCode] = useState('TRIP-2026-10-A');
  const [startDate, setStartDate] = useState('20/10/2026');
  const [endDate, setEndDate] = useState('22/10/2026');
  const [method, setMethod] = useState<ImportMethod>('sheet');
  const [sheetUrl, setSheetUrl] = useState('https://docs.google.com/spreadsheets/d/.../edit');

  function handleCancel() {
    navigate('/trips');
  }

  function handleReadSheet() {
    alert(`Đang đọc dữ liệu từ Google Sheet: ${sheetUrl}`);
  }

  function handleManualNext() {
    alert('Chuyển sang bước Nhập thủ công (Round, Xe, Guide, Hành khách)');
  }

  return (
    <div className="create-trip-page">
      {/* Title & Subtitle */}
      <div className="create-trip-header">
        <h1 className="create-trip-title">Tạo Trip mới</h1>
        <p className="create-trip-subtitle">
          Nhập thông tin chuyến đi, rồi chọn cách nhập hành khách, xe, Round và Guide.
        </p>
      </div>

      {/* Stepper */}
      <div className="create-trip-stepper">
        <div className="stepper-step stepper-step-active">
          <span className="stepper-circle">1</span>
          <span className="stepper-label">Thông tin Trip</span>
        </div>
        <div className="stepper-line" />
        <div className="stepper-step stepper-step-inactive">
          <span className="stepper-circle">2</span>
          <span className="stepper-label">Nhập dữ liệu</span>
        </div>
        <div className="stepper-line" />
        <div className="stepper-step stepper-step-inactive">
          <span className="stepper-circle">3</span>
          <span className="stepper-label">Xem lại và tạo</span>
        </div>
      </div>

      {/* Section 1: Thông tin Trip */}
      <div className="create-trip-card">
        <h2 className="create-trip-card-title">Thông tin Trip</h2>
        <div className="create-trip-form-grid">
          <div className="form-group">
            <label className="form-label" htmlFor="tripName">
              Tên Trip
            </label>
            <input
              id="tripName"
              className="form-input"
              type="text"
              value={tripName}
              onChange={e => setTripName(e.target.value)}
              placeholder="VD: Hà Nội – Hạ Long 3 ngày"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="tripCode">
              Mã Trip
            </label>
            <input
              id="tripCode"
              className="form-input"
              type="text"
              value={tripCode}
              onChange={e => setTripCode(e.target.value)}
              placeholder="VD: TRIP-2026-10-A"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="startDate">
              Ngày bắt đầu
            </label>
            <input
              id="startDate"
              className="form-input"
              type="text"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              placeholder="DD/MM/YYYY"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="endDate">
              Ngày kết thúc
            </label>
            <input
              id="endDate"
              className="form-input"
              type="text"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              placeholder="DD/MM/YYYY"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Cách nhập dữ liệu */}
      <div className="create-trip-card">
        <h2 className="create-trip-card-title">Cách nhập dữ liệu</h2>
        <p className="create-trip-card-subtitle">
          Chọn một trong hai cách. Hệ thống lưu link Google Sheet của Trip nếu bạn nhập từ Sheet.
        </p>

        <div className="method-grid">
          {/* Option 1: Nhập từ Google Sheet */}
          <div
            className={`method-card ${method === 'sheet' ? 'method-card-selected' : ''}`}
            onClick={() => setMethod('sheet')}
          >
            <div className="method-card-header">
              <span className={`method-radio ${method === 'sheet' ? 'method-radio-checked' : ''}`}>
                {method === 'sheet' && <span className="method-radio-dot" />}
              </span>
              <strong className="method-card-title">Nhập từ Google Sheet</strong>
              <span className="method-badge">Khuyến nghị</span>
            </div>

            <p className="method-card-desc">
              Dán link Sheet, hệ thống đọc hành khách, Round và Guide theo xe. Bạn xem lại toàn bộ
              dữ liệu trước khi nhập.
            </p>

            <div className="method-field" onClick={e => e.stopPropagation()}>
              <label className="form-label" htmlFor="sheetUrl">
                Link Google Sheet
              </label>
              <input
                id="sheetUrl"
                className="form-input"
                type="text"
                value={sheetUrl}
                onChange={e => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/.../edit"
              />
            </div>

            <button
              type="button"
              className="btn btn-primary method-submit-btn"
              onClick={e => {
                e.stopPropagation();
                handleReadSheet();
              }}
            >
              Đọc dữ liệu từ Sheet
            </button>
          </div>

          {/* Option 2: Nhập thủ công */}
          <div
            className={`method-card ${method === 'manual' ? 'method-card-selected' : ''}`}
            onClick={() => setMethod('manual')}
          >
            <div className="method-card-header">
              <span className={`method-radio ${method === 'manual' ? 'method-radio-checked' : ''}`}>
                {method === 'manual' && <span className="method-radio-dot" />}
              </span>
              <strong className="method-card-title">Nhập thủ công</strong>
            </div>

            <p className="method-card-desc">
              Tự thêm hành khách, xe, Round và chọn Guide cho từng xe ngay trên web. Phù hợp khi
              chưa có Google Sheet.
            </p>

            <button
              type="button"
              className="btn btn-outline method-submit-btn method-submit-manual"
              onClick={e => {
                e.stopPropagation();
                handleManualNext();
              }}
            >
              Nhập thủ công
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="create-trip-actions">
        <button type="button" className="btn btn-outline btn-cancel" onClick={handleCancel}>
          Hủy
        </button>
      </div>
    </div>
  );
}
