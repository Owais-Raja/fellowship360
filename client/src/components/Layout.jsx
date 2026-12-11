import { motion } from 'framer-motion';
import { Outlet, useLocation } from 'react-router-dom';
import { EASE, dur } from '../lib/motion.js';
import { apiRequest } from '../api/client.js';
import { TourProvider, createOnboardingApi } from '../features/onboarding';
import { AppHeader } from './AppHeader.jsx';
import { UnsavedChangesProvider } from './UnsavedChangesProvider.jsx';

/**
 * The application shell: skip link, top bar and the page's single <main>.
 * Header and content share one width (max-w-wide) and padding, so the logo and
 * every page title line up on the same left edge. Pages set their own content
 * width inside it (max-w-reading / max-w-page) without re-centring.
 */
const onboardingApi = createOnboardingApi(apiRequest);

export function Layout() {
  const { pathname } = useLocation();
  return (
    <UnsavedChangesProvider>
      <TourProvider api={onboardingApi}>
      <div className="flex min-h-screen flex-col bg-page text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:shadow-overlay"
        >
          Skip to main content
        </a>
        <AppHeader />
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-wide flex-1 px-4 py-8 focus-visible:outline-none md:px-6 lg:px-8">
          {/* Enter-only page transition: the new page fades up 8px; nothing waits on an exit. */}
          <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: dur.base, ease: EASE }}>
            <Outlet />
          </motion.div>
        </main>
        <footer className="border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-wide px-4 py-5 text-sm text-ink-muted md:px-6 lg:px-8">
            Prototype using synthetic data. Official scheme notifications prevail.
          </div>
        </footer>
      </div>
      </TourProvider>
    </UnsavedChangesProvider>
  );
}
