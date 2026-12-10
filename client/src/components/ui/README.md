# TribalScholar AI design system

**Audience:** anyone building or restyling a screen in `client/`.
**Direction (v2):** "refined public service with purposeful motion": calm, clear, honest; clarity before decoration, and motion only where it explains a change. Patterns follow the GOV.UK Design System; the visual style is our own.

- **Tokens** live in [`src/index.css`](../../index.css) as Tailwind v4 `@theme` variables. Each token is a utility (`bg-primary`, `text-ink-muted`) and a CSS variable (`var(--color-primary)`).
- **Components** live in this folder. Import them from `components/ui` (the `index.js` barrel).
- There is no second styling system. Use Tailwind utilities with these tokens. Hand-written CSS is reserved for cases Tailwind cannot express.
- Tailwind's default palette (`gray-*`, `blue-*`, `slate-*`) is still available, so screens that have not been redesigned yet keep working. **New or redesigned UI uses only the tokens below.**

## 1. Tokens

### Colour

All text pairs below meet WCAG 2.2 AA (4.5:1). Control edges meet 3:1. The ratios were measured.

| Token | Value | Use |
|---|---|---|
| `page` | `#FAFAF7` | App background |
| `surface` | `#FFFFFF` | Panels, forms, tables, dialogs |
| `surface-muted` | `#F1F2EE` | Table headers, panel footers, disabled controls, skeletons |
| `ink` | `#1B2420` | Body text (15.2:1 on `page`) |
| `ink-muted` | `#4F5B55` | Hints, metadata, secondary text (≥ 6.3:1 on every surface) |
| `ink-disabled` | `#6B746F` | Disabled text only |
| `line` | `#E3E6E2` | Panel borders and dividers (decorative) |
| `line-strong` | `#7C8681` | Form control edges (≥ 3.3:1 on every surface) |
| `primary` | `#1E5B47` | Primary buttons, links, current item (7.6:1 on `page`; white on it 7.9:1) |
| `primary-hover` | `#154335` | Hover / pressed |
| `primary-subtle` | `#E6F0EC` | Selected row, current nav item (`primary` text on it 6.8:1) |
| `secondary` / `secondary-hover` | `#FFFFFF` / `#F1F2EE` | Secondary (neutral, outlined) buttons |
| `success` · `-ink` · `-subtle` · `-line` | `#2F7D32` · `#25632A` · `#E9F4EA` · `#B8D8BA` | Met, verified, approved |
| `warning` · … | `#9A5B00` · `#7A4800` · `#FDF3E1` · `#ECC98A` | **Only** "action needed from you" |
| `error` · `-hover` · `-ink` · `-subtle` · `-line` | `#B3261E` · `#8E1E18` · `#9C2019` · `#FCECEA` · `#EEB4AE` | Errors, not met, rejected, danger buttons |
| `info` · … | `#1F5A96` · `#1F5A96` · `#E8F0F8` · `#B3CBE6` | In progress, neutral notices |
| `neutral-ink` · `-subtle` · `-line` | `#3A4540` · `#EEF0EC` · `#D3D8D3` | Draft, not started, unknown kinds |
| `focus` | `#1B2420` | Focus ring |

**Rules**
- There is **one accent**: there is no separate "secondary brand" or "accent" hue. Secondary actions are neutral (ink on white with a `line-strong` border). The quieter accent surface is `primary-subtle`.
- **Primary never signals status.** Primary green and success green are close (1.55:1 between them), so status always uses a `Tag` with an icon and a word.
- **Amber (`warning`) means "you need to act".** Use it for nothing else.
- **Never use colour alone.** Always pair it with an icon and text.
- On a tinted background, text stays `ink`. Do not put grey text on a coloured background.
- No gradients, glows or tinted hero backgrounds.

### Typography

| Token | Value |
|---|---|
| `font-sans` | IBM Plex Sans 400 / 500 / 600, self-hosted via `@fontsource` (loaded in `main.jsx`). Plex Sans Devanagari is the planned pairing for translation. |
| `font-mono` | IBM Plex Mono 400, for reference numbers only (application, document and request ids) |

| Role | Classes | Size / line height |
|---|---|---|
| Page title (h1, one per page) | `text-2xl md:text-3xl font-semibold` | 24 → 30px / 32 → 36px |
| Section title (h2) | `text-xl font-semibold` | 20 / 28 |
| Card title inside a list or grid (scheme, landing) | `text-lg font-semibold` | 18 / 28 |
| AI / check panel header | `text-base font-semibold` with a 16px primary icon | 16 / 24 |
| Body (applicant) | `text-base` | 16 / 24 |
| Body (officer, dense UI), labels, hints, table text | `text-sm` | 14 / 20 |
| Label | `text-sm font-medium` | 14 / 20 |
| Helper text | `text-sm text-ink-muted` | 14 / 20 |
| Error text | `text-sm font-medium text-error-ink` + icon | 14 / 20 |

- **Weights:** 400 for body text, 500 for labels and buttons, 600 for headings. Only these weights are loaded. `font-bold` resolves to 600.
- **Minimum size is 14px (`text-sm`).** Do not use `text-xs` in new UI.
- **Letter spacing** stays at the default. No negative tracking, and no all-caps letter-spaced "kicker" labels.
- Use sentence case everywhere.
- Keep reading text within `max-w-reading`, about 70 characters per line.
- Numbers in tables and counts use `tabular-nums`; this is automatic inside `<table>`.

### Spacing (4px base: Tailwind `--spacing: 0.25rem`)

| Context | Value |
|---|---|
| Page container padding | `px-4 md:px-6 lg:px-8`, `py-8` (set once, in the layout, not on each page) |
| Between page sections | `space-y-8` (32px); between related blocks `space-y-6` (24px) |
| Panel padding | `px-5 py-4` (header and body); footer `px-5 py-3` |
| Form: between fields | `space-y-5` (20px); label → hint → error → control `space-y-1.5` (6px) |
| Form groups (fieldsets) | `space-y-8` between groups |
| Navigation | bar height 64px (`h-16`), items `gap-6` |
| Tables | cells `px-4 py-3`; header `py-2.5`; dense officer tables may use `py-2` |
| Inline groups (buttons, tags) | `gap-2` to `gap-3` |

### Layout widths and breakpoints

| Token | Value | Use |
|---|---|---|
| `max-w-reading` | 720px | Forms and reading text |
| `max-w-page` | 1120px | Applicant pages |
| `max-w-wide` | 1440px | Officer work screens (two-pane review) |

Breakpoints are Tailwind's defaults. The design is desktop-first: it is designed at `xl` (1280) and adapted at `lg` (1024) and `md` (768). Every page must still reflow to 320px wide (WCAG 1.4.10).

### Radius, borders, elevation (v2)

| Token | Use |
|---|---|
| `rounded-sm` (4px) | Tags |
| `rounded-lg` (8px) | Buttons, inputs, selects, file choosers, nested lists inside a card |
| `rounded-[10px]` | Alerts |
| `rounded-xl` (12px) | Panels, cards, tiles, tables, dialogs, menus |
| `rounded-2xl` (16px) | The landing hero, the trust band, the sign-in split card |
| `border border-line` | Panels and dividers |
| `border border-line-strong` | Form controls |
| `border-line-hover` | A raised card on hover |

Elevation has three levels:

| Level | Token | Use |
|---|---|---|
| E0 | none | Forms, tables, evidence: border only |
| E1 | `shadow-raised` | Summary and link cards (stat tiles, scheme cards, application cards). On hover, a card that is a link lifts 2px and takes `shadow-overlay`. |
| E2 | `shadow-overlay` | Menus and dialogs, and the hero preview cards |

`shadow-primary` is the soft green glow under a hovered primary button. Never nest a panel inside a panel.

Brand depth tokens: `deep` (#0f3d2f) with `deep-ink` (#cfe3da, 8.9:1 on deep) for the sign-in panel and the trust band; `wash` (#eef5f1) for the hero gradient and onboarding steps; `track` (#cfe0d7) for connector lines and progress tracks.

### Focus and motion (v2)

- **Focus:** every interactive element gets a 3px `focus` (ink) outline with a 2px offset, set globally in `index.css`. This ring has 15:1 contrast on the page, and it stays visible on green buttons because the offset gap shows the page colour.
- **Library:** Framer Motion (`framer-motion`). The app is wrapped in `<MotionConfig reducedMotion="user">` (`App.jsx`). Shared values live in `src/lib/motion.js`; entrance helpers in `src/components/motion/` (`Reveal`, `Stagger`/`StaggerItem`, `CountUp`, `Collapse`, `RingOnce`).
- **Language:** easing `[0.2, 0, 0, 1]`; durations 100 / 150 / 220 / 320 ms (instant / fast / base / slow); a spring (stiffness 380, damping 32) only for markers and the sliding underline; list stagger 50 ms, capped at 8 items. Animate only `opacity` and `transform` (plus height for disclosures). Animate **from** an offset **to** the natural style, so the resting state is the real state.
- **What moves:** pages fade up 8px on route change (enter only); lists and cards stagger in; the journey tracker draws its segments; stat tiles count up once; a tile or field that needs the reader rings once (amber); alerts open by height (`Collapse`); the header underline and the task-list current bar slide (`layoutId`); dialogs fade and rise; disclosures fade in.
- **Loops:** exactly one, the skeleton shimmer (`.skeleton`), which only runs while content loads. No other looping decoration, no bounce.
- **Press feedback:** buttons scale to 0.98 for 100 ms through CSS (`active:scale-[0.98]`), so it also works on a router `<Link>` styled as a button.
- **Reduced motion:** `prefers-reduced-motion` drops transforms and the shimmer (set globally in `index.css`, and by `MotionConfig`). Meaning is never carried by motion alone.
- **Tests:** `src/test/setup.js` sets `MotionGlobalConfig.skipAnimations` and stubs `matchMedia` and `IntersectionObserver`. `CountUp` keeps the final number in the DOM, so tests read real values.

### Rules relaxed in v2 (v1 said otherwise)
1. A gradient is allowed on the landing hero only (`wash` to `page`).
2. Panels may be raised (E1) when they summarise or link somewhere; forms, tables and evidence stay flat.
3. One looping animation is allowed: the loading shimmer.

## 2. Components

| Component | File | Notes |
|---|---|---|
| `Button` | `Button.jsx` | Variants `primary` (one per view), `secondary`, `danger` (irreversible negative actions only), `tertiary` (looks like a link). Sizes `sm` 32px (dense officer UI), `md` 40px, `lg` 44px (applicant primary actions). Defaults to `type="button"`. Busy state is a label change ("Saving…"). When disabled, show the reason next to the button. |
| `buttonStyles()` | `styles.js` | The same look for a router `<Link>` that should read as a button. |
| `linkStyles` | `styles.js` | Inline text links: primary colour, underlined, thicker underline on hover. |
| `Field` + `Input` / `Select` / `Textarea` | `Field.jsx` | Label → hint → error → control (GOV.UK order). `Field` wires `id`, `aria-describedby` and `aria-invalid` into the control. Mark optional fields with `optional`; do not use asterisks. `Input` takes a `prefix` or `suffix` (₹, %); the label must also name the unit. Controls are 44px tall and use 16px text (which prevents mobile zoom). |
| `Tag` | `Tag.jsx` | The single status indicator. Tones `neutral`, `info`, `success`, `warning`, `error`; icon plus text; 4px radius so it never looks like a button. |
| `Alert` | `Alert.jsx` | Tone icon, title, body, actions. Errors get `role="alert"`; other tones have no role unless you pass one (for example `role="status"` for "Saved"). Show one alert per message; never stack three. |
| `Panel` | `Panel.jsx` | The card. `variant="flat"` (default) or `"raised"`. Optional header (title, description, actions) and footer. |
| `StatTile` | `StatTile.jsx` | A summary figure inside a `<dl>`: label as `<dt>`, count-up number as `<dd>`. `flagged` means the reader has to act: amber tile, 4px bar, ring once; the label still says so in words. |
| `StatusMix` | `StatusMix.jsx` | A decorative stacked bar of a scheme's status split. Always paired with the table that carries the same numbers. |
| `ProgressBar` | `ProgressBar.jsx` | `role="progressbar"` with a label; the fill grows from the left. |
| `ChoiceCard` | `ChoiceCard.jsx` | A real radio drawn as a card (green ring and check when chosen). Available for the first screen that needs a choice of one. |
| `Table`, `Th`, `Td` | `Table.jsx` | Caption required (`hideCaption` to keep it for screen readers only). Muted header row, ruled rows, no zebra stripes, scrolls horizontally on narrow screens. `numeric` right-aligns figures. |
| `Dialog` | `Dialog.jsx` | Native `<dialog>`, controlled by `open` and `onClose`. Escape closes; clicking the backdrop does not. Focus moves to the dialog, then returns to the opener on close. For irreversible confirmations and short forms. |
| `PageHeader`, `BackLink` | `PageHeader.jsx` | One `<h1>` per page, plus status tag, description, metadata and actions. `BackLink` replaces breadcrumbs, because the hierarchy is one level deep. |
| `LoadingState`, `ErrorState`, `EmptyState` | `StateViews.jsx` | Skeleton with a screen-reader label; error alert with message, reference id and **Try again**; empty state with an explanation and the next step. (`features/schemes/components/StateViews.jsx` re-exports these.) |

### Built on the shared components (existing APIs unchanged)
- `features/applications/components/StatusBadge.jsx` → `Tag` with one icon per status.
- `features/schemes/components/OutcomeBadge.jsx` → `Tag` (Met / Not met / Not checked).
- `features/ai/components/StatusPill.jsx` (`StatusPill`, `OutcomePill`, `PriorityPill`, `FlagPill`) → `Tag`. The UNKNOWN outcome now reads "Not checked" everywhere (previously "Not determined" in the AI panels).

### Built with the app shell and screens
- **Top navigation bar and account menu** (`components/AppHeader.jsx`). The menu is a disclosure button with a list of links, not an ARIA `menu`. The active link has a sliding underline; the account chip has an initials avatar.
- **Task list, journey tracker and error summary** (`TaskList.jsx`, `JourneyTracker.jsx`, `ErrorSummary.jsx`).
- **Not planned:** sidebar (we chose a top bar), breadcrumbs (`BackLink` instead), tooltips (none exist; put help text in the page instead), checkboxes (no current form uses them; add a `Field`-compatible version when one does).

## 3. How to use tokens

- **Use the semantic tokens:** `bg-surface`, `text-ink-muted`, `border-line`, `text-primary`. Do not use raw palette colours (`gray-600`, `blue-700`) or hex values in JSX.
- **Status:** always use `Tag` or `Alert` with a tone. Never hand-pick `bg-amber-50`.
- **Repeated class strings** belong in a component or in `styles.js`. Do not copy them between files.
- **Icons:** Lucide (`lucide-react`), sized by the parent component (`[&_svg]:size-4`), always with `aria-hidden="true"` next to visible text. Icons are inline SVG, never `<img>` (some panel tests forbid `<img>`).
