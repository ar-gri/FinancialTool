# Mobile test checklist

Run on a physical Android device with the signed **release** APK (`npm run mobile:release`, then `adb install -r`). The release build uses R8, which can strip plugin code that debug keeps.

Record device model, Android version, date and tester at the bottom.

## App shell
- [ ] Icon and name "Kakeibo" show in the launcher.
- [ ] Splash screen shows pink background and ledger icon, then the app.
- [ ] Tab bar and More sheet open; safe areas respect notch and gesture bar.
- [ ] Rotating the phone does not break the layout or lose input.

## Views (open each from the tab bar or More sheet)
- [ ] Overview: month switch works, numbers render.
- [ ] Budgets: add a category, edit its budget and category tab, delete it.
- [ ] Budgets: cards are read-only; tapping a card opens a centered dialog (limit, fixed or variable, carry-over, warning share, pause). Escape or Done closes it and focus returns to the card.
- [ ] Quests
- [ ] Import: file picker opens, import runs.
- [ ] Recurring: add and edit.
- [ ] Comdirect: login form opens; secrets survive an app restart (Keystore).
- [ ] Comdirect remembered login: tick "Remember Zugangsnummer and PIN" at sign-in, let the session end, then Reconnect. With biometrics on for the app lock the fingerprint prompt appears; without, the app lock password is asked. A wrong password or a cancelled prompt must not start a TAN request. "Forget stored login" removes the Reconnect block.
- [ ] Comdirect keep-alive: after sign-in a persistent "comdirect sync is running" notification appears (allow notifications when asked). Leave the app in the background for an hour with the screen off, then open it: the session is still active and "Last sync" is recent.
- [ ] Comdirect keep-alive: after "Remove login" or when the session ends, the persistent notification disappears. A session that ends in the background shows a sign-in notification that opens the app. Swiping the app out of the recent apps keeps the persistent notification; after 30 minutes with the app swiped away, open it again: the session is still active (the native refresh ran). Check `adb logcat` shows no crash from `KeepAliveService`. On Xiaomi, Huawei and Samsung phones also test with battery optimization at its default; these systems may kill the service.
- [ ] Annual
- [ ] Wardrobe
- [ ] Boss battle
- [ ] Goals
- [ ] Transactions: add, edit, delete, filter.
- [ ] Transfer: export/share to desktop and import back.
- [ ] Sync: see the section below.

## Platform features
- [ ] Receipt capture: camera permission prompt, photo saved, shown again after restart.
- [ ] Receipt scan: photograph a printed receipt; amount, date and note fill in within a few seconds, each marked "Suggestion from receipt", and editing a field removes its mark. Photograph a blank page or a wall: the form stays empty and no error shows. Repeat in airplane mode; recognition still works.
- [ ] Receipt scan after the app was killed: in the developer options turn on "Don't keep activities" or run `adb shell am kill app.financialtool` while the camera is open, accept the photo. The expense form reopens with what was typed before and the photo is prefilled.
- [ ] Launcher shortcut: long-press the Kakeibo icon, tap "Add expense" ("Ausgabe"). The add-expense dialog opens on the first screen, with the app closed (swiped away) and with the app in the background.
- [ ] Data persists after force-stop and relaunch (`kakeibo.json`).
- [ ] Reset removes data and Comdirect secrets.
- [ ] Share sheet opens for the export file.
- [ ] Update: with an older build installed and a newer release published, the next launch shows a centered dialog "Updating to …" after the first screen, nothing behind it reacts to taps, asks to allow installs once, then the installer; the data is still there after the update.
- [ ] Update, after the installer: the app closes, a notification "Kakeibo updated" appears, a tap opens the new version. With `adb install -r` of a newer APK, or with notifications denied for the app, no notification appears and nothing crashes. Cancelling the installer returns to the dialog, whose Close button gives the app back.

## App lock (#70)
- [ ] Fresh install: the first screen asks for a password (twice, at least 6 characters), then the biometric question (only if the phone has fingerprint or face set up), then the lock interval.
- [ ] Biometrics are off unless you accept; a cancelled prompt keeps them off.
- [ ] Interval "every time": leave the app for a few seconds, return, and the lock screen shows. Check that the app switcher preview shows no data.
- [ ] Interval "1 minute": return after 30 s stays open; return after 70 s locks.
- [ ] With biometrics on: the prompt appears on return; cancelling it leaves the password form; a passed prompt opens the app and does not prompt again by itself.
- [ ] Five wrong passwords make the sixth attempt wait 30 s; force-stopping the app does not clear the wait.
- [ ] Sidebar, App lock: change interval, switch biometrics on and off, change password (the old one stops working).
- [ ] Taking a receipt photo with interval "every time" returns to the lock screen; the expense dialog is still there after unlocking.
- [ ] Launcher shortcut: long-press the icon, tap "Budgets". The Budgets screen opens, with the app closed and with the app in the background.
- [ ] Launcher shortcut with the lock on: the lock screen shows first; the add-expense dialog opens only after unlocking (password and biometrics), with the app closed and in the background. With interval "1 minute" and a return within 30 s, the dialog opens at once.
- [ ] Reset app keeps the lock.

## Sync (two devices, see docs/mobile-sync.md)
- [ ] The Sync view is in the More sheet. Sync is off after a fresh install.
- [ ] Wrong client ID shows an error; with the right data the code and google.com/device address appear.
- [ ] After approving, the first sync finishes and "Last sync" shows a time.
- [ ] A transaction with a receipt added on phone A shows up with its receipt on device B after "Sync now" on both.
- [ ] An edit on B and a deletion on A arrive on the other device.
- [ ] A wrong passphrase on a third device shows the passphrase error and changes nothing.
- [ ] Reset removes the sync settings; the Sync view is empty afterwards.

## Result
Device: 
Android version: 
Date: 
Tester: 
Failures:
