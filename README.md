# FinancialTool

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

## Android (Capacitor)

The native shell lives in `mobile/` and loads the Angular build from `dist/financial-tool/browser`. UI code stays in `src/`.

1. Run `npm run mobile:install` once.
2. Run `npm run mobile:sync` to build the Angular app and copy it into the Android project.
3. Run `npm run mobile:open` to open the project in Android Studio, then run it on an emulator or device. This needs the Android SDK and a JDK.

The Android app stores `kakeibo.json` and `receipts/` in the app's private files folder through `@capacitor/filesystem`, in the same format as the desktop app. Data saved in the WebView's `localStorage` by earlier debug builds is not migrated. Comdirect secrets go to the Android Keystore through `capacitor-secure-storage-plugin` (installed in `mobile/`), and resetting the app removes them.
