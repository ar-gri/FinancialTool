# Mobile approach

Decision for backlog #27: the mobile version wraps the existing Angular app with Capacitor. Flutter and a plain PWA were considered and rejected.

## What the app needs from the platform

The Angular code has no direct Electron dependency. Everything platform-specific goes through `window.kakeibo`, exposed by `preload.js` and read in two places: `src/app/data/storage.ts:58` (load, save, `saveReceipt`) and `src/app/comdirect/comdirect-bridge.ts:40` (comdirect session). A search for `kakeibo` and `require('electron')` in `src/` found no other use. Four Electron-side parts therefore need a phone replacement:

1. JSON storage: `electron/storage.js` (atomic file write, backup of unreadable files). Replacement: Capacitor Filesystem, same file format and `version: 1` check.
2. Receipt files: the `receipt:save` handler in `main.js`. Replacement: Capacitor Camera plus Filesystem, which returns a path for `Transaction.receipt` (`src/app/data/model.ts:33`).
3. Secret storage: `electron/secrets.js` (`safeStorage`). Replacement: a Keychain/Keystore plugin. It must fail instead of falling back to plain text, as the desktop code does.
4. comdirect session: `electron/comdirect-session.js` and `comdirect-ipc.js`. Replacement: the same session logic behind the `ComdirectBridge` interface, running in the WebView or a plugin. The login and TAN flow needs a phone-specific design (push TAN approval in another app).

The storage bridge already has a `localStorage` fallback (`createLocalStorageBridge`), so the app runs without any bridge in a browser. That is the base for a quick phone test.

## Options

**Capacitor (chosen).** Keeps all views, the data model, game logic, i18n and tests. Work is the four replacements above, responsive CSS and a phone navigation. Camera, filesystem and keychain have maintained plugins. Costs: UI runs in a WebView, so heavy lists need care; Android and iOS builds need their native toolchains; iOS builds need a Mac.

**Flutter (rejected).** Native feel and one codebase for both stores, but every view, the store, selectors, forecast, recurrence, game logic, CSV and MT940 import, i18n and all specs would be rewritten in Dart. The desktop app keeps living in Angular, so the logic would exist twice and drift apart. The gain (rendering speed) does not matter for a bookkeeping app with a few hundred rows.

**PWA (rejected).** Cheapest, no store. Rejected because a PWA cannot keep the comdirect credentials and tokens in the OS keychain (browser storage is readable by any script on the origin), iOS limits PWA storage and may evict it after inactivity, and file access for receipts is limited to the browser sandbox. A budget app holding bank credentials and the only copy of the data needs more than that. The PWA remains useful as the first test target during development.

## Risks

- iOS store review and a developer account are needed before anyone but the author can install the app.
- Data lives only on the phone. Sync between desktop and phone is not part of #27 to #37 and needs its own decision.
- comdirect TAN approval on the same device that runs the app has not been tried; #32 must verify it.

## Desktop views on the phone

The mockup is `Mockups/Expense Tracker Mobile.dc.html`. Navigation is a bottom bar with Home, Transactions, Budgets and More, and a centre button for add expense. Every entry in `NAV_ENTRIES` (`src/app/nav.ts`) has a row here.

| Desktop view | On the phone | Where | Reason |
| --- | --- | --- | --- |
| overview | kept | Home | The main screen: left-this-month, forecast teaser, categories, recent. |
| annual | merged | Home, second swipe card | Twelve bars fit one card; a separate screen adds a tap for little content. |
| transactions | kept | Transactions tab | Search and category filter stay; the table becomes a list. The mockup draws the filter chips; the search field is shown but does not filter. |
| budgets | kept | Budgets tab | One card per category with bar and status; the forecast opens from the top card. |
| categories | merged | Budgets | Tapping a budget card opens a sheet with limit, colour and icon, so one list serves both. Adding or deleting a category is not drawn. |
| recurring | simplified | More | List with next due date and an add button. The add/edit form is not drawn; it reuses the desktop fields in a sheet. |
| comdirect | simplified | More | One screen with three states (signed out, waiting for TAN, connected). Entering credentials is not drawn; it opens as a sheet before the first sign-in. |
| quests, goals, boss-battle, wardrobe | merged | More, Mochi screen | Four game views become one screen with Mochi on top and a section per topic. |
| import | left out | desktop only | CSV and MT940 need file handling that suits a desktop; comdirect sync replaces it on the phone. |

The month-end forecast is a screen of its own, opened from Home and Budgets, because it needs the chart and four breakdown rows. Add expense opens full screen from the centre button, with the receipt photo as a bottom sheet (camera, gallery, and a notice when camera access is off).
