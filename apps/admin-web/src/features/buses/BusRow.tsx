import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Phone, RefreshCw, Trash2, Upload, UserRound } from 'lucide-react';
import type { BusListItem } from '@tour/shared';
import { checkImageFile, formatPlate, imageVariant, removeBusImage, uploadBusImage } from './api';
import { formatPhone } from '../../lib/format';
import { type Row, errorText } from './bus-groups';

/** Một dòng xe: ảnh (kéo-thả / chọn / xóa), Trip và tài xế */
export default function BusRow({
  row,
  focused,
  onChange,
  onPreview,
}: {
  row: Row;
  focused: boolean;
  onChange: (bus: BusListItem) => void;
  onPreview: () => void;
}) {
  const { bus, trip } = row;
  const input = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focused]);

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    const invalid = checkImageFile(file);
    if (invalid) return setProblem(invalid);
    setBusy('upload');
    setProblem(null);
    try {
      onChange(await uploadBusImage(bus.busId, file));
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    setBusy('remove');
    setProblem(null);
    try {
      onChange(await removeBusImage(bus.busId));
      setConfirmRemove(false);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  const otherTrips = bus.trips.length - (trip ? 1 : 0);

  return (
    <div
      ref={ref}
      className={`bus-row${dragging ? ' is-dragging' : ''}${focused ? ' is-focused' : ''}`}
      onDragOver={e => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => {
        e.preventDefault();
        setDragging(false);
        void upload(e.dataTransfer.files[0]);
      }}
    >
      {bus.imageUrl ? (
        <button
          type="button"
          className="bus-row-thumb"
          aria-label={`Xem ảnh xe ${formatPlate(bus.plate)}`}
          onClick={onPreview}
        >
          <img src={imageVariant(bus.imageUrl, 'c_fill,w_144,h_108')} alt="" />
          {busy === 'upload' && <Loader2 size={18} className="bus-spin bus-thumb-busy" />}
        </button>
      ) : (
        <button
          type="button"
          className="bus-row-thumb is-empty"
          aria-label={`Tải ảnh xe ${formatPlate(bus.plate)}`}
          onClick={() => input.current?.click()}
        >
          {busy === 'upload' ? <Loader2 size={18} className="bus-spin" /> : <ImagePlus size={18} />}
        </button>
      )}

      {trip && <span className="bus-code">{trip.busCode}</span>}

      <div className="bus-row-main">
        <div>
          <span className="ui-strong">{formatPlate(bus.plate)}</span>
          <span className="muted"> · {bus.capacity} chỗ</span>
          {otherTrips > 0 && (
            <span className="muted" title={bus.trips.map(t => t.code ?? t.name).join(', ')}>
              {' '}
              · dùng ở {otherTrips} Trip khác
            </span>
          )}
        </div>
        <div className="bus-row-sub">
          {trip?.driverName || trip?.driverPhone ? (
            <>
              <UserRound size={14} /> Tài xế {trip.driverName ?? '(chưa có tên)'}
              {trip.driverPhone && (
                <a href={`tel:${trip.driverPhone}`} className="link-button">
                  <Phone size={13} /> {formatPhone(trip.driverPhone)}
                </a>
              )}
            </>
          ) : trip ? (
            <span className="muted">Chưa có thông tin tài xế</span>
          ) : null}
          {!bus.imageUrl && <span className="text-warning">· chưa có ảnh</span>}
        </div>
        {problem && <div className="text-danger bus-row-error">{problem}</div>}
      </div>

      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={e => void upload(e.target.files?.[0])}
      />
      <div className="bus-row-actions">
        {confirmRemove ? (
          <>
            <span className="muted">Xóa ảnh khỏi mọi Trip?</span>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={Boolean(busy)}
              onClick={() => void remove()}
            >
              {busy === 'remove' && <Loader2 size={16} className="bus-spin" />} Xóa
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy)}
              onClick={() => setConfirmRemove(false)}
            >
              Hủy
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy)}
              onClick={() => input.current?.click()}
            >
              {busy === 'upload' ? (
                <Loader2 size={16} className="bus-spin" />
              ) : bus.imageUrl ? (
                <RefreshCw size={16} />
              ) : (
                <Upload size={16} />
              )}
              {bus.imageUrl ? 'Đổi ảnh' : 'Tải ảnh'}
            </button>
            {bus.imageUrl && (
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-label={`Xóa ảnh xe ${formatPlate(bus.plate)}`}
                disabled={Boolean(busy)}
                onClick={() => setConfirmRemove(true)}
              >
                <Trash2 size={16} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
