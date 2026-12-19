import { useState } from 'react';
import { ClipboardPaste, Plus, Trash2, Users } from 'lucide-react';
import type { SheetPassenger, SheetPreviewData } from '@tour/shared';
import { normalizePhone, parsePastedPassengers } from '../manual-checks';
import { useCreateTripWizard } from '../wizard-context';
import { nextPassengerCode } from './manual-utils';
import StepHead from './StepHead';
import EmptyDashed from './EmptyDashed';

/** Bước 4 – Hành khách: thêm từng người hoặc dán từ Excel */
export default function PassengerStep({
  data,
  submitted,
}: {
  data: SheetPreviewData;
  submitted: boolean;
}) {
  const { state, setPassengers } = useCreateTripWizard();
  const { manual, passengers } = state;
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteInfo, setPasteInfo] = useState<string | null>(null);
  const hasBuses = manual.buses.length > 0;
  const busCodes = data.buses.map(b => b.code).filter(Boolean);
  const joiningCount = passengers.filter(p => p.joining).length;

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

  return (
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
  );
}
