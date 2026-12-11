// Finding the thing a step points at. Pages draw their content as data arrives, so a step waits for its target.

/** True when the element takes up room on screen (not display:none, not zero-sized). */
export function isShown(element) {
  if (!element?.isConnected) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(element);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

/** The first target (in the order given) that is on screen now: { element, index } or null. */
export function findTarget(targets) {
  for (let index = 0; index < targets.length; index += 1) {
    let element = null;
    try { element = document.querySelector(targets[index].selector); } catch { /* a bad selector is a missing target */ }
    if (isShown(element)) return { element, index };
  }
  return null;
}

/**
 * Resolves when one of `targets` is on screen, or with null after `timeout` ms or when `signal` aborts.
 * Watches the page for changes and also polls, because a hidden-to-shown change is not always a DOM mutation.
 */
export function waitForTarget(targets, { timeout = 4000, signal } = {}) {
  return new Promise((resolve) => {
    const done = (value) => { observer.disconnect(); clearInterval(poll); clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(value); };
    const check = () => { const found = findTarget(targets); if (found) done(found); };
    const onAbort = () => done(null);
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const poll = setInterval(check, 150);
    const timer = setTimeout(() => done(null), timeout);
    if (signal?.aborted) { done(null); return; }
    signal?.addEventListener('abort', onAbort);
    check();
  });
}

/** Resolves on the next animation frame, or straight away if the tab is hidden (frames do not run there). */
const frame = () => new Promise((resolve) => { if (document.hidden) resolve(); else requestAnimationFrame(() => resolve()); });

/**
 * Scrolls the element into the comfortable part of the screen and waits until it stops moving.
 * `insets` keep it clear of what covers the screen edges (the bottom sheet on a phone).
 */
export async function bringIntoView(element, { insetTop = 24, insetBottom = 24, smooth = true, signal } = {}) {
  const rect = element.getBoundingClientRect();
  const height = window.innerHeight;
  const room = height - insetTop - insetBottom;
  let delta = 0;
  if (rect.height > room || rect.top < insetTop) delta = rect.top - insetTop;
  else if (rect.bottom > height - insetBottom) delta = rect.bottom - (height - insetBottom);
  if (Math.abs(delta) < 1) return;
  window.scrollBy({ top: delta, behavior: smooth ? 'smooth' : 'auto' });
  // Smooth scrolling has no "finished" event: wait until the position holds still for a few frames.
  let last = Number.NaN;
  let still = 0;
  for (let frames = 0; frames < 90 && still < 4 && !signal?.aborted; frames += 1) {
    await frame();
    const now = element.getBoundingClientRect().top;
    still = now === last ? still + 1 : 0;
    last = now;
  }
}
