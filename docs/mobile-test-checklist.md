# Mobile test checklist

Run on a physical Android device with the signed **release** APK (`npm run mobile:release`, then `adb install -r`). The release build uses R8, which can strip plugin code that debug keeps.

Record device model, Android version, date and tester at the bottom.

## App shell
- [ ] Icon and name "FinancialTool" show in the launcher.
- [ ] Splash screen shows pink background and ledger icon, then the app.
- [ ] Tab bar and More sheet open; safe areas respect notch and gesture bar.
- [ ] Rotating the phone does not break the layout or lose input.

## Views (open each from the tab bar or More sheet)
- [ ] Overview: month switch works, numbers render.
- [ ] Categories: add, edit, delete.
- [ ] Budgets
- [ ] Quests
- [ ] Import: file picker opens, import runs.
- [ ] Recurring: add and edit.
- [ ] Comdirect: login form opens; secrets survive an app restart (Keystore).
- [ ] Annual
- [ ] Wardrobe
- [ ] Boss battle
- [ ] Goals
- [ ] Transactions: add, edit, delete, filter.
- [ ] Transfer: export/share to desktop and import back.
- [ ] Sync: see the section below.

## Platform features
- [ ] Receipt capture: camera permission prompt, photo saved, shown again after restart.
- [ ] Data persists after force-stop and relaunch (`kakeibo.json`).
- [ ] Reset removes data and Comdirect secrets.
- [ ] Share sheet opens for the export file.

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
