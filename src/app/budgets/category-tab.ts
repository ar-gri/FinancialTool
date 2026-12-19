import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '../categories/category-options';
import { KeywordEditor } from '../categories/keyword-editor';
import { isVariableCategory } from '../data/selectors';
import { Store } from '../data/store';
import { TPipe } from '../i18n/t.pipe';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { resolveIcon } from '../ui/icons';
import { Button } from '../ui/button';

/**
 * The "Category" tab of the budget dialog: name, color and icon of one category with a live
 * preview, plus its keywords. With `categoryId` `null` it creates a new category. The cost type
 * is not edited here; it stays on the budget tab and a new category starts as variable.
 */
@Component({
  selector: 'app-category-tab',
  imports: [Field, Button, Icon, KeywordEditor, TPipe],
  styleUrl: './category-tab.css',
  templateUrl: './category-tab.html',
})
export class CategoryTab {
  private readonly store = inject(Store);

  readonly categoryId = input.required<string | null>();
  /** Emitted after a new category was created. */
  readonly created = output<void>();

  protected readonly colors = CATEGORY_COLORS;
  protected readonly glyphs = CATEGORY_ICONS;
  protected readonly resolveIcon = resolveIcon;

  protected readonly name = signal('');
  protected readonly icon = signal<string>(CATEGORY_ICONS[0]);
  protected readonly color = signal<string>(CATEGORY_COLORS[0].value);

  protected readonly nameTaken = computed(() =>
    this.store.isCategoryNameTaken(this.name(), this.categoryId() ?? undefined),
  );
  protected readonly canSave = computed(() => !!this.name().trim() && !this.nameTaken());

  constructor() {
    // Load the working copy only when the id changes; other store updates (a limit, a keyword)
    // must not overwrite an unsaved draft.
    effect(() => {
      const id = this.categoryId();
      const category = untracked(() => this.store.categories().find((c) => c.id === id));
      if (!category) return;
      this.name.set(category.name);
      this.icon.set(category.icon);
      this.color.set(category.color);
    });
  }

  protected isCustomColor(color: string): boolean {
    return !this.colors.some((c) => c.value === color);
  }

  protected save(): void {
    if (!this.canSave()) return;
    const id = this.categoryId();
    const fields = { name: this.name(), icon: this.icon(), color: this.color() };
    if (id) {
      const category = this.store.categories().find((c) => c.id === id);
      if (!category) return;
      this.store.updateCategory(id, { ...fields, variable: isVariableCategory(category) });
    } else if (this.store.addCategory({ ...fields, variable: true })) {
      this.created.emit();
    }
  }
}
