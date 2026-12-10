// Shared display formatting. One date style across the app:
// "2 Dec 2026, 3:30 pm IST" for moments, "2 Dec 2026" for days.
// A fixed time zone keeps applicants, officers and tests consistent.

const DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'
});
const DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

const toDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** "2 Dec 2026, 3:30 pm IST"; '' for a missing or unreadable value. */
export function formatDateTime(value) {
  const date = toDate(value);
  return date ? `${DATE_TIME.format(date)} IST` : '';
}

/** "2 Dec 2026" (India time); '' for a missing or unreadable value. */
export function formatDay(value) {
  const date = toDate(value);
  return date ? DATE.format(date) : '';
}
