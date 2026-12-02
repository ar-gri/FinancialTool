import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  effect,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { CategoryRule, RuleField } from '../data/model';
import { Store } from '../data/store';
import { TextKey } from '../i18n/en';
import { TPipe } from '../i18n/t.pipe';
import { EmptyState } from '../ui/empty-state';
import { RuleApplyBanner } from './rule-apply';
import { Icon } from '../ui/icon';

interface Draft {
  /** Id of the rule being edited; `null` for a new one. */
  id: string | null;
  field: RuleField;
  text: string;
  categoryId: string;
}

const EDITOR_TEXT = '[data-testid=editor] [data-testid=field-text]';

const FIELD_LABELS: Record<RuleField, TextKey> = {
  payee: 'rules.fieldPayee',
  purpose: 'rules.fieldPurpose',
  any: 'rules.fieldAny',
};

@Component({
  selector: 'app-rules-view',
  imports: [TPipe, EmptyState, Icon, RuleApplyBanner, NgTemplateOutlet],
  styleUrl: './rules-view.css',
  templateUrl: './rules-view.html',
})
export class RulesView {
  private readonly store = inject(Store);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly categories = this.store.categories;
  protected readonly fields = Object.entries(FIELD_LABELS) as [RuleField, TextKey][];
  /** Category the list is filtered by; empty shows all rules. */
  protected readonly categoryFilter = signal('');
  /** Categories that have at least one rule, with how many. */
  protected readonly filterOptions = computed(() => {
    const counts = new Map<string, number>();
    for (const rule of this.store.categoryRules()) {
      counts.set(rule.categoryId, (counts.get(rule.categoryId) ?? 0) + 1);
    }
    return this.store
      .categories()
      .filter((c) => counts.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, count: counts.get(c.id)! }));
  });
  /**
   * The chosen filter. Empty when that category has no rules left, and while the filter select is
   * hidden (fewer than two categories with rules), so a filter never stays on without a control.
   */
  protected readonly activeFilter = computed(() => {
    const id = this.categoryFilter();
    const options = this.filterOptions();
    return options.length > 1 && options.some((o) => o.id === id) ? id : '';
  });
  protected readonly rows = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    const only = this.activeFilter();
    return this.store
      .categoryRules()
      .filter((rule) => !only || rule.categoryId === only)
      .map((rule) => ({
        rule,
        fieldKey: FIELD_LABELS[rule.field],
        category: categories.get(rule.categoryId),
        /** Stored transactions this rule decides and would move to its category. */
        pending: this.store.ruleMatches(rule.id).length,
      }));
  });

  /** After a save or an apply: the rule, how many stored transactions it would change, how many did. */
  protected readonly saved = signal<{ ruleId: string; count: number; done: number | null } | null>(
    null,
  );
  protected readonly draft = signal<Draft | null>(null);

  constructor() {
    // A dropped filter must not come back when a rule for that category is added later.
    effect(() => {
      if (this.categoryFilter() !== this.activeFilter())
        this.categoryFilter.set(this.activeFilter());
    });
  }
  protected readonly error = signal(false);
  /** Id of the rule whose delete awaits confirmation. */
  protected readonly confirmingId = signal<string | null>(null);

  /** Moves focus to the first element matching `selector` once the view has rendered. */
  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }

  protected startNew(): void {
    this.saved.set(null);
    this.error.set(false);
    this.draft.set({
      id: null,
      field: 'payee',
      text: '',
      categoryId: this.activeFilter() || (this.store.categories()[0]?.id ?? ''),
    });
    this.focus(EDITOR_TEXT);
  }

  protected edit(rule: CategoryRule): void {
    this.saved.set(null);
    this.error.set(false);
    this.confirmingId.set(null);
    this.draft.set({ ...rule });
    this.focus(EDITOR_TEXT);
  }

  protected patch(change: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...change } : d));
  }

  /** Closes the editor and returns focus to the button that opened it. */
  protected cancel(): void {
    const id = this.draft()?.id;
    this.draft.set(null);
    this.error.set(false);
    this.focus(id ? `[data-rule-id="${id}"] [data-testid=edit-rule]` : '[data-testid=new-rule]');
  }

  protected save(): void {
    const d = this.draft();
    if (!d) return;
    const fields = { field: d.field, text: d.text, categoryId: d.categoryId };
    const id =
      d.id === null
        ? this.store.addRule(fields)
        : this.store.updateRule(d.id, fields)
          ? d.id
          : null;
    if (!id) {
      this.error.set(true);
      return;
    }
    this.cancel();
    // A saved rule must not vanish from a list that is filtered to another category.
    if (this.activeFilter() && this.activeFilter() !== fields.categoryId)
      this.categoryFilter.set('');
    const count = this.store.ruleMatches(id).length;
    this.saved.set(count > 0 ? { ruleId: id, count, done: null } : null);
  }

  /** Moves the stored transactions this rule decides to its category. */
  protected applyToStored(ruleId: string): void {
    const done = this.store.applyRuleToExisting(ruleId);
    this.saved.set({ ruleId, count: done, done });
  }

  protected setFilter(categoryId: string): void {
    this.saved.set(null);
    this.confirmingId.set(null);
    const editing = this.draft();
    const edited = editing?.id ? this.store.categoryRules().find((r) => r.id === editing.id) : null;
    // An edited rule that the new filter hides would leave an editor nobody can see.
    if (edited && categoryId && edited.categoryId !== categoryId) this.cancel();
    this.categoryFilter.set(categoryId);
  }

  protected move(id: string, delta: -1 | 1): void {
    this.saved.set(null);
    this.store.moveRule(id, delta);
  }

  protected askDelete(id: string): void {
    this.confirmingId.set(id);
  }

  protected confirmDelete(id: string): void {
    this.saved.set(null);
    this.store.removeRule(id);
    this.confirmingId.set(null);
    if (this.draft()?.id === id) this.cancel();
  }
}
