import type { ReactNode } from 'react';
import { Check, Lock } from 'lucide-react';

export default function StepHead({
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
  actions?: ReactNode;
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
