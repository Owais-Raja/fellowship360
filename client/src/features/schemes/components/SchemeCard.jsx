import { ArrowRight, Check, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../auth/AuthContext.js';
import { isReviewer } from '../../../auth/roles.js';
import { StaggerItem } from '../../../components/motion/index.js';
import { Tag } from '../../../components/ui/Tag.jsx';
import { buttonStyles } from '../../../components/ui/styles.js';
import { formatDate } from '../explanations.js';

/** One scheme: status, the demo notice, the dates that decide eligibility, and the next actions. */
export function SchemeCard({ scheme }) {
  const auth = useAuth();
  const reviewer = isReviewer(auth?.user);
  const open = scheme.openCycles.length > 0;
  const cycle = scheme.openCycles[0];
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
      {scheme.demoLabel ? <Tag tone="info" icon={<Info />} className="self-start">{scheme.demoLabel.replace('—', '.')}</Tag> : null}
      {open ? (
        <>
        <p className="sr-only">{cycle.year} cycle open {formatDate(cycle.opensOn)} – {formatDate(cycle.closesOn)}</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
          <div><dt className="text-ink-muted">Opens</dt><dd className="font-medium">{formatDate(cycle.opensOn)}</dd></div>
          <div><dt className="text-ink-muted">Closes</dt><dd className="font-medium">{formatDate(cycle.closesOn)}</dd></div>
          <div><dt className="text-ink-muted">Cycle</dt><dd className="font-medium">{cycle.year}</dd></div>
          <div><dt className="text-ink-muted">Rules version</dt><dd className="font-mono font-medium">{reviewer ? scheme.version : cycle.schemeVersion ?? scheme.version}</dd></div>
        </dl>
        </>
      ) : (
        <p className="text-sm text-ink">No application cycle is open right now.</p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-3">
        {open && auth?.user && !reviewer ? (
          <Link to={`/applications/new?cycleId=${encodeURIComponent(cycle.id)}`} className={buttonStyles({ variant: 'primary' })}>
            <ArrowRight aria-hidden="true" />Start application<span className="sr-only"> for {scheme.name}</span>
          </Link>
        ) : null}
        <Link to={`/schemes/${encodeURIComponent(scheme.code)}`} className={buttonStyles({ variant: 'secondary' })}>
          View details<span className="sr-only"> for {scheme.name}</span>
        </Link>
      </div>
    </StaggerItem>
  );
}
