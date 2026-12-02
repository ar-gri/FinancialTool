# Mobile release and iOS decision

Decision for backlog #37, 2026-12-01: **iOS later.** Ship Android first.

Reasons:

- An iOS build needs a Mac with Xcode. None is available.
- Running on a physical iPhone beyond 7 days, or distributing via TestFlight, needs a paid Apple developer account (99 USD per year).
- The app is a single-user tool. Android covers the one phone in use.
- The Capacitor plugins in use (Camera, Filesystem, Share, secure storage) all have iOS implementations, so adding `@capacitor/ios` later should not need UI changes. This is unverified until someone builds it.

Revisit when a Mac and an Apple account exist. Then add `@capacitor/ios` to `mobile/`, run `npx cap add ios`, and repeat the checklist in `mobile-test-checklist.md`.

Android build instructions are in the README section "Release build (Android)".

## Updates need a public repository

The app reads `releases/latest` from the GitHub API without credentials and downloads the APK from `github.com/.../releases/download`. For a private repository both answer 404, so no update is ever found. The app now shows "The update check failed (HTTP 404)" in that case. Make the repository public to enable updates; a token inside the APK would be readable by anyone with the file.
