import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Store } from '../data/store';
import { TPipe } from '../i18n/t.pipe';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

/** Shows the keywords of one category and lets the user add, edit and remove them. */
@Component({
  selector: 'app-keyword-editor',
  imports: [Field, Button, TPipe, List, ListRow],
  styleUrl: './keyword-editor.css',
  templateUrl: './keyword-editor.html',
})
export class KeywordEditor {
  private readonly store = inject(Store);

  readonly categoryId = input.required<string>();

  protected readonly keywords = computed(
    () => this.store.categoryKeywords()[this.categoryId()] ?? [],
  );
  protected readonly keywordRejected = signal(false);

  constructor() {
    effect(() => {
      this.categoryId();
      this.keywordRejected.set(false);
    });
  }

  protected addKeyword(field: Field): void {
    const text = field.nativeElement.value;
    if (!text.trim()) return;
    const added = this.store.addKeyword(this.categoryId(), text);
    this.keywordRejected.set(!added);
    if (added) field.reset();
  }

  /** Renames a keyword; a blank or taken word is rejected and the field shows the old one again. */
  protected editKeyword(word: string, field: Field): void {
    const text = field.nativeElement.value;
    const changed = this.store.updateKeyword(this.categoryId(), word, text);
    this.keywordRejected.set(!changed && text.trim() !== word);
    if (!changed) field.reset(word);
  }

  protected removeKeyword(word: string): void {
    this.store.removeKeyword(this.categoryId(), word);
  }
}
