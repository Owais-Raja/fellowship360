import { useId, useMemo } from 'react';
import { OutcomeBadge } from './OutcomeBadge.jsx';
import { DemoPolicyBanner } from './DemoPolicyBanner.jsx';
import { CheckRow } from './CheckRow.jsx';
import { formatDate, groupHeading, summarizeResult } from '../explanations.js';
import { blockingChecks, buildResultTree, countBlocking } from '../resultTree.js';

/**
 * Renders an evaluate-eligibility result exactly as the backend returned it.
 * It never recalculates or alters outcomes; `audience` changes wording only.
 *
 * @param {{ result: object, audience?: 'APPLICANT'|'OFFICER', rules?: object, getFieldHref?: (field: string) => string|undefined }} props
 *   rules: the scheme's rule tree, to show checks in configured order (optional)
 *   getFieldHref: the parent screen's link to a form field (optional)
 */
export function EligibilityResult({ result, audience = 'APPLICANT', rules, getFieldHref }) {
  const headingId = useId();
  const tree = useMemo(() => buildResultTree(result, rules), [result, rules]);
  if (!result || !tree) return null;

  const counts = countBlocking(tree);
  const summary = summarizeResult(result, { audience, counts });
  const attention = blockingChecks(tree);
  const context = { inputSource: result.inputSource, audience, ageAsOfDate: result.ageAsOfDate };

  return (
    <section aria-labelledby={headingId} className="space-y-4 rounded-lg border border-gray-200 p-4">
      <header className="flex items-start gap-3">
        <OutcomeBadge outcome={result.outcome} />
        <div>
          <h3 id={headingId} className="text-base font-semibold text-gray-900">{summary.headline}</h3>
          <p className="text-sm text-gray-700">{summary.detail}</p>
        </div>
      </header>

      <DemoPolicyBanner label={result.demoLabel} />

      <p className="text-xs text-gray-600">
        {result.schemeCode} configuration {result.schemeVersion} · cycle {result.cycleId} · age calculated on{' '}
        {formatDate(result.ageAsOfDate)} · {result.inputSource === 'OFFICER_CONFIRMED' ? 'officer-confirmed values' : 'declared values'}
      </p>

      {attention.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-gray-900">Needs attention</h4>
          <ul className="mt-2 space-y-3">
            {attention.map((check) => (
              <li key={check.checkId}>
                <CheckRow check={check} context={context} getFieldHref={getFieldHref} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <h4 className="text-sm font-semibold text-gray-900">All requirements</h4>
        <div className="mt-2">
          <ResultNode node={tree} context={context} />
        </div>
      </div>
    </section>
  );
}

function ResultNode({ node, context }) {
  if (node.kind === 'CONDITION') return <CheckRow check={node} context={context} notNeeded={node.notNeeded} />;
  return (
    <div className={node.notNeeded ? 'opacity-60' : ''} data-check-id={node.checkId}>
      <div className="flex items-center gap-2">
        <OutcomeBadge outcome={node.outcome} />
        <p className="text-sm font-medium text-gray-800">
          {groupHeading(node.type)}
          {node.notNeeded ? ' (not needed: another option is met)' : ''}
        </p>
      </div>
      <ul className="mt-2 space-y-3 border-l border-gray-200 pl-4">
        {node.children.map((child) => (
          <li key={child.checkId}>
            <ResultNode node={child} context={context} />
          </li>
        ))}
      </ul>
    </div>
  );
}
