import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import type { SheetPreviewData } from '@tour/shared';
import { useCreateTripWizard, type ManualRound } from '../wizard-context';
import { laterTime, uid } from './manual-utils';
import StepHead from './StepHead';
import EmptyDashed from './EmptyDashed';

/** Bước 1 – Round điểm danh */
export default function RoundStep({
  data,
  submitted,
}: {
  data: SheetPreviewData;
  submitted: boolean;
}) {
  const { state, setManual, setPassengers, setAssignments } = useCreateTripWizard();
  const { manual, trip } = state;
  const hasRounds = manual.rounds.length > 0;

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

  return (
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
  );
}
