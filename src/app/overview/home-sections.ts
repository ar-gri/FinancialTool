import { Injectable, signal } from '@angular/core';

/** Which collapsible Home blocks are open. Lives in a root service, so it survives leaving Home but resets with the app session. */
@Injectable({ providedIn: 'root' })
export class HomeSections {
  readonly forecastOpen = signal(false);
  readonly pocketOpen = signal(false);
}
