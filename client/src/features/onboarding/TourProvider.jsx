import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.js';
import { useNavigationGuard } from '../../components/unsavedChanges.js';
import { TourContext } from './TourContext.js';
import { CompletionDialog, WelcomeDialog } from './TourDialogs.jsx';
import { TourOverlay, TourPending } from './TourOverlay.jsx';
import { activeMarker, clearCache, createProgressSaver, parseTours, readCache, writeCache } from './persistence.js';
import { bringIntoView, waitForTarget } from './targets.js';
import { TOURS, targetsOf, toursForPath, tourById } from './tours/index.js';

const IDLE = { phase: 'idle', tourId: null, index: 0, offer: null };
const finished = (record) => record?.status === 'completed' || record?.status === 'skipped';
const samePath = (a, b) => a.replace(/\/$/, '') === b.replace(/\/$/, '');
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
// A phone's bottom sheet covers roughly this much of the screen; the target is scrolled to stay above it.
const SHEET_INSET = 300;

/**
 * Runs the guided tours for a signed-in applicant. It owns: which tour is open and at which step, going to the
 * right page, waiting for the target to appear, saving progress, and the automatic first-login welcome.
 * Everything a tour *says* lives in tours/; everything it *looks like* lives in the other files here.
 */
export function TourProvider({ api, children }) {
  const { user } = useAuth() ?? {};
  const userId = user?.role === 'APPLICANT' ? user.id : null;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const guard = useNavigationGuard();
  const queryClient = useQueryClient();
  const [ui, setUi] = useState(IDLE);
  const [resolved, setResolved] = useState(null);
  const [lastTourId, setLastTourId] = useState(null);

  const direction = useRef('forward');
  const navigating = useRef(false);
  const expectedPath = useRef(null);
  const opener = useRef(null);
  const handled = useRef(new Set());
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  // --- what the server knows (the browser copy only fills in when the server cannot be reached) ---
  const queryKey = useMemo(() => ['onboarding', userId], [userId]);
  const query = useQuery({
    queryKey,
    enabled: Boolean(userId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: async ({ signal }) => {
      const tours = parseTours(await api.list({ signal }));
      if (!tours) throw new Error('Unexpected tour response');
      writeCache(userId, tours);
      return tours;
    }
  });
  const records = useMemo(() => query.data ?? (userId ? readCache(userId) : null) ?? {}, [query.data, userId]);
  const recordsRef = useRef(records);
  recordsRef.current = records;

  const remember = useCallback((tourId, record) => {
    queryClient.setQueryData(queryKey, (old) => {
      const next = { ...(old ?? readCache(userId) ?? {}), [tourId]: record };
      writeCache(userId, next);
      return next;
    });
  }, [queryClient, queryKey, userId]);

  const saver = useMemo(() => (userId ? createProgressSaver({
    api,
    onResult: (tourId, result) => {
      if (!result?.record) return;
      remember(tourId, result.record);
      // Another tab already finished this tour: stop quietly instead of fighting it.
      if (result.applied === false && finished(result.record)) {
        setUi((current) => (current.phase === 'running' && current.tourId === tourId ? IDLE : current));
      }
    }
  }) : null), [api, userId, remember]);

  useEffect(() => {
    if (!saver) return undefined;
    const retry = () => { saver.flush(); };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [saver]);

  const saveProgress = useCallback((tour, status, index, { restart = false } = {}) => {
    if (!saver) return;
    const old = recordsRef.current[tour.id];
    remember(tour.id, { tourId: tour.id, status, currentStep: index, tourVersion: tour.version, rev: old?.rev ?? 0, updatedAt: new Date().toISOString() });
    saver.save(tour.id, { status, currentStep: index, tourVersion: tour.version, ...(restart ? { restart: true } : {}) });
  }, [saver, remember]);

  // --- signing out (or another person signing in) leaves nothing of the previous person behind ---
  // Compared against the previous user, not run as an effect clean-up: a clean-up also runs when React
  // re-mounts the component for no reason (StrictMode, a layout change), which is not a sign-out.
  const previousUser = useRef(userId);
  useEffect(() => {
    const previous = previousUser.current;
    previousUser.current = userId;
    if (!previous || previous === userId) return;
    saver?.clear();
    clearCache(previous);
    activeMarker.clear();
    handled.current = new Set();
    setUi(IDLE);
    setResolved(null);
  }, [userId, saver]);

  // --- opening, moving and closing ---
  const open = useCallback((tour, index, { restart = false } = {}) => {
    opener.current = document.activeElement;
    direction.current = 'forward';
    activeMarker.set(userId, tour.id);
    setLastTourId(tour.id);
    setResolved(null);
    setUi({ phase: 'running', tourId: tour.id, index, offer: null });
    if (restart) saveProgress(tour, 'in_progress', index, { restart: true });
  }, [userId, saveProgress]);

  const close = useCallback((phase = 'idle') => {
    activeMarker.clear();
    navigating.current = false;
    setResolved(null);
    setUi(phase === 'complete' ? { ...ui, phase: 'complete' } : IDLE);
    const node = opener.current;
    if (node?.isConnected) setTimeout(() => node.focus?.({ preventScroll: true }), 0);
  }, [ui]);

  const tour = ui.tourId ? tourById(ui.tourId) : null;

  const go = useCallback((index, dir) => {
    direction.current = dir;
    setUi((current) => {
      const t = tourById(current.tourId);
      if (!t) return current;
      if (index >= t.steps.length) return { ...current, phase: 'finishing' };
      return { ...current, index: Math.max(0, index) };
    });
  }, []);

  const finish = useCallback(() => {
    if (!tour) return;
    saveProgress(tour, 'completed', tour.steps.length - 1);
    activeMarker.clear();
    setResolved(null);
    setUi({ phase: 'complete', tourId: tour.id, index: tour.steps.length - 1, offer: null });
  }, [tour, saveProgress]);

  const leave = useCallback(() => {
    if (tour) saveProgress(tour, 'skipped', ui.index);
    close();
  }, [tour, ui.index, saveProgress, close]);

  useEffect(() => { if (ui.phase === 'finishing') finish(); }, [ui.phase, finish]);

  // --- showing one step: go to its page, wait for its target, bring it into view ---
  useEffect(() => {
    if (ui.phase !== 'running' || !tour) return undefined;
    const step = tour.steps[ui.index];
    const controller = new AbortController();
    const { signal } = controller;
    expectedPath.current = null;
    setResolved(null);

    (async () => {
      let travelled = false;
      if (step.route && !samePath(pathRef.current, step.route)) {
        travelled = true;
        navigating.current = true;
        navigate(step.route);
      }
      const targets = targetsOf(step);
      let found = null;
      if (targets.length) {
        // A new page may take a while to load its data; a step on the page we are already on is simply there or not.
        found = await waitForTarget(targets, { signal, timeout: travelled ? 5000 : 1500 });
        if (signal.aborted) return;
        if (!found) {
          // Never leave anyone stuck on a step that cannot be shown: move on in the direction they were going.
          navigating.current = false;
          go(direction.current === 'back' && ui.index > 0 ? ui.index - 1 : ui.index + 1, direction.current === 'back' && ui.index > 0 ? 'back' : 'forward');
          return;
        }
        const compact = window.matchMedia?.('(max-width: 639px)').matches;
        await bringIntoView(found.element, { insetBottom: compact ? SHEET_INSET : 24, smooth: !reducedMotion(), signal });
        if (signal.aborted) return;
      }
      navigating.current = false;
      expectedPath.current = window.location.pathname;
      setResolved(found ? { element: found.element, index: found.index } : { element: null, index: -1 });
      saveProgress(tour, 'in_progress', ui.index);
    })();
    return () => controller.abort();
    // saveProgress and go are stable; the step identity is what restarts this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.phase, ui.tourId, ui.index]);

  // Someone used Back or a link while a step was open: pause the tour (progress is kept) rather than fight them.
  useEffect(() => {
    if (ui.phase === 'running' && !navigating.current && expectedPath.current && !samePath(pathname, expectedPath.current)) {
      activeMarker.clear();
      setResolved(null);
      setUi(IDLE);
    }
  }, [pathname, ui.phase]);

  // --- the automatic welcome, once per sign-in, only after the dashboard has drawn itself ---
  useEffect(() => {
    if (!userId || !query.isSuccess || ui.phase !== 'idle') return undefined;
    const auto = TOURS.find((item) => item.autoStart && item.startRoute && samePath(pathname, item.startRoute));
    if (!auto || handled.current.has(auto.id)) return undefined;
    const record = records[auto.id];
    if (finished(record)) { handled.current.add(auto.id); return undefined; }
    const controller = new AbortController();
    (async () => {
      const ready = await waitForTarget([{ selector: auto.readySelector }], { signal: controller.signal, timeout: 10000 });
      if (!ready || controller.signal.aborted) return;
      // Let the page's own entrance animation finish so the first spotlight lands on a settled layout.
      await new Promise((resolve) => setTimeout(resolve, reducedMotion() ? 0 : 350));
      if (controller.signal.aborted) return;
      handled.current.add(auto.id);
      const saved = recordsRef.current[auto.id];
      if (!saved) { setUi({ phase: 'welcome', tourId: auto.id, index: 0, offer: { resume: false } }); return; }
      const sameVersion = saved.tourVersion === auto.version;
      const index = sameVersion ? Math.min(saved.currentStep, auto.steps.length - 1) : 0;
      if (activeMarker.get(userId) === auto.id && sameVersion) { open(auto, index); return; }
      setUi({ phase: 'welcome', tourId: auto.id, index, offer: { resume: sameVersion && index > 0, restart: !sameVersion } });
    })();
    return () => controller.abort();
  }, [userId, query.isSuccess, ui.phase, pathname, records, open]);

  // --- what the Help menu and the welcome dialog call ---
  const start = useCallback((tourId, { fresh = false } = {}) => {
    const target = tourById(tourId);
    if (!target || !userId) return;
    const record = recordsRef.current[target.id];
    const resumable = !fresh && record && record.tourVersion === target.version && record.status !== 'completed' && record.currentStep > 0;
    const first = target.steps[0];
    const begin = () => open(target, resumable ? Math.min(record.currentStep, target.steps.length - 1) : 0, { restart: !resumable && Boolean(record) });
    // Going to the tour's first page would drop unsaved edits: ask first.
    if (first.route && !samePath(pathRef.current, first.route) && guard(null, begin)) return;
    begin();
  }, [userId, open, guard]);

  const welcomeAccepted = () => {
    const target = tour;
    if (!target) return;
    const fresh = !ui.offer?.resume;
    setUi(IDLE);
    start(target.id, { fresh });
    if (!recordsRef.current[target.id] && fresh) saveProgress(target, 'in_progress', 0);
  };
  const welcomeDeclined = () => {
    if (tour) saveProgress(tour, 'skipped', ui.offer?.resume ? ui.index : 0);
    setUi(IDLE);
  };

  const value = useMemo(() => ({
    enabled: Boolean(userId),
    tours: toursForPath(pathname),
    active: ui.phase === 'running' ? ui.tourId : null,
    start: (id) => start(id),
    restart: (id) => start(id, { fresh: true }),
    statusOf: (id) => recordsRef.current[id] ?? null,
    recordsVersion: records
  }), [userId, pathname, ui.phase, ui.tourId, start, records]);

  const welcomeTour = ui.phase === 'welcome' ? tour : null;
  const shownTour = ui.phase === 'complete' ? tourById(ui.tourId) : null;
  void lastTourId;

  return (
    <TourContext.Provider value={value}>
      {children}
      {userId ? (
        <>
          <WelcomeDialog
            open={Boolean(welcomeTour)}
            resume={Boolean(ui.offer?.resume)}
            tourTitle={welcomeTour?.title ?? tour?.title ?? 'welcome tour'}
            stepNumber={ui.index + 1}
            total={(welcomeTour ?? tour)?.steps.length ?? 0}
            onStart={welcomeAccepted}
            onDecline={welcomeDeclined}
          />
          <CompletionDialog open={Boolean(shownTour)} onClose={() => setUi(IDLE)} />
          {ui.phase === 'running' && !resolved ? <TourPending /> : null}
          {ui.phase === 'running' && tour && resolved ? (
            <TourOverlay
              tour={tour} index={ui.index} resolved={resolved}
              onBack={() => go(ui.index - 1, 'back')}
              onNext={() => (ui.index === tour.steps.length - 1 ? finish() : go(ui.index + 1, 'forward'))}
              onSkip={leave} onClose={leave}
              onLost={() => go(direction.current === 'back' ? ui.index - 1 : ui.index + 1, direction.current)}
            />
          ) : null}
        </>
      ) : null}
    </TourContext.Provider>
  );
}
