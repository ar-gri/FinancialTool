import { Component, computed, inject, signal } from '@angular/core';
import { CategoryRule, RuleField } from '../data/model';
import { Store } from '../data/store';
import { TextKey } from '../i18n/en';
import { TPipe } from '../i18n/t.pipe';
import { EmptyState } from '../ui/empty-state';
import { Icon } from '../ui/icon';

interface Draft {
  /** Id of the rule being edited; `null` for a new one. */
  id: string | null;
  field: RuleField;
  text: string;
  categoryId: string;
}

const FIELD_LABELS: Record<RuleField, TextKey> = {
  payee: 'rules.fieldPayee',
  purpose: 'rules.fieldPurpose',
  any: 'rules.fieldAny',
};

@Component({
  selector: 'app-rules-view',
  imports: [TPipe, EmptyState, Icon],
  styleUrl: './rules-view.css',
  templateUrl: './rules-view.html',
})
export class RulesView {
  private readonly store = inject(Store);

  protected readonly categories = this.store.categories;
  protected readonly fields = Object.entries(FIELD_LABELS) as [RuleField, TextKey][];
  protected readonly rows = computed(() => {
    const categories = new Map(this.store.categories().map((c) => [c.id, c]));
    return this.store.categoryRules().map((rule) => ({
      rule,
      fieldKey: FIELD_LABELS[rule.field],
      category: categories.get(rule.categoryId),
    }));
  });

  protected readonly draft = signal<Draft | null>(null);
  protected readonly error = signal(false);
  /** Id of the rule whose delete awaits confirmation. */
  protected readonly confirmingId = signal<string | null>(null);

  protected startNew(): void {
    this.error.set(false);
    this.draft.set({
      id: null,
      field: 'payee',
      text: '',
      categoryId: this.store.categories()[0]?.id ?? '',
    });
  }

  protected edit(rule: CategoryRule): void {
    this.error.set(false);
    this.confirmingId.set(null);
    this.draft.set({ ...rule });
  }

  protected patch(change: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...change } : d));
  }

  protected cancel(): void {
    this.draft.set(null);
    this.error.set(false);
  }

  protected save(): void {
    const d = this.draft();
    if (!d) return;
    const fields = { field: d.field, text: d.text, categoryId: d.categoryId };
    const ok =
      d.id === null ? this.store.addRule(fields) !== null : this.store.updateRule(d.id, fields);
    if (!ok) {
      this.error.set(true);
      return;
    }
    this.cancel();
  }

  protected move(id: string, delta: -1 | 1): void {
    this.store.moveRule(id, delta);
  }

  protected askDelete(id: string): void {
    this.confirmingId.set(id);
  }

  protected confirmDelete(id: string): void {
    this.store.removeRule(id);
    this.confirmingId.set(null);
    if (this.draft()?.id === id) this.cancel();
  }
}
