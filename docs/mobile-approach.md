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
- Data lives on each device. Sync between devices through Google Drive is described in [mobile-sync.md](mobile-sync.md) (#64).
- comdirect TAN approval on the same device that runs the app has not been tried on a device. #35 implements it (see below); a manual check on Android is still open.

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

## comdirect on the phone (#35)

Decision: the bank connection is part of the first release.

The session logic runs in the WebView, not in a plugin. `src/app/comdirect/phone-session.ts`, `comdirect-client.ts` and `phone-comdirect.ts` are TypeScript counterparts of `electron/comdirect-session.js`, `comdirect-client.js` and `comdirect-sync.js`, behind the same `ComdirectBridge` interface, so the view is shared. They are kept as two copies because the Electron main process loads CommonJS from `electron/` and the Angular build compiles only `src/`. A change to the login rules or the API calls must be made in both places.

Differences from the desktop:

- Client id, client secret and the tokens live in the Android Keystore (`platform/keystore-secrets.ts`, #31). The device lock replaces the master password, so the form omits it (`ComdirectBridge.usesMasterPassword === false`) and there is no `locked` state.
- HTTP goes through `CapacitorHttp` (`platform/native-http.ts`), which sends the request from native code. The WebView's `fetch` would need CORS headers that api.comdirect.de does not send for the app's origin. Only comdirect calls use it; the global `fetch` is not patched.
- Push TAN on the same device: after `startLogin` the pending login stays in memory while the user approves in the comdirect app. The TAN form tells them to switch back and tap "I approved it", which calls `confirmTan`. If Android ends the app process in between, the pending login is gone and the user starts the sign-in again.
- The lockout guard (two rejected entries, four unresolved challenges, 30 seconds between starts) is the same and also lives in memory. A process restart resets it, so on a phone it protects less than on the desktop.
- Aborting a request (the 5 second limit on revoke) rejects in JavaScript but does not stop the native call; `connectTimeout` and `readTimeout` of 20 seconds end it. A revoke may therefore still reach the bank after the keystore entries are gone.
- Not verified on a device: `CapacitorHttp.request` through `Capacitor.nativePromise` (body as object, PATCH, response header names) is covered by mocks only. Run one login with push TAN and one refresh on Android before release.

## App lock (#70)

On Capacitor the app opens only after a password the user sets on first start. The lock exists on the phone only: `AppLock` (`src/app/lock/app-lock.ts`) is `off` in Electron and the browser.

- The password is stored as a PBKDF2-SHA256 hash with a random salt in the Keystore plugin under `applock.record`, with the biometric flag and the lock interval. It is not in `kakeibo.json`, so it never travels to desktop, and the app reset (which clears `comdirect.`) keeps it.
- Biometrics are opt-in. `@capgo/capacitor-native-biometric` only verifies the user; the password always works. The option needs one passed prompt to switch on.
- The interval is "every time the app leaves the foreground", 1, 5 or 15 minutes. The WebView's `visibilitychange` marks leaving and returning; no `@capacitor/app` plugin. A clock set back while away locks the app.
- Five wrong passwords block attempts for 30 s; each further wrong one doubles the wait, up to 15 minutes. Count and wait are saved in the Keystore, so a restart does not reset them.
- Limits: the lock hides and disables the UI; `kakeibo.json` and the receipts are not encrypted. A system dialog such as the camera or share sheet counts as leaving the app, so with "every time" the user unlocks again afterwards. With a timed interval the app stays unlocked while in the background, so the app switcher preview shows data; only "every time" locks (and covers it) as soon as the app leaves the foreground. Opening the biometric prompt and pressing Home before it resolves leaves the app unlocked until the user returns. A forgotten password has no recovery: clear the app data in the Android settings, which deletes the data on the phone.

