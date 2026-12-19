import { Loader2 } from 'lucide-react';

/** Hộp thoại xác nhận (Mở / Đóng Round, xóa…) – bấm nền để hủy khi không bận */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="td-modal-backdrop" role="presentation" onClick={() => !busy && onCancel()}>
      <div
        className="td-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="td-modal-title"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="td-modal-title" className="ui-card-title">
          {title}
        </h2>
        <p className="ui-card-sub">{body}</p>
        <div className="td-modal-actions">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
            Hủy
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy && <Loader2 size={16} className="spin" />} {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
