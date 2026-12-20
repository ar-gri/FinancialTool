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
import { CategoryRule } from '../data/model';
import { MoneyPipe } from '../data/money.pipe';
import { Store } from '../data/store';
import { TPipe } from '../i18n/t.pipe';
import { Undo } from '../ui/undo';
import { EmptyState } from '../ui/empty-state';
import { RuleApplyBanner } from './rule-apply';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { Button } from '../ui/button';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

interface Draft {
  /** Id of the rule being edited; `null` for a new one. */
  id: string | null;
  text: string;
  categoryId: string;
}

/** How many matching entries the sample lists. */
const SAMPLE_SIZE = 5;

const EDITOR_TEXT = '[data-testid=editor] [data-testid=field-text]';

@Component({
  selector: 'app-rules-view',
  imports: [
    Field,
    Button,
    TPipe,
    MoneyPipe,
    EmptyState,
    Icon,
    RuleApplyBanner,
    NgTemplateOutlet,
    List,
    ListRow,
  ],
  styleUrl: './rules-view.css',
  templateUrl: './rules-view.html',
})
export class RulesView {
  private readonly store = inject(Store);
  private readonly undo = inject(Undo);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly categories = this.store.categories;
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
        category: categories.get(rule.categoryId),
        /** Stored transactions this rule decides and would move to its category. */
        pending: this.store.ruleMatches(rule.id).length,
      }));
  });

  /** After a save or an apply: the rule, how many stored transactions it would change, how many did. */
  protected readonly saved = signal<{ ruleId: string; count: number } | null>(null);
  protected readonly draft = signal<Draft | null>(null);
  /** Stored entries the draft would change, recomputed on every keystroke. */
  protected readonly preview = computed(() => {
    const d = this.draft();
    if (!d) return [];
    return this.store.previewRule({ ruleId: d.id, text: d.text, categoryId: d.categoryId });
  });
  /** Whether the sample of previewed entries is open. */
  protected readonly sampleOpen = signal(false);
  /** The first entries of the preview, newest first. */
  protected readonly sample = computed(() =>
    [...this.preview()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, SAMPLE_SIZE),
  );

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
    if (change.text !== undefined || change.categoryId !== undefined) this.sampleOpen.set(false);
    this.draft.update((d) => (d ? { ...d, ...change } : d));
  }

  /** Closes the editor and returns focus to the button that opened it. */
  protected cancel(): void {
    const id = this.draft()?.id;
    this.draft.set(null);
    this.sampleOpen.set(false);
    this.error.set(false);
    this.focus(id ? `[data-rule-id="${id}"] [data-testid=edit-rule]` : '[data-testid=new-rule]');
  }

  protected save(): void {
    const d = this.draft();
    if (!d) return;
    const fields = { field: 'any' as const, text: d.text, categoryId: d.categoryId };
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
    this.saved.set(count > 0 ? { ruleId: id, count } : null);
  }

  /** Moves the stored transactions this rule decides to its category. */
  protected applyToStored(ruleId: string): void {
    this.saved.set(null);
    this.undo.afterRuleApplied(this.store.applyRuleReversibly(ruleId));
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
