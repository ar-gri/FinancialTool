import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { keepFocusedFieldVisible } from './app/platform/keyboard-focus';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

keepFocusedFieldVisible();
