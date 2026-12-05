export function DocumentRequirementsList({ requirements = [] }) {
  if (requirements.length === 0) return <p className="text-sm text-gray-600">No documents are listed for this scheme.</p>;
  return (
    <ul className="divide-y divide-gray-200 rounded-md border border-gray-200">
      {requirements.map((req) => (
        <li key={req.type} className="flex items-center justify-between gap-3 px-3 py-2">
          <span>{req.label}</span>
          <span className="text-xs font-medium text-gray-600">{req.required ? 'Required' : 'Optional'}</span>
        </li>
      ))}
    </ul>
  );
}
