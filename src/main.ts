import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { installEnterKeyHints } from './app/platform/enter-key-hints';
import { keepFocusedFieldVisible } from './app/platform/keyboard-focus';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

keepFocusedFieldVisible();
installEnterKeyHints();
