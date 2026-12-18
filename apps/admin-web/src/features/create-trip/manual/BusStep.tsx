import { useRef } from 'react';
import { Bus, Plus, Trash2 } from 'lucide-react';
import { normalizePhone } from '../manual-checks';
import { useCreateTripWizard, type ManualBus } from '../wizard-context';
import { uid } from './manual-utils';
import StepHead from './StepHead';
import EmptyDashed from './EmptyDashed';

/** Bước 2 – Xe (mở khi đã có Round) */
export default function BusStep({ submitted }: { submitted: boolean }) {
  const { state, setManual, setPassengers, setAssignments, renameBus } = useCreateTripWizard();
  const { manual, passengers } = state;
  const busCodeAtFocus = useRef<string>('');
  const hasRounds = manual.rounds.length > 0;
  const hasBuses = manual.buses.length > 0;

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

  return (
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
  );
}
