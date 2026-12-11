// A short tour of one application's page. It is started from Help while that page is open, so its steps
// do not name a route. Steps for parts that are not on the page (a sent application has no step tabs) are skipped.

export const applicationPrep = Object.freeze({
  id: 'application-prep',
  version: 1,
  title: 'Tour of this application',
  description: 'Status, steps and where your documents go.',
  autoStart: false,
  /** Where this tour can be started from. */
  appliesTo: (pathname) => /^\/applications\/[^/]+\/?$/.test(pathname) && !pathname.endsWith('/new'),
  steps: Object.freeze([
    {
      id: 'status',
      target: '[data-tour="app-header"]',
      title: 'Which application this is',
      body: 'The scheme, its status and the closing date are at the top. The status changes as officers work on it.'
    },
    {
      id: 'journey',
      optional: true,
      target: '[data-tour="journey"]',
      title: 'Where it is on its way',
      body: 'This shows the stages from draft to decision, and which one yours is at now.'
    },
    {
      id: 'steps',
      optional: true,
      target: '[data-tour="step-tabs"]',
      title: 'Work through it in steps',
      body: 'Details, Documents, then Review and submit. The line under each step says how much you have done. Your edits stay as a draft until you submit.'
    },
    {
      id: 'content',
      optional: true,
      target: '[data-tour="step-content"]',
      title: 'Fill in this step',
      body: 'Save as you go. On the Documents step you upload each file the scheme asks for, up to 5 MB each, and can replace one later.'
    }
  ])
});
