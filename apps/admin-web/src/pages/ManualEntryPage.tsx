import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Bus,
  CalendarClock,
  Check,
  ClipboardPaste,
  Lock,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { SheetGuide, SheetPassenger } from '@tour/shared';
import { Chip, Notice, PageHeader } from '../components/ui';
import { initials } from '../components/ui/initials';
import { getGuideAccounts, type GuideAccount } from '../features/create-trip/api';
import {
  checkManual,
  normalizePhone,
  parsePastedPassengers,
} from '../features/create-trip/manual-checks';
import { checkReview } from '../features/create-trip/review-checks';
import Stepper from '../features/create-trip/Stepper';
import {
  useCreateTripWizard,
  wizardData,
  type ManualBus,
  type ManualRound,
} from '../features/create-trip/wizard-context';
import '../features/create-trip/wizard.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function uid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Round mới mặc định sau Round trước 2 tiếng (không vượt 23:00) */
function laterTime(time: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return time;
  const hour = Math.min(Number(m[1]) + 2, 23);
  return `${String(hour).padStart(2, '0')}:${m[2]}`;
}

/** P001, P002… không trùng mã đã có */
function nextPassengerCode(existing: SheetPassenger[], offset = 0): string {
  const used = new Set(existing.map(p => p.code));
  let n = existing.length + 1 + offset;
  let code = `P${String(n).padStart(3, '0')}`;
  while (used.has(code)) {
    n += 1;
    code = `P${String(n).padStart(3, '0')}`;
  }
  return code;
}

function StepHead({
  index,
  title,
  subtitle,
  done,
  locked,
  actions,
}: {
  index: number;
  title: string;
  subtitle: string;
  done: boolean;
  locked: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <div className="ui-card-head">
      <div className="step-head">
        <span
          className={`step-dot ${done ? 'step-dot-done' : ''} ${locked ? 'step-dot-locked' : ''}`}
        >
          {locked ? <Lock size={13} /> : done ? <Check size={14} strokeWidth={3} /> : index}
        </span>
        <div className="ui-card-head-text">
          <h2 className="ui-card-title">{title}</h2>
          <p className="ui-card-sub">{subtitle}</p>
        </div>
      </div>
      {!locked && actions}
    </div>
  );
}

function EmptyDashed({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Bus;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-dashed">
      <span className="ui-empty-icon tone-neutral">
        <Icon size={20} />
      </span>
      <p className="ui-empty-title">{title}</p>
      <p className="muted">{description}</p>
      {action}
    </div>
  );
}

/** Bước 2b – Nhập thủ công (Figma: Admin / Tạo Trip / 2b Nhập thủ công) */
export default function ManualEntryPage() {
  const navigate = useNavigate();
  const { state, setManual, setPassengers, setAssignment, setAssignments, renameBus } =
    useCreateTripWizard();
  const { manual, passengers, trip } = state;

  const [accounts, setAccounts] = useState<GuideAccount[] | null>(null);
  const [accountsError, setAccountsError] = useState(false);
  const [pickEmail, setPickEmail] = useState('');
  const [newGuide, setNewGuide] = useState({ email: '', fullName: '', phone: '' });
  const [newGuideError, setNewGuideError] = useState<string | null>(null);
  const [showNewGuide, setShowNewGuide] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteInfo, setPasteInfo] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const busCodeAtFocus = useRef<string>('');
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getGuideAccounts()
      .then(setAccounts)
      .catch(() => {
        setAccounts([]);
        setAccountsError(true);
      });
  }, []);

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

  const hasRounds = manual.rounds.length > 0;
  const hasBuses = manual.buses.length > 0;
  const busCodes = data.buses.map(b => b.code).filter(Boolean);

  /* ---------- Round ---------- */
  function addRound() {
    setManual(m => {
      const last = m.rounds[m.rounds.length - 1];
      const round: ManualRound = {
        id: uid(),
        name: `Round ${m.rounds.length + 1}`,
        date: last?.date ?? trip.startDate,
        time: last ? laterTime(last.time) : '07:00',
      };
      return { ...m, rounds: [...m.rounds, round] };
    });
  }

  function updateRound(id: string, patch: Partial<ManualRound>) {
    setManual(m => ({ ...m, rounds: m.rounds.map(r => (r.id === id ? { ...r, ...patch } : r)) }));
  }

  function removeRound(index: number) {
    const order = index + 1;
    setManual(m => ({ ...m, rounds: m.rounds.filter((_, i) => i !== index) }));
    // Thứ tự Round = vị trí → dồn phân công / ngày vắng phía sau lên
    setAssignments(as =>
      as
        .filter(a => a.roundOrder !== order)
        .map(a => (a.roundOrder > order ? { ...a, roundOrder: a.roundOrder - 1 } : a)),
    );
    setPassengers(ps =>
      ps.map(p => ({
        ...p,
        excusedRounds: p.excusedRounds.filter(r => r !== order).map(r => (r > order ? r - 1 : r)),
      })),
    );
  }

  /* ---------- Xe ---------- */
  function addBus() {
    setManual(m => {
      const used = new Set(m.buses.map(b => b.code.toUpperCase()));
      let n = m.buses.length + 1;
      while (used.has(`XE${String(n).padStart(2, '0')}`)) n += 1;
      const bus: ManualBus = {
        id: uid(),
        code: `XE${String(n).padStart(2, '0')}`,
        plate: '',
        capacity: '45',
        note: '',
        driverName: '',
        driverPhone: '',
      };
      return { ...m, buses: [...m.buses, bus] };
    });
  }

  function updateBus(id: string, patch: Partial<ManualBus>) {
    setManual(m => ({ ...m, buses: m.buses.map(b => (b.id === id ? { ...b, ...patch } : b)) }));
  }

  function removeBus(bus: ManualBus) {
    const code = bus.code.trim().toUpperCase();
    setManual(m => ({ ...m, buses: m.buses.filter(b => b.id !== bus.id) }));
    setAssignments(as => as.filter(a => a.busCode !== code));
    setPassengers(ps => ps.map(p => (p.busCode === code ? { ...p, busCode: null } : p)));
  }

  /* ---------- Guide ---------- */
  const available = (accounts ?? []).filter(a => !manual.guides.some(g => g.email === a.email));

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

  /* ---------- Hành khách ---------- */
  function addPassenger() {
    setPassengers(ps => [
      ...ps,
      {
        row: 0,
        code: nextPassengerCode(ps),
        fullName: '',
        phone: null,
        phoneRaw: null,
        busCode: busCodes.length === 1 ? busCodes[0] : null,
        note: null,
        joining: true,
        excusedRounds: [],
      },
    ]);
  }

  function updatePassenger(index: number, patch: Partial<SheetPassenger>) {
    setPassengers(ps => ps.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }

  function applyPaste() {
    const rows = parsePastedPassengers(pasteText, busCodes);
    if (rows.length === 0) {
      setPasteInfo(
        'Không đọc được dòng nào. Mỗi dòng: Họ tên, SĐT, Xe (cách nhau bằng Tab hoặc dấu ;)',
      );
      return;
    }
    setPassengers(ps => {
      const next = [...ps];
      rows.forEach(r => {
        const phone = normalizePhone(r.phone);
        next.push({
          row: 0,
          code: r.code && !next.some(p => p.code === r.code) ? r.code : nextPassengerCode(next),
          fullName: r.fullName,
          phone: phone.phone,
          phoneRaw: phone.raw,
          busCode: r.busCode,
          note: r.note || null,
          joining: true,
          excusedRounds: [],
        });
      });
      return next;
    });
    setPasteText('');
    setPasteInfo(null);
    setShowPaste(false);
  }

  function next() {
    setSubmitted(true);
    if (allErrors.length > 0) {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    navigate('/trips/create/review');
  }

  const joiningCount = passengers.filter(p => p.joining).length;
  const filledSlots = data.assignments.length;
  const totalSlots = data.buses.length * data.rounds.length;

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

      {/* 1. Round */}
      <section className="ui-card">
        <StepHead
          index={1}
          title="Round điểm danh"
          subtitle="Mỗi Round tự mở đúng giờ đã đặt; Admin vẫn có thể mở sớm trên trang Trip."
          done={hasRounds}
          locked={false}
          actions={
            hasRounds && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={addRound}>
                <Plus size={16} /> Thêm Round
              </button>
            )
          }
        />
        {hasRounds ? (
          <div className="ui-table-wrap">
            <table className="ui-table ui-table-compact">
              <thead>
                <tr>
                  <th style={{ width: 56 }}>#</th>
                  <th>Tên Round</th>
                  <th style={{ width: 160 }}>Ngày</th>
                  <th style={{ width: 120 }}>Giờ tự mở</th>
                  <th style={{ width: 52 }} aria-label="Xóa" />
                </tr>
              </thead>
              <tbody>
                {manual.rounds.map((r, i) => {
                  const round = data.rounds[i];
                  const timeError = submitted && !round?.startAt;
                  return (
                    <tr key={r.id}>
                      <td className="muted">{i + 1}</td>
                      <td>
                        <input
                          className={`cell-input ${submitted && !r.name.trim() ? 'is-error' : ''}`}
                          value={r.name}
                          aria-label={`Tên Round ${i + 1}`}
                          placeholder="VD: Đón khách tại Hà Nội"
                          onChange={e => updateRound(r.id, { name: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className={`cell-input ${timeError ? 'is-error' : ''}`}
                          value={r.date}
                          inputMode="numeric"
                          placeholder="dd/MM/yyyy"
                          aria-label={`Ngày Round ${i + 1}`}
                          onChange={e => updateRound(r.id, { date: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className={`cell-input ${timeError ? 'is-error' : ''}`}
                          value={r.time}
                          inputMode="numeric"
                          placeholder="HH:mm"
                          aria-label={`Giờ Round ${i + 1}`}
                          onChange={e => updateRound(r.id, { time: e.target.value })}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon btn-sm"
                          aria-label={`Xóa Round ${i + 1}`}
                          onClick={() => removeRound(i)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyDashed
            icon={CalendarClock}
            title="Chưa có Round nào"
            description="Mỗi lần tập trung khách (lên xe, sau tham quan…) là một Round điểm danh."
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={addRound}>
                <Plus size={16} /> Thêm Round đầu tiên
              </button>
            }
          />
        )}
      </section>

      {/* 2. Xe */}
      <section className={`ui-card ${!hasRounds ? 'step-card-locked' : ''}`}>
        <StepHead
          index={2}
          title="Xe"
          subtitle={
            hasRounds
              ? 'Mã xe dùng để xếp khách và phân công Guide.'
              : 'Thêm ít nhất 1 Round để mở bước này.'
          }
          done={hasBuses}
          locked={!hasRounds}
          actions={
            hasBuses && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={addBus}>
                <Plus size={16} /> Thêm xe
              </button>
            )
          }
        />
        {hasRounds &&
          (hasBuses ? (
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-compact">
                <thead>
                  <tr>
                    <th style={{ width: 130 }}>Mã xe</th>
                    <th style={{ width: 170 }}>Biển số</th>
                    <th style={{ width: 110 }}>Sức chứa</th>
                    <th style={{ width: 90 }}>Đã xếp</th>
                    <th style={{ width: 190 }}>Tài xế</th>
                    <th style={{ width: 150 }}>SĐT tài xế</th>
                    <th>Ghi chú</th>
                    <th style={{ width: 52 }} aria-label="Xóa" />
                  </tr>
                </thead>
                <tbody>
                  {manual.buses.map((b, i) => {
                    const code = b.code.trim().toUpperCase();
                    const count = passengers.filter(p => p.joining && p.busCode === code).length;
                    const cap = Number(b.capacity);
                    const over = Number.isFinite(cap) && cap > 0 && count > cap;
                    return (
                      <tr key={b.id}>
                        <td>
                          <input
                            className={`cell-input ${submitted && !code ? 'is-error' : ''}`}
                            value={b.code}
                            maxLength={10}
                            aria-label={`Mã xe dòng ${i + 1}`}
                            onFocus={() => {
                              busCodeAtFocus.current = code;
                            }}
                            onChange={e => updateBus(b.id, { code: e.target.value.toUpperCase() })}
                            onBlur={e => {
                              const to = e.target.value.trim().toUpperCase();
                              if (to && to !== busCodeAtFocus.current)
                                renameBus(busCodeAtFocus.current, to);
                            }}
                          />
                        </td>
                        <td>
                          <input
                            className={`cell-input ${submitted && !b.plate.trim() ? 'is-error' : ''}`}
                            value={b.plate}
                            placeholder="29B-123.45"
                            aria-label={`Biển số ${code}`}
                            onChange={e => updateBus(b.id, { plate: e.target.value.toUpperCase() })}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input"
                            value={b.capacity}
                            inputMode="numeric"
                            aria-label={`Sức chứa ${code}`}
                            onChange={e =>
                              updateBus(b.id, { capacity: e.target.value.replace(/\D/g, '') })
                            }
                          />
                        </td>
                        <td>
                          <span className={over ? 'text-warning' : 'muted'}>
                            {count}
                            {b.capacity ? ` / ${b.capacity}` : ''}
                          </span>
                        </td>
                        <td>
                          <input
                            className="cell-input"
                            value={b.driverName ?? ''}
                            maxLength={100}
                            placeholder="Họ tên tài xế"
                            aria-label={`Tài xế ${code}`}
                            onChange={e => updateBus(b.id, { driverName: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className={`cell-input ${
                              normalizePhone(b.driverPhone ?? '').raw ? 'is-error' : ''
                            }`}
                            value={b.driverPhone ?? ''}
                            inputMode="tel"
                            placeholder="09xx xxx xxx"
                            aria-label={`SĐT tài xế ${code}`}
                            onChange={e => updateBus(b.id, { driverPhone: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className="cell-input"
                            value={b.note}
                            placeholder="Ghi chú"
                            aria-label={`Ghi chú ${code}`}
                            onChange={e => updateBus(b.id, { note: e.target.value })}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={`Xóa xe ${code}`}
                            onClick={() => removeBus(b)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyDashed
              icon={Bus}
              title="Chưa có xe nào"
              description="Thêm xe trước, rồi xếp khách và Guide theo từng xe."
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={addBus}>
                  <Plus size={16} /> Thêm xe đầu tiên
                </button>
              }
            />
          ))}
      </section>

      {/* 3. Guide × Round */}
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
                    Email chưa có tài khoản sẽ được tạo tài khoản Guide kèm mật khẩu tạm khi bấm Tạo
                    Trip.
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
                                onChange={e =>
                                  setAssignment(b.code, r.order, e.target.value || null)
                                }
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

      {/* 4. Hành khách */}
      <section className={`ui-card ${!hasBuses ? 'step-card-locked' : ''}`}>
        <StepHead
          index={4}
          title="Hành khách"
          subtitle={
            hasBuses
              ? `${passengers.length} khách · ${joiningCount} tham gia. Dán nhanh từ Excel hoặc thêm từng người.`
              : 'Thêm ít nhất 1 xe để mở bước này.'
          }
          done={joiningCount > 0}
          locked={!hasBuses}
          actions={
            passengers.length > 0 && (
              <div className="table-actions">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowPaste(v => !v)}
                >
                  <ClipboardPaste size={16} /> Dán từ Excel
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addPassenger}>
                  <Plus size={16} /> Thêm khách
                </button>
              </div>
            )
          }
        />
        {hasBuses && (
          <>
            {showPaste && (
              <div className="paste-box">
                <label className="form-label" htmlFor="paste">
                  Dán các dòng từ Excel / Google Sheet
                </label>
                <textarea
                  id="paste"
                  className="form-textarea"
                  rows={6}
                  value={pasteText}
                  placeholder={'Nguyễn Văn An\t0912345678\tXE01\nTrần Thị Bình\t0987654321\tXE02'}
                  onChange={e => setPasteText(e.target.value)}
                />
                <span className={pasteInfo ? 'form-error' : 'form-help'}>
                  {pasteInfo ??
                    `Thứ tự cột: [Mã] · Họ tên · SĐT · Xe dự kiến (${busCodes.join(', ')}) · Ghi chú. Dòng tiêu đề sẽ được bỏ qua.`}
                </span>
                <div className="table-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={applyPaste}
                    disabled={!pasteText.trim()}
                  >
                    Thêm vào danh sách
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowPaste(false)}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}

            {passengers.length > 0 ? (
              <div className="ui-table-wrap">
                <table className="ui-table ui-table-compact">
                  <thead>
                    <tr>
                      <th style={{ width: 96 }}>Mã</th>
                      <th>Họ tên</th>
                      <th style={{ width: 150 }}>Số điện thoại</th>
                      <th style={{ width: 130 }}>Xe</th>
                      <th>Ghi chú</th>
                      <th style={{ width: 84 }}>Tham gia</th>
                      <th style={{ width: 52 }} aria-label="Xóa" />
                    </tr>
                  </thead>
                  <tbody>
                    {passengers.map((p, i) => (
                      <tr key={`${p.code}-${i}`} className={p.joining ? '' : 'row-muted'}>
                        <td>
                          <input
                            className={`cell-input ${submitted && !p.code ? 'is-error' : ''}`}
                            value={p.code}
                            aria-label={`Mã khách dòng ${i + 1}`}
                            onChange={e =>
                              updatePassenger(i, { code: e.target.value.toUpperCase().trim() })
                            }
                          />
                        </td>
                        <td>
                          <input
                            className={`cell-input ${submitted && !p.fullName.trim() ? 'is-error' : ''}`}
                            value={p.fullName}
                            placeholder="Họ và tên"
                            aria-label={`Họ tên dòng ${i + 1}`}
                            onChange={e => updatePassenger(i, { fullName: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            className={`cell-input ${p.phoneRaw ? 'is-error' : ''}`}
                            value={p.phone ?? p.phoneRaw ?? ''}
                            inputMode="tel"
                            placeholder="09xxxxxxxx"
                            aria-label={`SĐT dòng ${i + 1}`}
                            title={p.phoneRaw ? 'Số điện thoại chưa đúng định dạng' : undefined}
                            onChange={e => {
                              const { phone, raw } = normalizePhone(e.target.value);
                              updatePassenger(i, { phone, phoneRaw: raw });
                            }}
                          />
                        </td>
                        <td>
                          <select
                            className={`form-select ${p.joining && !p.busCode ? 'select-conflict' : ''}`}
                            style={{ minWidth: 110 }}
                            value={p.busCode ?? ''}
                            aria-label={`Xe của ${p.fullName || `dòng ${i + 1}`}`}
                            onChange={e => updatePassenger(i, { busCode: e.target.value || null })}
                          >
                            <option value="">Chưa xếp</option>
                            {busCodes.map(c => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            className="cell-input"
                            value={p.note ?? ''}
                            aria-label={`Ghi chú dòng ${i + 1}`}
                            onChange={e => updatePassenger(i, { note: e.target.value || null })}
                          />
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            className="checkbox"
                            checked={p.joining}
                            aria-label={`${p.fullName || `Dòng ${i + 1}`} tham gia`}
                            onChange={e => updatePassenger(i, { joining: e.target.checked })}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={`Xóa dòng ${i + 1}`}
                            onClick={() => setPassengers(ps => ps.filter((_, j) => j !== i))}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              !showPaste && (
                <EmptyDashed
                  icon={Users}
                  title="Chưa có hành khách"
                  description="Dán cả danh sách từ Excel hoặc thêm từng người."
                  action={
                    <div className="table-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setShowPaste(true)}
                      >
                        <ClipboardPaste size={16} /> Dán từ Excel
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={addPassenger}
                      >
                        <Plus size={16} /> Thêm từng người
                      </button>
                    </div>
                  }
                />
              )
            )}
          </>
        )}
      </section>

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
