import { FileText } from 'lucide-react';
import { Stagger, StaggerItem } from '../../../components/motion/index.js';

export function DocumentRequirementsList({ requirements = [] }) {
  if (requirements.length === 0) return <p className="text-sm text-ink-muted">No documents are listed for this scheme.</p>;
  return (
    <Stagger as="ul" step={0.05} inView className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {requirements.map((req) => (
        <StaggerItem as="li" key={req.type} className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="flex items-center gap-3 text-ink">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-subtle text-primary">
              <FileText className="size-4" />
            </span>
            {req.label}
          </span>
          <span className="text-sm text-ink-muted">{req.required ? 'Required' : 'Optional'}</span>
        </StaggerItem>
      ))}
    </Stagger>
  );
}
