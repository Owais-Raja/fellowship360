import { Link } from 'react-router-dom';
import { DemoPolicyBanner } from './DemoPolicyBanner.jsx';
import { formatDate } from '../explanations.js';

export function SchemeCard({ scheme }) {
  return (
    <article className="space-y-3 rounded-lg border border-gray-200 p-4 shadow-sm">
      <header>
        <h2 className="text-lg font-semibold text-gray-900">{scheme.name}</h2>
        <p className="text-xs text-gray-600">
          {scheme.code} · configuration {scheme.version}
        </p>
      </header>
      <DemoPolicyBanner label={scheme.demoLabel} />
      {scheme.openCycles.length > 0 ? (
        <ul className="text-sm text-gray-700">
          {scheme.openCycles.map((cycle) => (
            <li key={cycle.id}>
              {cycle.year} cycle open {formatDate(cycle.opensOn)} – {formatDate(cycle.closesOn)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-700">No application cycle is open right now.</p>
      )}
      <Link to={`/schemes/${encodeURIComponent(scheme.code)}`} className="inline-block text-sm font-medium text-blue-700 underline">
        View requirements<span className="sr-only"> for {scheme.name}</span>
      </Link>
    </article>
  );
}
