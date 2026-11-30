import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MoneyPipe } from '../data/money.pipe';
import { Store } from '../data/store';
import { ColumnMapping, CsvTable, guessMapping, parseCsvTable, rowsFromCsv } from './csv';
import { PreviewRow, prepareImport, summaryLine } from './import-prep';
import { parseMt940 } from './mt940';
import { applyRules, findRule } from './rules';
import { ParsedRow, StatementError } from './statement';

/** A rule the user is asked to create or change after picking a category for a row. */
interface RuleOffer {
  /** Id of the rule to change; `null` offers a new rule. */
  ruleId: string | null;
  /** What the rule looks for: the row's payee, or the text of the rule to change. */
  text: string;
  categoryId: string;
}

@Component({
  selector: 'app-import-view',
  imports: [MoneyPipe, RouterLink],
  styleUrl: './import-view.css',
  templateUrl: './import-view.html',
})
export class ImportView {
  private readonly store = inject(Store);

  protected readonly categories = this.store.categories;
  protected readonly fileName = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<string | null>(null);
  protected readonly dragging = signal(false);

  /** Set for CSV files; the user can change the guessed columns. */
  protected readonly table = signal<CsvTable | null>(null);
  protected readonly mapping = signal<ColumnMapping>({
    date: -1,
    payee: -1,
    amount: -1,
    purpose: -1,
  });
  protected readonly columns: readonly { key: keyof ColumnMapping; label: string }[] = [
    { key: 'date', label: 'DATE COLUMN' },
    { key: 'payee', label: 'PAYEE COLUMN' },
    { key: 'amount', label: 'AMOUNT COLUMN' },
    { key: 'purpose', label: 'PURPOSE COLUMN (OPTIONAL)' },
  ];
  protected readonly unreadable = signal(0);

  protected readonly rows = signal<PreviewRow[]>([]);
  private readonly duplicates = signal(0);
  private readonly credits = signal(0);
  protected readonly parsed = signal(false);

  protected readonly summary = computed(() =>
    summaryLine(this.rows().length, this.duplicates(), this.credits()),
  );
  /** Rows that will be written: those with a category. */
  protected readonly acceptedCount = computed(
    () => this.rows().filter((r) => r.categoryId !== null).length,
  );
  protected readonly ruleCount = computed(() => this.store.categoryRules().length);

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) void this.loadFile(file);
  }

  protected onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void this.loadFile(file);
    // Allows picking the same file again after an import.
    input.value = '';
  }

  /** Reads a file and shows its preview, or an error. Nothing is written to the store. */
  async loadFile(file: File): Promise<void> {
    this.reset();
    this.fileName.set(file.name);
    const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    try {
      const text = await file.text();
      if (extension === '.csv') {
        const table = parseCsvTable(text);
        this.table.set(table);
        this.mapping.set(guessMapping(table.header));
        this.applyMapping();
      } else if (['.sta', '.mt940', '.940'].includes(extension)) {
        this.show(parseMt940(text));
      } else {
        throw new StatementError('Use a .csv, .sta or .mt940 file.');
      }
    } catch (err) {
      this.rows.set([]);
      this.parsed.set(false);
      this.error.set(err instanceof StatementError ? err.message : 'The file could not be read.');
    }
  }

  protected setColumn(column: keyof ColumnMapping, value: string): void {
    this.mapping.update((m) => ({ ...m, [column]: Number(value) }));
    this.applyMapping();
  }

  protected readonly offer = signal<RuleOffer | null>(null);
  protected readonly offerCategory = computed(() => {
    const id = this.offer()?.categoryId;
    return this.categories().find((c) => c.id === id)?.name ?? '';
  });

  protected setCategory(index: number, categoryId: string): void {
    const row = this.rows()[index];
    this.rows.update((rows) =>
      rows.map((r, i) => (i === index ? { ...r, categoryId: categoryId || null } : r)),
    );
    this.offer.set(categoryId && row ? this.offerFor(row, categoryId) : null);
  }

  /** Creates the offered rule, or changes the category of the rule that matched the row. */
  protected acceptOffer(): void {
    const offer = this.offer();
    if (!offer) return;
    const existing = this.store.categoryRules().find((r) => r.id === offer.ruleId);
    if (existing) {
      this.store.updateRule(existing.id, { ...existing, categoryId: offer.categoryId });
    } else {
      this.store.addRule({ field: 'payee', text: offer.text, categoryId: offer.categoryId });
    }
    // Rows still without a category may match the new rule.
    const known = new Set(this.categories().map((c) => c.id));
    this.rows.update((rows) =>
      rows.map((r) =>
        r.categoryId === null
          ? { ...r, categoryId: applyRules(this.store.categoryRules(), r, known) }
          : r,
      ),
    );
    this.offer.set(null);
  }

  /**
   * Offers to change the rule that matches the row when it sets another category, otherwise to
   * create a payee rule. No offer without a payee, or when a rule already gives that category.
   */
  private offerFor(row: PreviewRow, categoryId: string): RuleOffer | null {
    const known = new Set(this.categories().map((c) => c.id));
    const matching = findRule(this.store.categoryRules(), row, known);
    if (matching) {
      return matching.categoryId === categoryId
        ? null
        : { ruleId: matching.id, text: matching.text, categoryId };
    }
    const text = row.payee.trim();
    return text ? { ruleId: null, text, categoryId } : null;
  }

  protected importAll(): void {
    const accepted = this.rows().filter((r) => r.categoryId !== null);
    const added = this.store.importTransactions(
      accepted.map((r) => ({
        amountCents: r.amountCents,
        categoryId: r.categoryId!,
        date: r.date,
        payee: r.payee,
      })),
    );
    this.reset();
    this.done.set(`Imported ${added} ${added === 1 ? 'transaction' : 'transactions'}.`);
  }

  private applyMapping(): void {
    const table = this.table();
    if (!table) return;
    try {
      const { rows, skipped } = rowsFromCsv(table, this.mapping());
      this.error.set(null);
      this.unreadable.set(skipped);
      this.show(rows);
    } catch (err) {
      // An incomplete mapping is not a failure: the selects stay open until all three are set.
      this.rows.set([]);
      this.parsed.set(false);
      this.error.set(err instanceof StatementError ? err.message : null);
    }
  }

  private show(parsed: readonly ParsedRow[]): void {
    const prepared = prepareImport(
      parsed,
      this.store.transactions(),
      this.store.categoryRules(),
      this.store.categories(),
    );
    this.offer.set(null);
    this.rows.set(prepared.rows);
    this.duplicates.set(prepared.duplicates);
    this.credits.set(prepared.credits);
    this.parsed.set(true);
  }

  private reset(): void {
    this.offer.set(null);
    this.fileName.set(null);
    this.error.set(null);
    this.done.set(null);
    this.table.set(null);
    this.unreadable.set(0);
    this.rows.set([]);
    this.duplicates.set(0);
    this.credits.set(0);
    this.parsed.set(false);
  }
}
