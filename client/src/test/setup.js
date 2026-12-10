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
}
