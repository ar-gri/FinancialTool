import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { CATEGORY_COLORS } from '../categories/category-options';
import { defaultCategories } from '../data/seed';
import { Store } from '../data/store';
import { HeaderEvents } from '../header-events';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Mochi } from '../mascot/mochi';
import { Onboarding } from './onboarding';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

/** The first-run guide: Mochi offers categories, then points to the first expense, budget and import. */
@Component({
  selector: 'app-onboarding-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Checkbox, Field, Button, Icon, Mochi, TPipe, List, ListRow],
  styleUrl: './onboarding-guide.css',
  templateUrl: './onboarding-guide.html',
})
export class OnboardingGuide {
  protected readonly onboarding = inject(Onboarding);
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  private readonly router = inject(Router);
  private readonly headerEvents = inject(HeaderEvents);
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);

  protected readonly categories = this.store.categories;
  /** Ids of the recommended categories the user has ticked. */
  protected readonly selected = signal<ReadonlySet<string>>(new Set());

  protected readonly customName = signal('');
  /** Ticked when the custom category is a fixed cost such as insurance; otherwise it is variable. */
  protected readonly customFixed = signal(false);

  /** Recommended categories the user does not have yet, named in the UI language. */
  protected readonly options = computed(() => {
    const taken = new Set(this.store.categories().map((c) => c.name.trim().toLowerCase()));
    return defaultCategories()
      .map((c) => ({ ...c, label: this.i18n.t(`category.default.${c.id}`) }))
      .filter((o) => !taken.has(o.label.toLowerCase()) && !taken.has(o.name.toLowerCase()));
  });

  constructor() {
    // Moves keyboard focus into the guide when it opens, so Escape works and screen readers announce it.
    afterRenderEffect(() => this.title()?.nativeElement.focus());
  }

  protected toggle(id: string): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected addSelected(): void {
    for (const option of this.options()) {
      if (this.selected().has(option.id)) {
        this.store.addCategory({
          name: option.label,
          icon: option.icon,
          color: option.color,
          variable: option.variable,
        });
      }
    }
    this.selected.set(new Set());
  }

  /** Adds the typed name as a category with a default icon and the next color; the editor refines it. */
  protected addCustom(): void {
    const name = this.customName().trim();
    const exists = this.store
      .categories()
      .some((c) => c.name.trim().toLowerCase() === name.toLowerCase());
    if (!name || exists) return;
    const color = CATEGORY_COLORS[this.store.categories().length % CATEGORY_COLORS.length].value;
    this.store.addCategory({ name, icon: 'more', color, variable: !this.customFixed() });
    this.customName.set('');
    this.customFixed.set(false);
  }

  protected addExpense(): void {
    this.onboarding.dismiss();
    this.headerEvents.requestAddExpense();
  }

  protected go(path: string): void {
    this.onboarding.dismiss();
    void this.router.navigateByUrl(path);
  }
}
