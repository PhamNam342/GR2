import type { InputHTMLAttributes, ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Thành phần giao diện dùng chung theo Figma "Design system v2" (styles/admin-ui.css) */

/**
 * Đầu trang. Tên trang đã có trên thanh trên cùng (TopBar) nên mặc định không hiện tiêu đề /
 * mô tả – chỉ giữ hàng nút bên phải (nếu có). `showTitle` cho trang mà tiêu đề là dữ liệu
 * (vd. tên Trip ở trang chi tiết). Tiêu đề vẫn có cho trình đọc màn hình.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  showTitle = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  showTitle?: boolean;
}) {
  if (!showTitle) {
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        {actions && <header className="ui-page-head ui-page-head-actions">{actions}</header>}
      </>
    );
  }
  return (
    <header className="ui-page-head">
      <div className="ui-page-head-text">
        <h1 className="ui-page-title">{title}</h1>
        {subtitle && <p className="ui-page-sub">{subtitle}</p>}
      </div>
      {actions}
    </header>
  );
}

export function Card({
  title,
  subtitle,
  icon,
  actions,
  className = '',
  children,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Ô icon / số bước bên trái tiêu đề */
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section className={`ui-card ${className}`}>
      {(title || actions) && (
        <div className="ui-card-head">
          {icon}
          <div className="ui-card-head-text">
            {title && <h2 className="ui-card-title">{title}</h2>}
            {subtitle && <p className="ui-card-sub">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';

export function Chip({
  tone = 'neutral',
  children,
}: {
  tone?: Tone | 'info';
  children: ReactNode;
}) {
  const cls =
    tone === 'neutral' ? 'chip' : tone === 'brand' ? 'chip chip-brand' : `chip chip-${tone}`;
  return <span className={cls}>{children}</span>;
}

export function StatCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'neutral',
  compact = false,
}: {
  label: ReactNode;
  value: ReactNode;
  caption?: ReactNode;
  icon: LucideIcon;
  tone?: Tone;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="ui-stat ui-stat-compact">
        <span className={`ui-stat-icon tone-${tone}`}>
          <Icon size={18} />
        </span>
        <div>
          <div className="ui-stat-value">{value}</div>
          <div className="ui-stat-caption">{label}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="ui-stat">
      <div className="ui-stat-head">
        <span className={`ui-stat-icon tone-${tone}`}>
          <Icon size={20} />
        </span>
        {label}
      </div>
      <div
        className={`ui-stat-value ${tone === 'neutral' || tone === 'brand' ? '' : `text-${tone}`}`}
      >
        {value}
      </div>
      {caption && <div className="ui-stat-caption">{caption}</div>}
    </div>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  help?: ReactNode;
}

export function Field({
  label,
  value,
  onChange,
  error,
  help,
  id,
  className = '',
  ...rest
}: FieldProps) {
  return (
    <div className={`form-group ${className}`}>
      <label className="form-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={`form-input ${error ? 'is-error' : ''}`}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={e => onChange(e.target.value)}
        {...rest}
      />
      {error ? (
        <span className="form-error">{error}</span>
      ) : help ? (
        <span className="form-help">{help}</span>
      ) : null}
    </div>
  );
}

const NOTICE_ICON = { info: Info, success: CheckCircle2, warning: AlertTriangle, error: XCircle };

export function Notice({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = NOTICE_ICON[tone];
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      <div className="notice-body">
        {title && <strong>{title}</strong>}
        {children && <span>{children}</span>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actions,
  tone = 'neutral',
}: {
  icon: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className="ui-empty">
      <span className={`ui-empty-icon tone-${tone}`}>
        <Icon size={24} />
      </span>
      <p className="ui-empty-title">{title}</p>
      {description && <p className="muted">{description}</p>}
      {actions && <div className="table-actions">{actions}</div>}
    </div>
  );
}

export { ConfirmDialog } from './ConfirmDialog';
