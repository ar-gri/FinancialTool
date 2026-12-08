import { Component, computed, inject, signal } from '@angular/core';
import { categorySpend, isVariableCategory } from '../data/selectors';
import { MoneyPipe } from '../data/money.pipe';
import { Store } from '../data/store';
import { TPipe } from '../i18n/t.pipe';
import { CATEGORY_COLORS, CATEGORY_ICONS } from './category-options';
import { EmptyState } from '../ui/empty-state';
import { KeywordEditor } from './keyword-editor';
import { OrphanKeywordsDialog } from './orphan-keywords-dialog';
import { Icon } from '../ui/icon';
import { resolveIcon } from '../ui/icons';

/** The editor's working copy; `id` is `null` while creating a new category. */
interface Draft {
  id: string | null;
  name: string;
  icon: string;
  color: string;
  /** `null` until the user picks one; a new category cannot be saved before. */
  variable: boolean | null;
}

@Component({
  selector: 'app-categories-view',
  imports: [Icon, EmptyState, KeywordEditor, MoneyPipe, OrphanKeywordsDialog, TPipe],
  styleUrl: './categories-view.css',
  templateUrl: './categories-view.html',
  host: { '(document:keydown.escape)': 'draft() && cancel()' },
})
export class CategoriesView {
  private readonly store = inject(Store);

  protected readonly cards = computed(() =>
    categorySpend(this.store.categories(), this.store.transactions(), this.store.selectedMonth()),
  );

  protected readonly colors = CATEGORY_COLORS;
  protected readonly glyphs = CATEGORY_ICONS;
  protected readonly resolveIcon = resolveIcon;

  protected isCustomColor(color: string): boolean {
    return !this.colors.some((c) => c.value === color);
  }

  protected readonly draft = signal<Draft | null>(null);
  protected readonly nameTaken = computed(() => {
    const draft = this.draft();
    return !!draft && this.store.isCategoryNameTaken(draft.name, draft.id ?? undefined);
  });
  protected readonly canSave = computed(
    () => !!this.draft()?.name.trim() && !this.nameTaken() && this.draft()?.variable != null,
  );

  /** Set while the user picks where to move the transactions of the category being deleted. */
  protected readonly moveTarget = signal<string | null>(null);
  protected readonly canDelete = computed(() => this.store.categories().length > 1);
  protected readonly moveOptions = computed(() =>
    this.store.categories().filter((c) => c.id !== this.draft()?.id),
  );
  protected readonly usageCount = computed(() => {
    const id = this.draft()?.id;
    return (
      this.store.transactions().filter((t) => t.categoryId === id).length +
      this.store.recurring().filter((r) => r.categoryId === id).length +
      this.store.deposits().filter((d) => d.categoryId === id).length
    );
  });

  protected readonly orphanCount = computed(() => this.store.orphanKeywords().length);
  protected readonly orphanDialogOpen = signal(false);

  protected startNew(): void {
    this.moveTarget.set(null);
    this.draft.set({
      id: null,
      name: '',
      icon: CATEGORY_ICONS[0],
      color: CATEGORY_COLORS[0].value,
      variable: null,
    });
  }

  protected edit(id: string): void {
    const category = this.store.categories().find((c) => c.id === id);
    if (category) {
      this.moveTarget.set(null);
      this.draft.set({
        id,
        name: category.name,
        icon: category.icon,
        color: category.color,
        variable: isVariableCategory(category),
      });
    }
  }

  protected patch(changes: Partial<Omit<Draft, 'id'>>): void {
    this.draft.update((d) => (d ? { ...d, ...changes } : d));
  }

  protected save(): void {
    const draft = this.draft();
    if (!draft || !this.canSave()) return;
    const fields = {
      name: draft.name,
      icon: draft.icon,
      color: draft.color,
      variable: draft.variable ?? true,
    };
    if (draft.id) {
      this.store.updateCategory(draft.id, fields);
    } else {
      this.store.addCategory(fields);
    }
    this.moveTarget.set(null);
    this.draft.set(null);
  }

  protected cancel(): void {
    this.draft.set(null);
    this.moveTarget.set(null);
  }

  /** Deletes right away when nothing uses the category; otherwise asks where to move its items. */
  protected requestDelete(): void {
    const id = this.draft()?.id;
    if (!id || !this.canDelete()) return;
    if (this.usageCount() === 0) {
      this.store.deleteCategory(id);
      this.afterDelete();
    } else {
      this.moveTarget.set(this.moveOptions()[0].id);
    }
  }

  protected confirmDelete(): void {
    const id = this.draft()?.id;
    const target = this.moveTarget();
    if (id && target && this.store.deleteCategory(id, target)) this.afterDelete();
  }

  /** Closes the editor and, when the category left keywords behind, asks what to do with them. */
  private afterDelete(): void {
    this.cancel();
    this.orphanDialogOpen.set(this.orphanCount() > 0);
  }
}
