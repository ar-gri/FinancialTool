# Kakeibo

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.3.0.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.

## What is encrypted

The desktop app writes `kakeibo.json` (accounts, transactions, rules) and the receipt images in `receipts/` unencrypted to Electron's `userData` folder. Anyone with access to your user account or a disk copy can read them; use full-disk encryption if that matters. The Android app keeps the same two items unencrypted in its private files folder, which other apps cannot read without root.

Encrypted: the Comdirect secrets (desktop: master password plus the OS keychain through `safeStorage`; Android: Keystore), the desktop sync settings (`safeStorage`), and the file and receipt copies in Google Drive (AES-256-GCM with your sync passphrase). Details: [docs/comdirect-secrets.md](docs/comdirect-secrets.md) and [docs/mobile-sync.md](docs/mobile-sync.md). The app lock on Android hides the UI but does not encrypt the data.

## Android (Capacitor)

The native shell lives in `mobile/` and loads the Angular build from `dist/financial-tool/browser`. UI code stays in `src/`.

1. Run `npm run mobile:install` once.
2. Run `npm run mobile:sync` to build the Angular app and copy it into the Android project.
3. Run `npm run mobile:open` to open the project in Android Studio, then run it on an emulator or device. This needs the Android SDK and a JDK.

The Android app stores `kakeibo.json` and `receipts/` in the app's private files folder through `@capacitor/filesystem`, in the same format as the desktop app. Data saved in the WebView's `localStorage` by earlier debug builds is not migrated. Comdirect secrets go to the Android Keystore through `capacitor-secure-storage-plugin` (installed in `mobile/`), and resetting the app removes them. The app sets `android:allowBackup="false"`, so neither cloud backup nor device transfer copies the data file, receipts, sync ledger or secrets; a new device gets its data through sync or the export.

### Release build (Android)

Needs a JDK 21 and the Android SDK (`ANDROID_HOME` set, or `sdk.dir` in `mobile/android/local.properties`).

1. Create a signing key once, outside the repo: `keytool -genkeypair -v -keystore ~/.config/financialtool/release.jks -alias financialtool -keyalg RSA -keysize 2048 -validity 10000`.
2. Create `~/.config/financialtool/keystore.properties` with `storeFile=/home/<you>/.config/financialtool/release.jks`, `storePassword=...`, `keyAlias=financialtool` and `keyPassword=...`. Set `FINANCIALTOOL_KEYSTORE_PROPERTIES` to use another path.
3. From the repo root run `npm run mobile:release`. This builds Angular, syncs it into `mobile/` and runs Gradle. From `mobile/`, `npm run release` runs only Gradle, so run `npm run mobile:sync` at the root first.
4. Find the APK at `mobile/android/app/build/outputs/apk/release/app-release.apk`. Install it with `adb install -r <file>`.

Keep the `.jks` file and its passwords backed up: a new key cannot update an installed app. Without `keystore.properties` the build still runs but produces `app-release-unsigned.apk`, which Android refuses to install. The keystore patterns are in `.gitignore`.

### Publish a release for the phone

Every push to `main`, so every merged PR, builds the signed APK on GitHub Actions and publishes it as a GitHub Release (`.github/workflows/release-android.yml`). The installed app finds it on its next launch, see "Updates on the phone".

1. Once, add four repository secrets under Settings > Secrets and variables > Actions: `ANDROID_KEYSTORE_BASE64` (output of `base64 -w0 ~/.config/financialtool/release.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. These are the values from the keystore steps above. The job fails if one is missing.
2. Merge a PR into `main`. The workflow takes the highest `vX.Y.Z` tag, raises the patch number (`v0.2.9` becomes `v0.2.10`), and creates that tag and release on the merged commit. The tag without the `v` becomes the app's `versionName`; the workflow run number becomes `versionCode`, so every build is higher than the one before.
3. For a minor or major version, push a tag by hand instead: `git tag v0.3.0 && git push origin v0.3.0`. The same workflow builds it, so `versionCode` still rises, and later merges continue from `v0.3.1`. If the tag is on the remote before the merge commit's run starts, that run publishes nothing, so the commit is not released twice.
4. The tag the workflow creates does not start another run: GitHub starts no workflows for pushes made with the workflow's own `GITHUB_TOKEN`. Runs never overlap; a second merge waits for the first release and then takes the next number.

To install the first time, wait for the "Release Android" run to finish, then open the release page on the phone. Download `FinancialTool-<version>.apk` and open it. Android asks once to allow installs from the browser; allow it, then install.

### Updates on the phone

On each launch, after the first screen is shown, the app asks GitHub for the latest release. If its tag is a higher version than the installed `versionName`, the app shows a centered dialog "Updating to <version> …" and blocks the rest of the app while it downloads the APK and opens the system installer. Android never installs silently, so the user confirms once in the installer. Android then closes and replaces the app and does not start it again: the new version posts the notification "Kakeibo updated", and a tap on it opens the app (without the notification permission, open it from the launcher or the installer's "Open" button). The first time, Android sends the user to the setting "Install unknown apps" for Kakeibo; after allowing it, restart the app. The APK must be signed with the same key as the installed app. A local build has `versionName` 1.0 and therefore offers every published release.

The release build enables R8 minification, so test the release APK, not just debug. The manual test list is in `docs/mobile-test-checklist.md`, the iOS decision in `docs/mobile-release.md`.
