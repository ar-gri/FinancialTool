import { Component, inject } from '@angular/core';
import { Game } from './game/game';

@Component({
  selector: 'app-mascot-bubble',
  host: {
    class: 'bubble',
    '[hidden]': 'game.message().length === 0',
    'data-testid': 'mascot-bubble',
  },
  styles: `
    :host {
      display: block;
      padding: 8px 10px;
      border: var(--border-card);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      color: var(--color-ink);
      font-size: 13px;
      font-weight: 700;
    }
    :host([hidden]) {
      display: none;
    }
    p {
      margin: 0;
    }
  `,
  template: `@for (line of game.message(); track $index) {
    <p>{{ line }}</p>
  }`,
})
export class MascotBubble {
  protected readonly game = inject(Game);
}
