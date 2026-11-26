import { Component, computed, inject, signal } from '@angular/core';
import { categorySpend } from '../data/selectors';
import { MoneyPipe } from '../data/money.pipe';
import { Store } from '../data/store';
import { CATEGORY_COLORS, CATEGORY_GLYPHS, monthKeyOf } from './category-options';

/** The editor's working copy; `id` is `null` while creating a new category. */
interface Draft {
  id: string | null;
  name: string;
  icon: string;
  color: string;
}

@Component({
  selector: 'app-categories-view',
  imports: [MoneyPipe],
  styleUrl: './categories-view.css',
  templateUrl: './categories-view.html',
})
export class CategoriesView {
  private readonly store = inject(Store);

  /** The month shown on the cards: the current calendar month. */
  protected readonly month = monthKeyOf(new Date());
  protected readonly cards = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.month),
  );

  protected readonly colors = CATEGORY_COLORS;
  protected readonly glyphs = CATEGORY_GLYPHS;
  protected readonly draft = signal<Draft | null>(null);
  protected readonly canSave = computed(() => !!this.draft()?.name.trim());

  protected startNew(): void {
    this.draft.set({
      id: null,
      name: '',
      icon: CATEGORY_GLYPHS[0],
      color: CATEGORY_COLORS[0].value,
    });
  }

  protected edit(id: string): void {
    const category = this.store.categories().find((c) => c.id === id);
    if (category) {
      this.draft.set({ id, name: category.name, icon: category.icon, color: category.color });
    }
  }

  protected patch(changes: Partial<Omit<Draft, 'id'>>): void {
    this.draft.update((d) => (d ? { ...d, ...changes } : d));
  }

  protected save(): void {
    const draft = this.draft();
    if (!draft || !this.canSave()) return;
    const fields = { name: draft.name, icon: draft.icon, color: draft.color };
    if (draft.id) {
      this.store.updateCategory(draft.id, fields);
    } else {
      this.store.addCategory(fields);
    }
    this.draft.set(null);
  }

  protected cancel(): void {
    this.draft.set(null);
  }
}
