import { Component, computed, inject, signal } from '@angular/core';
import { MoneyPipe } from '../data/money.pipe';
import { Store } from '../data/store';
import { TextKey } from '../i18n/en';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { ColumnMapping, CsvTable, guessMapping, parseCsvTable, rowsFromCsv } from './csv';
import { PreviewRow, prepareImport, summaryLine } from './import-prep';
import { parseMt940 } from './mt940';
import { ParsedRow, StatementError } from './statement';

interface ErrorText {
  key: string;
  params?: Record<string, string | number>;
}

function errorText(err: unknown): ErrorText | null {
  if (!(err instanceof StatementError)) return null;
  return { key: err.key ?? err.message, params: err.params };
}

@Component({
  selector: 'app-import-view',
  imports: [MoneyPipe, TPipe],
  styleUrl: './import-view.css',
  templateUrl: './import-view.html',
})
export class ImportView {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);

  protected readonly categories = this.store.categories;
  protected readonly fileName = signal<string | null>(null);
  protected readonly error = signal<ErrorText | null>(null);
  /** Number of imported transactions; the message is built in the template. */
  protected readonly done = signal<number | null>(null);
  protected readonly dragging = signal(false);

  /** Set for CSV files; the user can change the guessed columns. */
  protected readonly table = signal<CsvTable | null>(null);
  protected readonly mapping = signal<ColumnMapping>({ date: -1, payee: -1, amount: -1 });
  protected readonly columns: readonly { key: keyof ColumnMapping; label: TextKey }[] = [
    { key: 'date', label: 'import.columnDate' },
    { key: 'payee', label: 'import.columnPayee' },
    { key: 'amount', label: 'import.columnAmount' },
  ];
  protected readonly unreadable = signal(0);

  protected readonly rows = signal<PreviewRow[]>([]);
  private readonly duplicates = signal(0);
  private readonly credits = signal(0);
  protected readonly parsed = signal(false);

  protected readonly summary = computed(() =>
    summaryLine(this.rows().length, this.duplicates(), this.credits(), (key, params) =>
      this.i18n.t(key, params),
    ),
  );
  /** Rows that will be written: those with a category. */
  protected readonly acceptedCount = computed(
    () => this.rows().filter((r) => r.categoryId !== null).length,
  );
  protected readonly ruleCount = computed(() => Object.keys(this.store.importRules()).length);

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
        throw new StatementError('Use a .csv, .sta or .mt940 file.', 'import.errorExtension');
      }
    } catch (err) {
      this.rows.set([]);
      this.parsed.set(false);
      this.error.set(errorText(err) ?? { key: 'import.errorRead' });
    }
  }

  protected setColumn(column: keyof ColumnMapping, value: string): void {
    this.mapping.update((m) => ({ ...m, [column]: Number(value) }));
    this.applyMapping();
  }

  protected setCategory(index: number, categoryId: string): void {
    this.rows.update((rows) =>
      rows.map((row, i) =>
        i === index
          ? { ...row, categoryId: categoryId || null, chosenByHand: categoryId !== '' }
          : row,
      ),
    );
  }

  protected importAll(): void {
    const accepted = this.rows().filter((r) => r.categoryId !== null);
    const added = this.store.importTransactions(
      accepted.map((r) => ({
        amountCents: r.amountCents,
        categoryId: r.categoryId!,
        date: r.date,
        payee: r.payee,
        chosenByHand: r.chosenByHand,
      })),
    );
    this.reset();
    this.done.set(added);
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
      this.error.set(errorText(err));
    }
  }

  private show(parsed: readonly ParsedRow[]): void {
    const prepared = prepareImport(
      parsed,
      this.store.transactions(),
      this.store.importRules(),
      this.store.categories(),
      this.store.categoryKeywords(),
    );
    this.rows.set(prepared.rows);
    this.duplicates.set(prepared.duplicates);
    this.credits.set(prepared.credits);
    this.parsed.set(true);
  }

  private reset(): void {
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
