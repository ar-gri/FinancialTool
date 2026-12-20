# FinancialTool (Kakeibo)

Angular app in `src/app`. The mobile app (`mobile/`, Capacitor) wraps the same Angular build
(`webDir: ../dist/financial-tool/browser`), so **UI rules here apply to desktop and mobile alike**.

## UI component rule (agents: follow this every time)

The project uses **only its own `app-*` components**, like an internal library. No third-party UI library, no ad-hoc raw markup for things a component should own.

Every time UI is needed:
1. **Check** the inventory below and `src/app/ui/` for a matching component.
2. If one matches, or matches with a few tweaks (new input, variant, slot): **adjust it and use it**. Keep every existing usage working.
3. Otherwise **create a new `app-*` component** (prefer `src/app/ui/`), add it to the inventory below, and use it.
4. Never hand-roll a button, field, dialog, card, progress bar, tab bar, toggle etc. in a feature template when a component exists or should exist.
5. When you touch a template, migrate any raw equivalent in it to the component.

**Enforced:** `npm run lint` (`scripts/check-raw-ui.mjs`, also run in CI) fails on a raw `<button>` (without `appButton`),
`<input>`, `<select>`, `<textarea>` or `role="dialog"` outside `src/app/ui/`. Allowed exceptions live in the `ALLOWED`
list of that script, each with a reason (lock screen).

## Code style (agents: follow this every time)

Write code so humans can read it easily: clean, simple, easy to understand.

- Every Angular component has **separate files**: `name.ts`, `name.html` and `name.css`. No inline `template:` or `styles:` (the project uses plain `.css`, keep it consistent unless the project switches to `.scss`).
- Small components and functions, clear names, no clever tricks.
- Comment the "why", not the "what".
- Some existing components still use inline templates (for example `pull-refresh.ts`). Split them into separate files when you touch them.

## Existing shared components (`src/app/ui/` unless noted)

| Component | Purpose | Used in |
|---|---|---|
| `app-field` | label + text/search/number/password/color/select/textarea + hint/error; `variant="bare"` for controls inside another layout; look set with `--field-*` custom properties | 21 files, 61 uses |
| `app-icon` | SVG icons | 12 files, 29 uses |
| `button[appButton]` (`ui/button`) | every button; `variant` = primary/ghost/danger/link/chip/icon/step, none = unstyled (feature owns the look: cards, cells, tabs); `type` defaults to `button` | all templates |
| `app-card` | card surface with optional `[cardHeader]` slot and `padding` variants compact/default/roomy | 10 files (celebration panel and wardrobe item buttons stay raw) |
| `app-empty-state` | empty list placeholder | 9 files |
| `app-skeleton` | loading placeholder | 4 files |
| `app-dialog` | modal shell: backdrop, focus trap, Esc, swipe-down close, `role="dialog"` for back navigation; variants center/sheet/adaptive/fullscreen, `modal` off for popovers | 13 files, 16 uses |
| `app-confirm-dialog` | yes/no question on `app-dialog`: title, message, confirm/cancel labels, `danger`; outputs `confirmed`/`cancelled` | transactions delete, reset (first step) |
| `app-date-picker` | date input popup | 4 files |
| `app-month-picker` | month popup | 1 file |
| `app-pull-refresh` | pull-to-refresh | 1 file |
| `app-undo-snackbar` | undo toast | 1 file |
| `app-progress-bar` | progress bar: `value`/`max`, `label` (empty = decorative, `aria-hidden`), `tone` accent/positive/warning/over, `bordered`, `fillTestId`; height via `--progress-height`, fill colour override via `--progress-fill` | boss, goals, budgets, quests, wardrobe, overview, month-strip (annual's `.bar` is a chart column, not a progress bar) |
| `app-checkbox`, `app-radio`, `app-toggle` | label + real native `input` (checkbox / radio / `role="switch"` checkbox) with projected label text; inputs `checked`, `disabled`, `testId`, `ariaLabel`, `name`; output `changed` (new boolean, radio emits when selected); layout via `--choice-*` custom properties | 9 files: 10 checkbox, 4 radio, 5 toggle uses |
| `ul[appList]` + `li[appListRow]` (`ui/list`, `ui/list-row`) | every `<ul>` list; attribute components, so the element stays a real `ul`/`li` and keeps `data-testid`/`aria-label`; list `variant` = plain/boxed/bulleted, gap via `--list-gap`; row `variant` = plain/card/divided, gap via `--row-gap`; row slots `rowLeading`, `rowContent`, `rowTrailing`, `rowActions` (`<ol>` in rules stays raw) | 13 files |
| `app-notice` | inline banner: variant info/warning/error, layout toast/inline/sheet/plain, optional close button and spinner, `[noticeActions]` slot; not a dialog, owners wrap it in `app-dialog` when they need a modal | 5 files |
| `app-stat` | label + value (projected) with optional router `link`, `negative` colour, `[statTrend]` slot; size via `--stat-value-size` | overview, annual |
| `app-tabs` | tab row (`role=tablist`/`tab`), arrow keys/Home/End with roving tabindex; inputs `tabs` (`{id,label,testId}`), `selected` (two-way), `idPrefix`, `panelId`; the owner renders the `tabpanel`. The bottom nav stays `<nav>` links (page navigation, not ARIA tabs) | 1 file (budget-options-dialog) |
| `app-stepper` | prev/next buttons around projected content (month, year, page); `prevLabel`/`nextLabel` (aria), `prevText`/`nextText` (pill look with text), `prevDisabled`/`nextDisabled`, `prevTestId`/`nextTestId`; outputs `prev`/`next`; host is `display: contents` | app header, month-picker, transactions pager |
| `app-tag` | state pill: `tone` neutral/success/warning/danger, projected text; place it from the view's CSS | goals, recurring, budgets, wardrobe |
| `app-file-picker` | "choose file" label + hidden native `input[type=file]`; inputs `accept`, `multiple`, `variant` primary/link, `testId`; projected label text; output `changed` (`File[]`, not emitted on cancel) | import, transfer, add-expense-dialog |
| `app-page-header` | `<header>` of a page, card or section: `heading` (+ `level` 1-3, `headingTestId`), `subtitle`, slots `[headerLeading]`, default content, `[headerActions]`; the view lays out the host (set `display` on its class), heading look via `--page-header-*` properties | app shell, annual, budgets, goals, overview |
| `app-line-chart` | line chart of up to two series over a shared x axis: inputs `series` (`{id,label,values,dashed?}`, `null` = gap), `labels`, `ariaLabel`, `valueFormat`; y axis from 0, legend, end labels, crosshair + tooltip by pointer and arrow keys, hidden data table; colours from `--chart-series-1/2`, `--chart-grid` in `styles.css` (light + dark) | overview forecast |
| `app-reflection-history` (`reflection/`) | dialog on `app-dialog`: finished month reflections, newest first, with mood tag, saved amount, goal and quiz result | More menu > Past reflections |
| `app-sync-indicator` | sync status | 1 file |
| `[appAnimatedMoney]` + `money` pipe (`data/`) | money display, see "Money display rule" below | pipe in every money template; animated on overview |
| `formatEuros` (`budgets/parse-euros.ts`) | cents -> text for an **edit field** (inverse of `parseEuros`) | budgets, recurring, transactions, add-expense |
| `app-mochi` (`mascot/`) | mascot | 6 files |
| `app-month-strip` (`overview/`), `app-category-tab` (`budgets/`), `app-keyword-editor` (`categories/`) | feature widgets, reusable | 1 file each |
| Notices: `app-save-error-notice`, `app-update-notice`, `app-comdirect-notice`, `app-rule-offer`, `app-rule-apply` | banner/offer UIs | done, built on `app-notice` |
| Dialogs: `app-add-expense-dialog`, `app-budget-options-dialog`, `app-orphan-keywords-dialog`, `app-lock-settings`, `app-reset-control`, `app-celebration`, `app-reflection-dialog`, the delete/split/detail/receipt layers in `app-transactions-view` | built on `app-dialog` | done |
| `app-shop-view` (`shop/`) | page: buyable skins as `app-card`s with gold price, buy asked via `app-confirm-dialog` | route `/shop`, More > Play |
| `app-lock-screen` | full-screen lock | exception: stays hand-rolled, nothing may close it (see the comment in `lock-screen.html`) |

## Money display rule

Never format cents by hand (`toFixed`, `/ 100`, `Intl`) to **show** an amount.
- **Static (default):** `{{ cents | money }}` (in TS: `new MoneyPipe().transform(cents)`). Lists, rows, dialogs, history, anything that does not change while the user watches.
- **Animated:** `<b appAnimatedMoney [cents]="x()">` only for the few headline numbers that change live from the user's own action (overview balance, spent, budget). It counts and flashes better/worse, so use it sparingly.
- **Edit field text:** `formatEuros()` / `parseEuros()` in `budgets/parse-euros.ts` (no `€`, no thousands dots).

Feature views (`app-*-view`, `app-root`, boss art) are pages, not library components.

## Components still to create (found by template scan, counts = raw usages)

None left: every component from the scan exists.

Priority order: `app-tag` → rest.
Migrate per component in small PRs; keep `data-testid` attributes so specs keep passing.

_Counts come from a regex scan of `src/app` templates (inventory date 2026-12-19, `app-dialog` rows re-scanned after its migration). Re-scan before large migrations._
