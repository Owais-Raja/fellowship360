/**
 * The TribalScholar AI mark: an open book with a sprout growing from it (learning, growth).
 * Decorative: the name is always written out beside it. Same artwork as public/favicon.svg.
 */
export function LogoMark({ className = 'size-8' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className={className}>
      <rect width="48" height="48" rx="12" fill="#0f3d2f" />
      <path d="M10 31c6-3 11-2 14 1 3-3 8-4 14-1v5c-6-3-11-2-14 1-3-3-8-4-14-1z" fill="#f3efe0" />
      <path d="M24 32V19" stroke="#f3efe0" strokeWidth="2" strokeLinecap="round" />
      <path d="M24 22c0-6 5-9 9-9 0 5-4 9-9 9z" fill="#a9bf84" />
      <path d="M24 26c0-5-4-7-8-7 0 4 3 7 8 7z" fill="#f3efe0" />
    </svg>
  );
}
