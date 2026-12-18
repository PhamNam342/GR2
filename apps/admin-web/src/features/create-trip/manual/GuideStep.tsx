import { useEffect, useState } from 'react';
import { UserPlus, Users, X } from 'lucide-react';
import type { SheetGuide, SheetPreviewData } from '@tour/shared';
import { Chip, Notice } from '../../../components/ui';
import { initials } from '../../../components/ui/initials';
import { getGuideAccounts, type GuideAccount } from '../api';
import { normalizePhone } from '../manual-checks';
import type { checkReview } from '../review-checks';
import { useCreateTripWizard } from '../wizard-context';
import { EMAIL_RE } from './manual-utils';
import StepHead from './StepHead';
import EmptyDashed from './EmptyDashed';

/** Bước 3 – Guide và phân công Guide × Round (mở khi đã có Xe) */
export default function GuideStep({
  data,
  review,
}: {
  data: SheetPreviewData;
  review: ReturnType<typeof checkReview>;
}) {
  const { state, setManual, setAssignment, setAssignments } = useCreateTripWizard();
  const { manual } = state;
  const [accounts, setAccounts] = useState<GuideAccount[] | null>(null);
  const [accountsError, setAccountsError] = useState(false);
  const [pickEmail, setPickEmail] = useState('');
  const [newGuide, setNewGuide] = useState({ email: '', fullName: '', phone: '' });
  const [newGuideError, setNewGuideError] = useState<string | null>(null);
  const [showNewGuide, setShowNewGuide] = useState(false);
  useEffect(() => {
    getGuideAccounts()
      .then(setAccounts)
      .catch(() => {
        setAccounts([]);
        setAccountsError(true);
      });
  }, []);
  const hasRounds = manual.rounds.length > 0;
  const hasBuses = manual.buses.length > 0;
  const available = (accounts ?? []).filter(a => !manual.guides.some(g => g.email === a.email));
  const filledSlots = data.assignments.length;
  const totalSlots = data.buses.length * data.rounds.length;

  function addGuide(guide: SheetGuide) {
    setManual(m =>
      m.guides.some(g => g.email === guide.email) ? m : { ...m, guides: [...m.guides, guide] },
    );
  }

  function pickExisting(email: string) {
    const acc = accounts?.find(a => a.email === email);
    if (!acc) return;
    addGuide({
      row: 0,
      email: acc.email,
      fullName: acc.fullName,
      phone: acc.phone,
      account: acc.isActive ? 'EXISTING' : 'INACTIVE',
    });
    setPickEmail('');
  }

  function submitNewGuide() {
    const email = newGuide.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return setNewGuideError('Email không hợp lệ');
    if (!newGuide.fullName.trim()) return setNewGuideError('Nhập họ tên Guide');
    if (manual.guides.some(g => g.email === email))
      return setNewGuideError('Guide này đã có trong danh sách');
    const phone = normalizePhone(newGuide.phone);
    if (phone.raw) return setNewGuideError('Số điện thoại không đúng định dạng');
    const acc = accounts?.find(a => a.email === email);
    addGuide({
      row: 0,
      email,
      fullName: acc?.fullName ?? newGuide.fullName.trim(),
      phone: phone.phone ?? acc?.phone ?? null,
      account: acc ? (acc.isActive ? 'EXISTING' : 'INACTIVE') : 'WILL_CREATE',
    });
    setNewGuide({ email: '', fullName: '', phone: '' });
    setNewGuideError(null);
    setShowNewGuide(false);
  }

  function removeGuide(email: string) {
    setManual(m => ({ ...m, guides: m.guides.filter(g => g.email !== email) }));
    setAssignments(as => as.filter(a => a.guideEmail !== email));
  }

  return (
    <section className={`ui-card ${!hasBuses ? 'step-card-locked' : ''}`}>
      <StepHead
        index={3}
        title="Guide theo Xe × Round"
        subtitle={
          hasBuses
            ? 'Chọn Guide cho Trip, rồi giao mỗi ô một Guide. Một Guide không được phụ trách 2 xe trong cùng Round.'
            : 'Thêm ít nhất 1 xe để mở bước này.'
        }
        done={totalSlots > 0 && filledSlots === totalSlots}
        locked={!hasBuses}
        actions={
          totalSlots > 0 && (
            <Chip tone={filledSlots === totalSlots ? 'success' : 'warning'}>
              {filledSlots}/{totalSlots} ô đã có Guide
            </Chip>
          )
        }
      />
      {hasBuses && (
        <>
          <div className="guide-chips">
            {manual.guides.map(g => (
              <span key={g.email} className="guide-chip">
                <span className="ui-avatar ui-avatar-sm">{initials(g.fullName)}</span>
                <span>
                  <strong>{g.fullName}</strong> <span className="muted">{g.email}</span>
                </span>
                {g.account === 'WILL_CREATE' && <Chip tone="info">Tạo tài khoản mới</Chip>}
                {g.account === 'INACTIVE' && <Chip tone="warning">Sẽ mở khóa</Chip>}
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-sm"
                  aria-label={`Bỏ ${g.fullName}`}
                  onClick={() => removeGuide(g.email)}
                >
                  <X size={14} />
                </button>
              </span>
            ))}
            <select
              className="form-select"
              style={{ width: 260 }}
              value={pickEmail}
              aria-label="Chọn Guide có sẵn"
              disabled={accounts === null}
              onChange={e => pickExisting(e.target.value)}
            >
              <option value="">
                {accounts === null
                  ? 'Đang tải danh sách Guide…'
                  : available.length === 0
                    ? 'Không còn Guide có sẵn'
                    : '+ Chọn Guide có sẵn'}
              </option>
              {available.map(a => (
                <option key={a.email} value={a.email}>
                  {a.fullName} · {a.email}
                  {a.isActive ? '' : ' (đang khóa)'}
                </option>
              ))}
            </select>
            {!showNewGuide && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowNewGuide(true)}
              >
                <UserPlus size={16} /> Thêm Guide mới
              </button>
            )}
          </div>
          {accountsError && (
            <Notice tone="warning">
              Không tải được danh sách Guide có sẵn – vẫn có thể thêm Guide mới bằng email.
            </Notice>
          )}

          {showNewGuide && (
            <div className="add-guide-form">
              <div className="form-group">
                <label className="form-label" htmlFor="ng-email">
                  Email *
                </label>
                <input
                  id="ng-email"
                  type="email"
                  className="form-input"
                  value={newGuide.email}
                  placeholder="guide@congty.vn"
                  onChange={e => setNewGuide(g => ({ ...g, email: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="ng-name">
                  Họ tên *
                </label>
                <input
                  id="ng-name"
                  className="form-input"
                  value={newGuide.fullName}
                  onChange={e => setNewGuide(g => ({ ...g, fullName: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="ng-phone">
                  Số điện thoại
                </label>
                <input
                  id="ng-phone"
                  className="form-input"
                  inputMode="tel"
                  value={newGuide.phone}
                  onChange={e => setNewGuide(g => ({ ...g, phone: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && submitNewGuide()}
                />
              </div>
              <button type="button" className="btn btn-primary" onClick={submitNewGuide}>
                Thêm
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setShowNewGuide(false);
                  setNewGuideError(null);
                }}
              >
                Hủy
              </button>
              {newGuideError ? (
                <span className="form-error" style={{ gridColumn: '1 / -1' }}>
                  {newGuideError}
                </span>
              ) : (
                <span className="form-help" style={{ gridColumn: '1 / -1' }}>
                  Email chưa có tài khoản sẽ được tạo tài khoản Guide khi bấm Tạo Trip – mật khẩu
                  gửi thẳng vào email đó.
                </span>
              )}
            </div>
          )}

          {manual.guides.length > 0 && hasRounds && (
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-compact guide-matrix">
                <thead>
                  <tr>
                    <th>Xe</th>
                    {data.rounds.map(r => (
                      <th key={r.order}>
                        {r.name || `Round ${r.order}`}
                        <div className="muted" style={{ fontWeight: 400 }}>
                          {manual.rounds[r.order - 1]?.date} {manual.rounds[r.order - 1]?.time}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.buses.map(b => (
                    <tr key={b.code || b.row}>
                      <td className="ui-strong">{b.code || '—'}</td>
                      {data.rounds.map(r => {
                        const value =
                          data.assignments.find(
                            a => a.busCode === b.code && a.roundOrder === r.order,
                          )?.guideEmail ?? '';
                        const conflict = review.conflictSlots.has(`${b.code}|${r.order}`);
                        return (
                          <td key={r.order}>
                            <select
                              className={`form-select ${conflict ? 'select-conflict' : ''} ${value ? '' : 'is-empty'}`}
                              value={value}
                              disabled={!b.code}
                              aria-label={`Guide ${b.code} – ${r.name}`}
                              aria-invalid={conflict || undefined}
                              onChange={e => setAssignment(b.code, r.order, e.target.value || null)}
                            >
                              <option value="">Chưa giao</option>
                              {manual.guides.map(g => (
                                <option key={g.email} value={g.email}>
                                  {g.fullName}
                                </option>
                              ))}
                            </select>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {manual.guides.length === 0 && (
            <EmptyDashed
              icon={Users}
              title="Chưa chọn Guide nào"
              description="Chọn từ tài khoản có sẵn hoặc thêm Guide mới ở trên. Có thể để trống và giao sau."
            />
          )}
        </>
      )}
    </section>
  );
}
