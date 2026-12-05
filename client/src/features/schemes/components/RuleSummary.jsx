import { groupHeading } from '../explanations.js';

/** "What is required": the configured rule tree in plain language, no outcomes. */
export function RuleSummary({ rules }) {
  if (!rules) return null;
  return <RuleNode node={rules} />;
}

function RuleNode({ node }) {
  const type = Array.isArray(node.all) ? 'all' : Array.isArray(node.any) ? 'any' : null;
  if (!type) return <span>{node.source?.text}</span>;
  return (
    <div>
      <p className="text-sm font-medium text-gray-800">{groupHeading(type)}:</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {node[type].map((child) => (
          <li key={child.id}>
            <RuleNode node={child} />
          </li>
        ))}
      </ul>
    </div>
  );
}
