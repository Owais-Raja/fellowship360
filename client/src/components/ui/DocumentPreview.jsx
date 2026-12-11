/**
 * An uploaded file shown in place: an image, or a PDF in a frame. `preview` is { url, mediaType } for an
 * object URL the caller made (and revokes). Other types get a note, since the browser cannot show them here.
 */
export function DocumentPreview({ preview, label }) {
  if (preview.mediaType === 'application/pdf') {
    return <iframe title={label} src={preview.url} className="h-[32rem] w-full rounded-lg border border-line bg-page" />;
  }
  if (preview.mediaType?.startsWith('image/')) {
    return (
      <div className="overflow-auto rounded-lg border border-line bg-page p-2">
        <img src={preview.url} alt={label} className="mx-auto max-h-[32rem] w-auto max-w-full object-contain" />
      </div>
    );
  }
  return (
    <p className="rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm text-ink-muted">
      A preview is unavailable for this file type. Use Open in new tab to see it.
    </p>
  );
}
