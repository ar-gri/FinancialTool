# Home screen widget: evaluation

**Verdict: not built in this item; follow-up.** The launcher shortcuts (Add expense, Budgets) cover the "one tap from the launcher" goal. A widget is a separate, larger piece of native work.

## Why it is not a small add-on
- The data lives in the web layer (IndexedDB/store in the WebView). A native `AppWidgetProvider` cannot read it, so the app must **push a snapshot** (remaining budget, month, locale) to native storage (`SharedPreferences`) through a new Capacitor plugin, on every change.
- The app lock: a widget would show balances on the home screen, bypassing the lock. It needs an opt-in setting, and it must hide the amount while the lock is enabled.
- The widget only refreshes while the app has run recently; after a bank sync in the background (KeepAliveService) the snapshot must be re-pushed.
- Needs new Java, a widget layout, `appwidget-provider` XML, a manifest receiver, EN/DE strings, and on-device testing.

## Suggested follow-up scope
1. `WidgetPlugin` (Capacitor): `update({ remaining, label })` writes `SharedPreferences` and calls `AppWidgetManager.notifyAppWidgetViewDataChanged`.
2. `BudgetWidgetProvider`: 2x1 widget, remaining budget text plus a "+" button whose `PendingIntent` opens `app.financialtool://add-expense` (the existing shortcut URL, handled by `quick-add.ts`).
3. Web: push the snapshot from the store after load, sync and each transaction change; hide the amount when the app lock is on (setting to opt in).
4. Add to `docs/mobile-test-checklist.md`.
