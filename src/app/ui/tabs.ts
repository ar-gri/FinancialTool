import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  model,
} from '@angular/core';
import { Button } from './button';

export interface TabItem {
  /** Stable id; also the value of `selected`. */
  id: string;
  /** Already translated label. */
  label: string;
  testId?: string;
}

/**
 * A row of tabs (`role="tablist"`) that switch a panel. Arrow keys, Home and End move between
 * the tabs (roving tabindex). The owner renders the panel and gives it
 * `role="tabpanel"`, the `panelId` as id and `aria-labelledby` = `<idPrefix>-<selected>`.
 */
@Component({
  selector: 'app-tabs',
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tabs.html',
  styleUrl: './tabs.css',
})
export class Tabs {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly tabs = input.required<readonly TabItem[]>();
  readonly selected = model.required<string>();
  /** Prefix of the tab button ids (`<idPrefix>-<tab id>`). */
  readonly idPrefix = input.required<string>();
  /** Id of the panel the tabs control. */
  readonly panelId = input.required<string>();
  readonly ariaLabel = input<string | null>(null);

  protected tabId(id: string): string {
    return `${this.idPrefix()}-${id}`;
  }

  protected onKey(event: KeyboardEvent): void {
    const tabs = this.tabs();
    const index = tabs.findIndex((tab) => tab.id === this.selected());
    const nextIndex = this.targetIndex(event.key, index, tabs.length);
    if (nextIndex === null) return;
    event.preventDefault();
    const next = tabs[nextIndex].id;
    this.selected.set(next);
    this.host.querySelector<HTMLElement>(`#${this.tabId(next)}`)?.focus();
  }

  private targetIndex(key: string, index: number, count: number): number | null {
    switch (key) {
      case 'ArrowRight':
        return (index + 1) % count;
      case 'ArrowLeft':
        return (index - 1 + count) % count;
      case 'Home':
        return 0;
      case 'End':
        return count - 1;
      default:
        return null;
    }
  }
}
