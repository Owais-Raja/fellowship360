// Where a count card sends the officer: the Cases list, filtered. The query names are the ones of
// GET /officer/applications (schemeCode, status), taken from the card's own `queueFilter`.
export const OFFICER_QUEUE_PATH = '/officer/cases';

export function queueHref(queueFilter, basePath = OFFICER_QUEUE_PATH) {
  const query = new URLSearchParams();
  for (const key of ['schemeCode', 'status']) {
    if (typeof queueFilter?.[key] === 'string' && queueFilter[key]) query.set(key, queueFilter[key]);
  }
  const text = query.toString();
  return text ? `${basePath}?${text}` : basePath;
}
