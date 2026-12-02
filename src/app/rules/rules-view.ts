import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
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
  protected readonly rows = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return this.store.categoryRules().map((rule) => ({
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
      categoryId: this.store.categories()[0]?.id ?? '',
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
    const count = this.store.ruleMatches(id).length;
    this.saved.set(count > 0 ? { ruleId: id, count, done: null } : null);
  }

  /** Moves the stored transactions this rule decides to its category. */
  protected applyToStored(ruleId: string): void {
    const done = this.store.applyRuleToExisting(ruleId);
    this.saved.set({ ruleId, count: done, done });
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
