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

## Platform features
- [ ] Receipt capture: camera permission prompt, photo saved, shown again after restart.
- [ ] Data persists after force-stop and relaunch (`kakeibo.json`).
- [ ] Reset removes data and Comdirect secrets.
- [ ] Share sheet opens for the export file.
- [ ] Update: with an older build installed and a newer release published, the next launch shows "Updating to …" after the first screen, asks to allow installs once, then the installer; the data is still there after the update.

## Result
Device: 
Android version: 
Date: 
Tester: 
Failures:
