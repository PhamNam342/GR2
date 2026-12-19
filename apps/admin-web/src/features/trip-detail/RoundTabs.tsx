import { Clock, Lock, Play, Square } from 'lucide-react';
import { Chip } from '../../components/ui';
import { ROUND_STATUS, shortDateTime } from './labels';
import type { Round } from './types';

/** Thanh chọn Round: trạng thái, giờ mở / đóng, nút Mở sớm / Đóng Round */
export default function RoundTabs({
  rounds,
  selected,
  onSelect,
  onOpen,
  onClose,
}: {
  rounds: Round[];
  selected: string | null;
  onSelect: (roundId: string) => void;
  onOpen: (round: Round) => void;
  onClose: (round: Round) => void;
}) {
  return (
    <div className="td-rounds" role="tablist" aria-label="Các Round">
      {rounds.map(r => {
        const st = ROUND_STATUS[r.status];
        return (
          <div
            key={r.roundId}
            role="tab"
            tabIndex={0}
            aria-selected={r.roundId === selected}
            className={`td-round ${r.roundId === selected ? 'is-selected' : ''} is-${r.status.toLowerCase()}`}
            onClick={() => onSelect(r.roundId)}
            onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onSelect(r.roundId)}
          >
            <div className="td-round-top">
              <span className="td-round-no">Round {r.roundNo}</span>
              <Chip tone={st.tone}>{st.label}</Chip>
            </div>
            <div className="td-round-title">{r.title}</div>
            <div className="td-round-time">
              <Clock size={13} />
              {r.status === 'DRAFT'
                ? `Tự mở ${shortDateTime(r.scheduledAt)}`
                : r.status === 'OPENED'
                  ? `Mở lúc ${shortDateTime(r.openedAt)}`
                  : `Đóng lúc ${shortDateTime(r.closedAt)}`}
            </div>
            <div className="td-round-actions" onClick={e => e.stopPropagation()}>
              {r.status === 'DRAFT' && (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => onOpen(r)}>
                  <Play size={14} /> Mở sớm
                </button>
              )}
              {r.status === 'OPENED' && (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => onClose(r)}>
                  <Square size={13} /> Đóng Round
                </button>
              )}
              {r.status === 'CLOSED' && (
                <span className="td-round-locked">
                  <Lock size={13} /> Đã lưu kết quả
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
