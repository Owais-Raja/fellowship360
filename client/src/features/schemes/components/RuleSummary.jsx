import { Circle } from 'lucide-react';
import { groupHeading } from '../explanations.js';

/** "What is required": the configured rule tree as a plain-language checklist, no outcomes. */
export function RuleSummary({ rules }) {
  if (!rules) return null;
  return <RuleNode node={rules} />;
}

function RuleNode({ node }) {
  const type = Array.isArray(node.all) ? 'all' : Array.isArray(node.any) ? 'any' : null;
  if (!type) return <span>{node.source?.text}</span>;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink-muted">{groupHeading(type)}:</p>
      <ul className="space-y-2">
        {node[type].map((child) => {
          const leaf = !Array.isArray(child.all) && !Array.isArray(child.any);
          return (
            <li key={child.id} className={leaf ? 'flex gap-3 text-base text-ink' : 'rounded-lg border border-line p-4'}>
              {leaf ? <Circle aria-hidden="true" className="mt-1.5 size-3.5 shrink-0 text-primary" strokeWidth={2.5} /> : null}
              <RuleNode node={child} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
