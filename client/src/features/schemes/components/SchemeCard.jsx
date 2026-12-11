import { ArrowRight, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../auth/AuthContext.js';
import { isReviewer } from '../../../auth/roles.js';
import { StaggerItem } from '../../../components/motion/index.js';
import { Tag } from '../../../components/ui/Tag.jsx';
import { buttonStyles } from '../../../components/ui/styles.js';
import { daysLeftText, deadlineOf, startAction } from '../../applications/applicantModel.js';
import { formatDate } from '../explanations.js';

/** One scheme: status, the dates that decide eligibility, and the next actions. */
export function SchemeCard({ scheme, mine }) {
  const auth = useAuth();
  const reviewer = isReviewer(auth?.user);
  const open = scheme.openCycles.length > 0;
  const cycle = scheme.openCycles[0];
  const deadline = open ? deadlineOf({ cycleId: cycle.id }, [scheme]) : null;
  const action = open && auth?.user && !reviewer ? startAction(cycle, mine) : null;
  return (
    <StaggerItem
      as="article"
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-raised transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-hover hover:shadow-overlay motion-reduce:hover:translate-y-0"
    >
      <div className="flex items-center justify-between gap-3">
        <Tag tone="neutral" className="font-mono">{scheme.code}</Tag>
        {open
          ? <Tag tone="success" icon={<Check />}>Open<span className="sr-only"> for applications</span></Tag>
          : <Tag tone="neutral">Not open</Tag>}
      </div>
      <h2 className="text-xl font-semibold text-ink">{scheme.name}</h2>
      {open ? (
        <>
          <p className="sr-only">{cycle.year} cycle open {formatDate(cycle.opensOn)} – {formatDate(cycle.closesOn)}</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
            <div><dt className="text-ink-muted">Opens</dt><dd className="font-medium">{formatDate(cycle.opensOn)}</dd></div>
            <div>
              <dt className="text-ink-muted">Closes</dt>
              <dd className="font-medium">{formatDate(cycle.closesOn)}{deadline ? <span className="font-normal text-ink-muted"> ({daysLeftText(deadline.days)})</span> : null}</dd>
            </div>
            {reviewer ? (
              <>
                <div><dt className="text-ink-muted">Cycle</dt><dd className="font-medium">{cycle.year}</dd></div>
                <div><dt className="text-ink-muted">Rules version</dt><dd className="font-mono font-medium">{scheme.version}</dd></div>
              </>
            ) : null}
          </dl>
        </>
      ) : (
        <p className="text-sm text-ink">No application cycle is open right now.</p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-3">
        {action ? (
          <Link to={action.to} className={buttonStyles({ variant: action.primary ? 'primary' : 'secondary' })}>
            {action.primary ? <ArrowRight aria-hidden="true" /> : null}{action.label}<span className="sr-only"> for {scheme.name}</span>
          </Link>
        ) : null}
        <Link to={`/schemes/${encodeURIComponent(scheme.code)}`} className={buttonStyles({ variant: action?.primary ? 'secondary' : (action ? 'tertiary' : 'secondary') })}>
          {reviewer ? 'View rules' : 'Who can apply'}<span className="sr-only"> for {scheme.name}</span>
        </Link>
      </div>
    </StaggerItem>
  );
}
