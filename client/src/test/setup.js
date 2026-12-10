// Test environment for the motion layer.
// jsdom has no animation engine, no matchMedia and no IntersectionObserver, so:
//  - Framer Motion is told to finish every animation immediately;
//  - the two browser APIs it probes get inert stand-ins.
import { MotionGlobalConfig } from 'framer-motion';
import { configure } from '@testing-library/react';

// The full suite runs many files in parallel; the 1 s default for findBy*/waitFor is too tight on a busy machine.
configure({ asyncUtilTimeout: 4000 });

MotionGlobalConfig.skipAnimations = true;

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false
    });
  }
  if (!window.IntersectionObserver) {
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() { return []; }
    };
  }
  if (typeof window.localStorage?.getItem !== 'function' || typeof window.localStorage?.setItem !== 'function') {
    const store = new Map();
    const memoryStorage = {
      get length() { return store.size; },
      clear: () => store.clear(),
      getItem: (key) => (store.has(String(key)) ? store.get(String(key)) : null),
      key: (index) => Array.from(store.keys())[index] ?? null,
      removeItem: (key) => { store.delete(String(key)); },
      setItem: (key, value) => { store.set(String(key), String(value)); }
    };
    Object.defineProperty(window, 'localStorage', { configurable: true, value: memoryStorage });
  }
}
