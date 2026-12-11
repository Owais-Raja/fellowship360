import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useNavigationGuard } from '../unsavedChanges.js';
import { cx } from './styles.js';

/** "← All schemes": the way back from a detail page (used instead of breadcrumbs; hierarchy is one level deep). */
export function BackLink({ to, children, className }) {
  const guard = useNavigationGuard();
  const navigate = useNavigate();
  return (
    <Link
      to={to}
      // Like the shell links: ask first when the page has unsaved edits, otherwise navigate normally.
      onClick={(event) => { guard(event, () => navigate(to)); }}
      className={cx('inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:text-primary-hover', className)}
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {children}
    </Link>
  );
}

/**
 * The top of a page: optional back link, the page's single <h1>, an optional
 * status (e.g. a Tag), a short description, quiet metadata and page-level actions.
 */
export function PageHeader({ title, status, description, meta, actions, back, className }) {
  return (
    <div className={cx('space-y-4', className)}>
      {back ? <BackLink to={back.to}>{back.label}</BackLink> : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-4">
            <h1 className="text-2xl font-semibold text-ink md:text-3xl">{title}</h1>
            {status}
          </div>
          {description ? <p className="max-w-reading text-base text-ink-muted">{description}</p> : null}
          {meta ? <p className="text-sm text-ink-muted">{meta}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
    </div>
  );
}
