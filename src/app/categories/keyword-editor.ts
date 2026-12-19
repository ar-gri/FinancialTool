import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Store } from '../data/store';
import { TPipe } from '../i18n/t.pipe';
import { Button } from '../ui/button';

/** Shows the keywords of one category and lets the user add, edit and remove them. */
@Component({
  selector: 'app-keyword-editor',
  imports: [Button, TPipe],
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

  protected addKeyword(field: HTMLInputElement): void {
    if (!field.value.trim()) return;
    const added = this.store.addKeyword(this.categoryId(), field.value);
    this.keywordRejected.set(!added);
    if (added) field.value = '';
  }

  /** Renames a keyword; a blank or taken word is rejected and the field shows the old one again. */
  protected editKeyword(word: string, field: HTMLInputElement): void {
    const changed = this.store.updateKeyword(this.categoryId(), word, field.value);
    this.keywordRejected.set(!changed && field.value.trim() !== word);
    if (!changed) field.value = word;
  }

  protected removeKeyword(word: string): void {
    this.store.removeKeyword(this.categoryId(), word);
  }
}
