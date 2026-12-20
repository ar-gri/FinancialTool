import { Component, computed, inject, output, signal } from '@angular/core';
import { Store } from '../data/store';
import { TPipe } from '../i18n/t.pipe';
import { Dialog } from '../ui/dialog';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

/** Marks the "remove this keyword" choice in a keyword's category select. */
const REMOVE = '__remove__';

/**
 * Lists the keywords whose category was deleted and lets the user remove them all, move them all
 * to one category, or settle each one on its own. Settled keywords leave the list at once.
 */
@Component({
  selector: 'app-orphan-keywords-dialog',
  imports: [Field, Button, Dialog, TPipe, List, ListRow],
  styleUrl: './orphan-keywords-dialog.css',
  templateUrl: './orphan-keywords-dialog.html',
})
export class OrphanKeywordsDialog {
  private readonly store = inject(Store);

  protected readonly keywords = this.store.orphanKeywords;
  protected readonly categories = this.store.categories;
  protected readonly moveTarget = signal<string | null>(null);
  protected readonly target = computed(() => this.moveTarget() ?? this.categories()[0]?.id ?? null);
  protected readonly removeChoice = REMOVE;

  readonly closed = output<void>();

  protected removeAll(): void {
    this.store.removeOrphanKeywords();
    this.closed.emit();
  }

  protected moveAll(): void {
    const target = this.target();
    if (target && this.store.moveOrphanKeywords(target) > 0) this.closed.emit();
  }

  protected assign(word: string, choice: string): void {
    if (!choice) return;
    this.store.assignOrphanKeyword(word, choice === REMOVE ? null : choice);
    if (this.keywords().length === 0) this.closed.emit();
  }
}
