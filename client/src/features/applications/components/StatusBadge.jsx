import { STATUS_INFO } from '../fields.js';

const TONES = {
  gray: 'border-gray-300 bg-gray-100 text-gray-800',
  blue: 'border-blue-300 bg-blue-50 text-blue-900',
  amber: 'border-amber-300 bg-amber-50 text-amber-900',
  green: 'border-green-300 bg-green-50 text-green-900',
  red: 'border-red-300 bg-red-50 text-red-900'
};

export function StatusBadge({ status }) {
  const info = STATUS_INFO[status] ?? { label: status, tone: 'gray' };
  return (
    <span data-status={status} className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES[info.tone]}`}>
      {info.label}
    </span>
  );
}
