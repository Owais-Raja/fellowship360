import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, UserRound, X } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.js';
import { homePathFor, isAdmin, isReviewer, roleLabel } from '../auth/roles.js';
import { buttonStyles, cx } from './ui/styles.js';
import { useNavigationGuard } from './unsavedChanges.js';
import { LogoMark } from './Logo.jsx';
import { useDismiss } from './useDismiss.js';
import { useSignOut } from './useSignOut.js';
import { EASE, dur } from '../lib/motion.js';
import { HelpMenu, TourMenuItems } from '../features/onboarding';
import { useTours } from '../features/onboarding/TourContext.js';

/** Destinations per role. Four at most, so a top bar (not a sidebar) fits. */
function navItemsFor(user) {
  if (!user) return [];
  if (isReviewer(user)) {
    const items = [
      { to: '/officer/dashboard', label: 'Today' },
      { to: '/officer/cases', label: 'Cases' },
      { to: '/officer/merit', label: 'Merit rankings' },
      { to: '/schemes', label: 'Scheme rules' }
    ];
    if (isAdmin(user)) items.push({ to: '/admin', label: 'Admin' });
    return items;
  }
  return [
    { to: '/dashboard', label: 'Home' },
    { to: '/applications', label: 'My applications' },
    { to: '/schemes', label: 'Schemes' }
  ];
}

const deskLink = ({ isActive }) => cx(
  'relative inline-flex h-16 items-center text-sm font-medium transition-colors',
  isActive ? 'text-ink' : 'text-ink-muted hover:text-ink'
);

/** Initials for the avatar chip. Decorative: the name is always written out beside it. */
function initialsOf(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const mobileLink = ({ isActive }) => cx(
  'block rounded-lg px-3 py-2.5 text-base font-medium',
  isActive ? 'bg-primary-subtle text-primary' : 'text-ink hover:bg-surface-muted'
);

const menuItem = 'flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-ink hover:bg-surface-muted [&_svg]:size-4 [&_svg]:text-ink-muted';

/** Link that asks before leaving a screen with unsaved edits. */
function GuardedNavLink({ to, onNavigate, ...props }) {
  const guard = useNavigationGuard();
  const navigate = useNavigate();
  return (
    <NavLink
      to={to}
      {...props}
      onClick={(event) => {
        if (guard(event, () => { onNavigate?.(); navigate(to); })) return;
        onNavigate?.();
      }}
    />
  );
}

/** Applicants keep their details here, so it is their profile; officers and admins only have an account. */
const accountLabel = (user) => (isReviewer(user) ? 'My account' : 'My profile');

function AccountMenu({ user }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const close = useCallback(() => setOpen(false), []);
  const signOut = useSignOut();
  useDismiss({ open, onClose: close, containerRef, triggerRef });

  return (
    <div ref={containerRef} className="relative hidden lg:block">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-2.5 rounded-full border border-line py-1 pl-1 pr-2 text-sm text-ink transition-colors hover:bg-surface-muted"
      >
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-subtle text-[0.8125rem] font-semibold text-primary">{initialsOf(user.name)}</span>
        <span className="max-w-48 truncate">{user.name}</span>
        <span className="text-ink-muted">· {roleLabel(user.role)}</span>
        <ChevronDown aria-hidden="true" className={cx('size-4 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <motion.div
          id={panelId}
          initial={{ opacity: 0, scale: 0.98, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: dur.fast, ease: EASE }}
          style={{ transformOrigin: 'top right' }}
          className="absolute right-0 z-20 mt-2 w-72 overflow-hidden rounded-xl border border-line bg-surface py-2 shadow-overlay"
        >
          <div className="border-b border-line px-4 pb-3 pt-1">
            <p className="truncate text-sm font-medium text-ink">{user.name}</p>
            {user.email ? <p className="truncate text-sm text-ink-muted">{user.email}</p> : null}
            <p className="text-sm text-ink-muted">{roleLabel(user.role)} account</p>
          </div>
          <ul className="pt-2">
            <li>
              <GuardedNavLink to="/account" className={menuItem} onNavigate={close}>
                <UserRound aria-hidden="true" /> {accountLabel(user)}
              </GuardedNavLink>
            </li>
            <li>
              <button type="button" className={menuItem} onClick={signOut}>
                <LogOut aria-hidden="true" /> Sign out
              </button>
            </li>
          </ul>
        </motion.div>
      ) : null}
    </div>
  );
}

function MobileMenu({ user, items, open, onClose, panelId }) {
  const signOut = useSignOut();
  const { enabled: toursEnabled } = useTours();
  if (!open) return null;
  return (
    <motion.nav
      id={panelId}
      aria-label="Main"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
      transition={{ duration: dur.base, ease: EASE }}
      style={{ overflow: 'hidden' }}
      className="border-t border-line bg-surface px-4 pb-4 pt-2 lg:hidden"
    >
      <ul className="space-y-1">
        {items.map((item, index) => (
          <motion.li key={item.to} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: dur.fast, ease: EASE, delay: 0.03 * index }}><GuardedNavLink to={item.to} className={mobileLink} onNavigate={onClose}>{item.label}</GuardedNavLink></motion.li>
        ))}
      </ul>
      {user && toursEnabled ? (
        <div className="mt-3 border-t border-line pt-3">
          <p className="px-3 pb-1 text-sm font-medium text-ink-muted">Help</p>
          <ul><TourMenuItems onDone={onClose} className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-base font-medium text-ink hover:bg-surface-muted [&_svg]:mt-1 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-muted" /></ul>
        </div>
      ) : null}
      {user ? (
        <div className="mt-3 border-t border-line pt-3">
          <p className="px-3 text-sm text-ink-muted">Signed in as <span className="font-medium text-ink">{user.name}</span> · {roleLabel(user.role)}</p>
          <ul className="mt-2 space-y-1">
            <li><GuardedNavLink to="/account" className={mobileLink} onNavigate={onClose}>{accountLabel(user)}</GuardedNavLink></li>
            <li>
              <button type="button" onClick={signOut} className="block w-full rounded-lg px-3 py-2.5 text-left text-base font-medium text-ink hover:bg-surface-muted">
                Sign out
              </button>
            </li>
          </ul>
        </div>
      ) : (
        <Link to="/login" onClick={onClose} className={buttonStyles({ variant: 'primary', size: 'lg', fullWidth: true, className: 'mt-3' })}>Sign in</Link>
      )}
    </motion.nav>
  );
}

export function AppHeader() {
  const { user } = useAuth();
  const location = useLocation();
  const items = navItemsFor(user);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismiss({ open: menuOpen, onClose: closeMenu, containerRef: menuRef, triggerRef });

  // A route change (including browser Back) closes the mobile menu.
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  return (
    <header ref={menuRef} className="relative z-10 border-b border-line bg-surface">
      <div className="mx-auto flex h-16 w-full max-w-wide items-center gap-8 px-4 md:px-6 lg:px-8">
        <GuardedNavLink to={homePathFor(user)} className="inline-flex items-center gap-2.5 text-lg font-semibold text-ink" onNavigate={closeMenu}>
          <LogoMark className="size-[30px]" />
          <span>TribalScholar AI</span>
        </GuardedNavLink>

        {items.length > 0 ? (
          <nav aria-label="Main" data-tour="nav" className="hidden h-16 lg:block">
            <ul className="flex h-16 items-center gap-7">
              {items.map((item) => (
                <li key={item.to}>
                  <GuardedNavLink to={item.to} className={deskLink}>
                    {({ isActive }) => (
                      <>
                        {item.label}
                        {isActive ? (
                          <motion.span
                            layoutId="nav-underline"
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary"
                            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                          />
                        ) : null}
                      </>
                    )}
                  </GuardedNavLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className="ml-auto flex items-center gap-2">
          {user ? <HelpMenu /> : null}
          {user ? <AccountMenu user={user} /> : null}
          {!user && location.pathname !== '/login' ? (
            <Link to="/login" className={buttonStyles({ variant: 'primary', className: 'hidden lg:inline-flex' })}>Sign in</Link>
          ) : null}
          {user || location.pathname !== '/login' ? (
            <button
              ref={triggerRef}
              data-tour="menu-button"
              type="button"
              aria-expanded={menuOpen}
              aria-controls={panelId}
              onClick={() => setMenuOpen((value) => !value)}
              className={buttonStyles({ variant: 'secondary', className: 'lg:hidden' })}
            >
              {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
              Menu
            </button>
          ) : null}
        </div>
      </div>
      <MobileMenu user={user} items={items} open={menuOpen} onClose={closeMenu} panelId={panelId} />
    </header>
  );
}
