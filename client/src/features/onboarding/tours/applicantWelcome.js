// The first-login tour. Every step points at something that exists in the app today.
// To add a step, add an object here: no engine code changes. Bump `version` when steps change in a way
// that people who already finished should see again (leave it alone for typo fixes).
//
// step.route      go to this page first (omit to stay where the person is)
// step.target     a CSS selector, or a list tried in order; the first one that is visible on this screen wins
//                 (the top bar is a menu button on small screens, so those steps list both)
// step.optional   skip quietly when the target is not on the page (e.g. no "Do this next" card yet)
// target entries can also be { selector, body } to word the step differently for that target.

export const applicantWelcome = Object.freeze({
  id: 'applicant-welcome',
  version: 1,
  title: 'Welcome tour',
  description: 'A two-minute look at where everything is.',
  autoStart: true,
  startRoute: '/dashboard',
  /** The dashboard has drawn its content once this is on screen (it only appears after the data has loaded). */
  readySelector: '[data-tour="applications"]',
  steps: Object.freeze([
    {
      id: 'home',
      route: '/dashboard',
      target: '[data-tour="dash-header"]',
      title: 'This is your home page',
      body: 'You land here every time you sign in. It shows your applications and the one thing to do next.'
    },
    {
      id: 'navigation',
      route: '/dashboard',
      target: [
        '[data-tour="nav"]',
        { selector: '[data-tour="menu-button"]', body: 'Tap Menu to open Home, My applications and Schemes. The same links are in every page.' }
      ],
      title: 'Move around the site',
      body: 'Home, My applications and Schemes are always one click away, whichever page you are on.'
    },
    {
      id: 'next-action',
      route: '/dashboard',
      optional: true,
      target: '[data-tour="next-action"]',
      title: 'Your next step',
      body: 'This card tells you what to do next: finish your profile, fix something an officer asked about, or carry on with a draft.'
    },
    {
      id: 'applications',
      route: '/dashboard',
      target: '[data-tour="applications"]',
      title: 'Your applications',
      body: 'Every application you start is listed here with its status. A draft is private until you submit it.'
    },
    {
      id: 'schemes',
      route: '/schemes',
      // If the list is empty or still loading, point at the page itself rather than skip the step.
      target: ['[data-tour="scheme-list"]', '[data-tour="schemes-page"]'],
      title: 'Choose a scheme',
      body: 'Each card shows who can apply and which documents you will need. Pick one to check your eligibility and start an application.'
    },
    {
      id: 'profile',
      route: '/account',
      target: '[data-tour="profile-progress"]',
      title: 'Fill in your profile once',
      body: 'Every application starts from your profile. Sections save one at a time, so you can stop and come back.'
    },
    {
      id: 'help',
      route: '/account',
      target: [
        '[data-tour="help-menu"]',
        { selector: '[data-tour="menu-button"]', body: 'Open Menu, then choose “Take a tour” to see this tour again or to resume it.' }
      ],
      title: 'Take this tour again any time',
      body: 'The Help menu has this tour and, on some pages, a short tour of that page.'
    }
  ])
});
