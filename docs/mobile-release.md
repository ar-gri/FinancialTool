# Mobile release and iOS decision

Decision for backlog #37, 2026-12-01: **iOS later.** Ship Android first.

Reasons:

- An iOS build needs a Mac with Xcode. None is available.
- Running on a physical iPhone beyond 7 days, or distributing via TestFlight, needs a paid Apple developer account (99 USD per year).
- The app is a single-user tool. Android covers the one phone in use.
- The Capacitor plugins in use (Camera, Filesystem, Share, secure storage) all have iOS implementations, so adding `@capacitor/ios` later should not need UI changes. This is unverified until someone builds it.

Revisit when a Mac and an Apple account exist. Then add `@capacitor/ios` to `mobile/`, run `npx cap add ios`, and repeat the checklist in `mobile-test-checklist.md`.

Android build instructions are in the README section "Release build (Android)".

## Every merge into main is a release

`.github/workflows/release-android.yml` runs on every push to `main` and on every pushed `v*` tag.

- Push to `main`: the next patch version after the highest `vX.Y.Z` tag (`v0.2.9` becomes `v0.2.10`). The workflow builds the signed APK, then `gh release create` creates the tag on the pushed commit and publishes the release. If the commit already carries a `vX.Y.Z` tag, the run publishes nothing.
- Push of a `v*` tag: that version, as before. Use it for minor or major steps (`v0.3.0`); later merges continue from it.
- `versionCode` is `github.run_number`. Both triggers share the one workflow, so the number rises with every build. Do not move either trigger into another workflow, or Android rejects the next install as a downgrade.
- The tag and release are created with the workflow's `GITHUB_TOKEN`. GitHub starts no workflow runs for events caused by that token, so the new tag does not run the workflow a second time.
- `concurrency: release-android` runs one release at a time, so two quick merges get two different versions. When several merges queue up, GitHub keeps only the newest pending run; that one contains all merged changes.

The app checks `releases/latest` on launch and compares the tag with its `versionName` numerically, so `0.2.10` is newer than `0.2.9`. No app change was needed. Releases are not marked as pre-releases, so every merge reaches the phone. Keeping work-in-progress builds apart (pre-releases plus an "update channel" setting) is possible later but not done.

## Updates need a public repository

The app reads `releases/latest` from the GitHub API without credentials and downloads the APK from `github.com/.../releases/download`. For a private repository both answer 404, so no update is found and the app shows "The update check failed (HTTP 404)". Keep the repository public; a token inside the APK would be readable by anyone with the file.
