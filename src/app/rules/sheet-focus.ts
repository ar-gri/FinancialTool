import { afterNextRender, ElementRef, inject } from '@angular/core';

/** On the phone the offer is a modal sheet: move focus into it. Inline on desktop focus stays put. */
export function focusSheetOnPhone(): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  afterNextRender(() => {
    if (!window.matchMedia?.('(max-width: 1023.98px)')?.matches) return;
    host.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus();
  });
}
