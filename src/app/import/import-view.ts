import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MoneyPipe } from '../data/money.pipe';
import { Store } from '../data/store';
import { TextKey } from '../i18n/en';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Field } from '../ui/field';
import { Undo } from '../ui/undo';
import { RuleApplyBanner } from '../rules/rule-apply';
import { RuleOfferBanner } from '../rules/rule-offer';
import { ColumnMapping, CsvTable, guessMapping, parseCsvTable, rowsFromCsv } from './csv';
import { PreviewRow, prepareImport, summaryLine } from './import-prep';
import { parseMt940 } from './mt940';
import { applyRules, offerFor, RuleOffer } from './rules';
import { ParsedRow, StatementError } from './statement';
import { Button } from '../ui/button';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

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
  imports: [
    Field,
    Button,
    MoneyPipe,
    TPipe,
    RouterLink,
    RuleOfferBanner,
    RuleApplyBanner,
    List,
    ListRow,
  ],
  styleUrl: './import-view.css',
  templateUrl: './import-view.html',
})
export class ImportView {
  private readonly store = inject(Store);
  private readonly i18n = inject(I18n);
  private readonly undo = inject(Undo);

  protected readonly categories = this.store.categories;
  protected readonly fileName = signal<string | null>(null);
  protected readonly error = signal<ErrorText | null>(null);
  /** Number of imported transactions; the message is built in the template. */
  protected readonly done = signal<number | null>(null);
  protected readonly dragging = signal(false);
  /** True while a chosen file is being read, so the drop zone can show progress. */
  protected readonly reading = signal(false);

  /** Set for CSV files; the user can change the guessed columns. */
  protected readonly table = signal<CsvTable | null>(null);
  protected readonly mapping = signal<ColumnMapping>({
    date: -1,
    payee: -1,
    amount: -1,
    purpose: -1,
  });
  protected readonly columns: readonly { key: keyof ColumnMapping; label: TextKey }[] = [
    { key: 'date', label: 'import.columnDate' },
    { key: 'payee', label: 'import.columnPayee' },
    { key: 'amount', label: 'import.columnAmount' },
    { key: 'purpose', label: 'import.columnPurpose' },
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
    this.reading.set(true);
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
    } finally {
      this.reading.set(false);
    }
  }

  protected setColumn(column: keyof ColumnMapping, value: string): void {
    this.mapping.update((m) => ({ ...m, [column]: Number(value) }));
    this.applyMapping();
  }

  protected readonly offer = signal<RuleOffer | null>(null);
  /** After an accepted offer: the saved rule and how many stored transactions it would change. */
  protected readonly saved = signal<{ ruleId: string; count: number } | null>(null);
  protected readonly offerCategory = computed(() => {
    const id = this.offer()?.categoryId;
    return this.categories().find((c) => c.id === id)?.name ?? '';
  });

  protected setCategory(index: number, categoryId: string): void {
    this.saved.set(null);
    const row = this.rows()[index];
    this.rows.update((rows) =>
      rows.map((r, i) => (i === index ? { ...r, categoryId: categoryId || null } : r)),
    );
    const known = new Set(this.categories().map((c) => c.id));
    this.offer.set(
      categoryId && row ? offerFor(this.store.categoryRules(), row, categoryId, known) : null,
    );
  }

  private followUp(ruleId: string | null): void {
    const count = ruleId ? this.store.ruleMatches(ruleId).length : 0;
    this.saved.set(ruleId && count > 0 ? { ruleId, count } : null);
  }

  protected applyToStored(): void {
    const s = this.saved();
    if (!s) return;
    this.saved.set(null);
    this.undo.afterRuleApplied(this.store.applyRuleReversibly(s.ruleId));
  }

  /** Creates the offered rule, or changes the one that matched; rows still open may match it now. */
  protected acceptOffer(text: string): void {
    const offer = this.offer();
    if (!offer) return;
    const ruleId = this.store.applyRuleOffer({ ...offer, text });
    this.followUp(ruleId);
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
      this.store.categoryRules(),
      this.store.categories(),
      this.store.categoryKeywords(),
    );
    this.offer.set(null);
    this.saved.set(null);
    this.rows.set(prepared.rows);
    this.duplicates.set(prepared.duplicates);
    this.credits.set(prepared.credits);
    this.parsed.set(true);
  }

  private reset(): void {
    this.offer.set(null);
    this.saved.set(null);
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
