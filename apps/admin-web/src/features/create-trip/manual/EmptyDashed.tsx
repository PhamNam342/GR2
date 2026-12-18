import type { ReactNode } from 'react';
import { Bus } from 'lucide-react';

export default function EmptyDashed({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof Bus;
  title: string;
  description: string;
  action?: ReactNode;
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
