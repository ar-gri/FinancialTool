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

## Code style (agents: follow this every time)

Write code so humans can read it easily: clean, simple, easy to understand.

- Every Angular component has **separate files**: `name.ts`, `name.html` and `name.css`. No inline `template:` or `styles:` (the project uses plain `.css`, keep it consistent unless the project switches to `.scss`).
- Small components and functions, clear names, no clever tricks.
- Comment the "why", not the "what".
- Some existing components still use inline templates (for example `pull-refresh.ts`). Split them into separate files when you touch them.

## Existing shared components (`src/app/ui/` unless noted)

| Component                                                                                                                                                                                                                    | Purpose                                                                                                                                                            | Used in                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `app-icon`                                                                                                                                                                                                                   | SVG icons                                                                                                                                                          | 12 files, 29 uses                                                                          |
| `button[appButton]` (`ui/button`)                                                                                                                                                                                            | every button; `variant` = primary/ghost/danger/link/chip/icon/step, none = unstyled (feature owns the look: cards, cells, tabs); `type` defaults to `button`       | all templates                                                                              |
| `app-empty-state`                                                                                                                                                                                                            | empty list placeholder                                                                                                                                             | 9 files                                                                                    |
| `app-skeleton`                                                                                                                                                                                                               | loading placeholder                                                                                                                                                | 4 files                                                                                    |
| `app-dialog`                                                                                                                                                                                                                 | modal shell: backdrop, focus trap, Esc, swipe-down close, `role="dialog"` for back navigation; variants center/sheet/adaptive/fullscreen, `modal` off for popovers | 13 files, 16 uses                                                                          |
| `app-confirm-dialog`                                                                                                                                                                                                         | yes/no question on `app-dialog`: title, message, confirm/cancel labels, `danger`; outputs `confirmed`/`cancelled`                                                  | transactions delete, reset (first step)                                                    |
| `app-date-picker`                                                                                                                                                                                                            | date input popup                                                                                                                                                   | 4 files                                                                                    |
| `app-month-picker`                                                                                                                                                                                                           | month popup                                                                                                                                                        | 1 file                                                                                     |
| `app-pull-refresh`                                                                                                                                                                                                           | pull-to-refresh                                                                                                                                                    | 1 file                                                                                     |
| `app-undo-snackbar`                                                                                                                                                                                                          | undo toast                                                                                                                                                         | 1 file                                                                                     |
| `app-sync-indicator`                                                                                                                                                                                                         | sync status                                                                                                                                                        | 1 file                                                                                     |
| `[appAnimatedMoney]` + `money` pipe (`data/`)                                                                                                                                                                                | money display                                                                                                                                                      | partly (9 templates use the pipe)                                                          |
| `app-mochi` (`mascot/`)                                                                                                                                                                                                      | mascot                                                                                                                                                             | 6 files                                                                                    |
| `app-month-strip` (`overview/`), `app-category-tab` (`budgets/`), `app-keyword-editor` (`categories/`)                                                                                                                       | feature widgets, reusable                                                                                                                                          | 1 file each                                                                                |
| Notices: `app-save-error-notice`, `app-update-notice`, `app-comdirect-notice`, `app-rule-offer`, `app-rule-apply`                                                                                                            | banner/offer UIs, each hand-rolled                                                                                                                                 | see TODO: merge into `app-notice`                                                          |
| Dialogs: `app-add-expense-dialog`, `app-budget-options-dialog`, `app-orphan-keywords-dialog`, `app-lock-settings`, `app-reset-control`, `app-celebration`, the delete/split/detail/receipt layers in `app-transactions-view` | built on `app-dialog`                                                                                                                                              | done                                                                                       |
| `app-lock-screen`                                                                                                                                                                                                            | full-screen lock                                                                                                                                                   | exception: stays hand-rolled, nothing may close it (see the comment in `lock-screen.html`) |

Feature views (`app-*-view`, `app-root`, boss art) are pages, not library components.

## Components still to create (found by template scan, counts = raw usages)

| New component                                            | Replaces                                                             | Scale                             |
| -------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------- |
| `app-field` (label + input/select/textarea + hint/error) | `label.field`, raw `<input text/password>`, `<select>`, `<textarea>` | ~52 labels, 60 inputs, 18 selects |
| `app-checkbox`, `app-radio`                              | raw checkbox/radio                                                   | 10 + 4                            |
| `app-toggle` (switch)                                    | `label.toggle`, `role="switch"` in `app.html`                        | 5                                 |
| `app-notice`                                             | the 5 notice/offer components above                                  | 5                                 |
| `app-card`                                               | `section.card`                                                       | 12, 7 files                       |
| `app-progress-bar`                                       | `.bar`/`.fill` in boss, goals, budgets, annual, quests               | 5 views                           |
| `app-tabs`                                               | `role="tab"` in budget-options-dialog, `.tab` links/buttons          | 3 places                          |
| `app-tag` / badge                                        | `span.tag`, `.badge` (goals, recurring, celebration)                 | ~5                                |
| `app-stat`                                               | `.stat` blocks (annual, overview)                                    | ~3+                               |
| `app-list` / `app-list-row`                              | `ul.rows`, `.list`, `.pocket-list`                                   | 13 `<ul>`, 13 files               |
| `app-stepper` (prev/next)                                | `.month-step`, `.year-step`, `.page-step`                            | 3                                 |
| `app-file-picker`                                        | `input[type=file].visually-hidden`                                   | 3                                 |
| `app-page-header`                                        | `<header>` blocks, `.pocket-head`                                    | 6                                 |

Priority order: `app-button` → `app-field` → `app-card` → `app-progress-bar` → rest.
Migrate per component in small PRs; keep `data-testid` attributes so specs keep passing.

_Counts come from a regex scan of `src/app` templates (inventory date 2026-12-19, `app-dialog` rows re-scanned after its migration). Re-scan before large migrations._
