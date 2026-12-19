import { ArrowLeftRight } from 'lucide-react';
import { Chip } from '../../components/ui';
import { STATUS, shortDateTime } from './labels';
import type { Passenger } from './types';

/** Một dòng hành khách trong bảng điểm danh */
export default function PassengerRow({
  p,
  busCode,
  guideName,
  flash,
}: {
  p: Passenger;
  busCode: (id: string | null) => string | null;
  guideName: (id: string | null) => string;
  flash: boolean;
}) {
  const st = STATUS[p.status];
  const assigned = busCode(p.assignedTripBusId);
  const actual = busCode(p.actualTripBusId);
  const wrongBus = actual && actual !== assigned;
  return (
    <tr className={`${p.status === 'EXCUSED' ? 'row-muted' : ''} ${flash ? 'td-row-flash' : ''}`}>
      <td>
        <div className="ui-strong">{p.fullName}</div>
        <div className="muted">{p.passengerCode}</div>
      </td>
      <td>
        {p.phone ? (
          <a className="td-phone" href={`tel:${p.phone}`}>
            {p.phone}
          </a>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td>
        {assigned ?? <span className="muted">—</span>}
        {wrongBus && (
          <div className="td-wrong-bus">
            <ArrowLeftRight size={12} /> lên {actual}
          </div>
        )}
      </td>
      <td>
        <Chip tone={st.tone}>{st.label}</Chip>
        {p.status === 'EXCUSED' && p.excuseReason && (
          <div className="muted td-reason">{p.excuseReason}</div>
        )}
      </td>
      <td>
        {p.updatedAt ? (
          <>
            <div>{shortDateTime(p.updatedAt)}</div>
            <div className="muted">{guideName(p.updatedBy)}</div>
          </>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td className="muted">{p.note ?? ''}</td>
    </tr>
  );
}
