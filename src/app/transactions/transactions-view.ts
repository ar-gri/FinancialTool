import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, ParamMap } from '@angular/router';
import { parseEuros } from '../budgets/parse-euros';
import { MoneyPipe } from '../data/money.pipe';
import { MAX_SPLIT_PARTS, isValidSplit, splitRemainder } from '../data/split';
import { isVariableCategory } from '../data/selectors';
import { STORAGE } from '../data/storage';
import { Store } from '../data/store';
import { sheetDragOffset, shouldCloseSheet } from '../swipe';
import {
  activeCriteria,
  EMPTY_FILTER,
  filterTransactions,
  TransactionFilter,
  toRows,
} from '../data/transaction-filter';
import { I18n } from '../i18n/i18n';
import { offerFor, RuleOffer } from '../import/rules';
import { RuleApplyBanner } from '../rules/rule-apply';
import { RuleOfferBanner } from '../rules/rule-offer';
import { TPipe } from '../i18n/t.pipe';
import { DatePicker } from '../ui/date-picker';
import { Icon } from '../ui/icon';
import { Skeleton } from '../ui/skeleton';
import { Undo } from '../ui/undo';
import { Button } from '../ui/button';

/** Rows per table page. */
export const PAGE_SIZE = 20;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The split editor: one line per part, the amounts as the user typed them. */
interface SplitDraft {
  id: string;
  note: string;
  totalCents: number;
  parts: { categoryId: string; amount: string }[];
}

const toText = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

/** The filter a link carries as `from`, `to`, `kind`, `fixed` and `category` query parameters; anything invalid is ignored. */
function filterFromQuery(
  query: ParamMap,
  fixedIds: readonly string[],
  categoryIds: readonly string[],
): TransactionFilter {
  const day = (key: string) => {
    const value = query.get(key);
    return value !== null && DAY.test(value) ? value : null;
  };
  const kind = query.get('kind');
  return {
    ...EMPTY_FILTER,
    from: day('from'),
    to: day('to'),
    categoryId: categoryIds.includes(query.get('category') ?? '') ? query.get('category') : null,
    kind: kind === 'expense' || kind === 'income' ? kind : null,
    excludeCategoryIds: query.get('fixed') === 'exclude' ? fixedIds : null,
  };
}

@Component({
  selector: 'app-transactions-view',
  imports: [Button, Skeleton, DatePicker, Icon, MoneyPipe, TPipe, RuleOfferBanner, RuleApplyBanner],
  styleUrl: './transactions-view.css',
  templateUrl: './transactions-view.html',
  host: {
    '(document:click)': 'closePicker($event)',
    '(document:keydown.escape)':
      'closePickerOnEscape(); closeReceipt(); cancelDelete(); cancelSplit(); closeDetail()',
  },
})
export class TransactionsView {
  private readonly store = inject(Store);
  protected readonly loading = this.store.loading;
  private readonly i18n = inject(I18n);
  private readonly undo = inject(Undo);
  private readonly storage = inject(STORAGE);
  private readonly injector = inject(Injector);
  private readonly table = viewChild<ElementRef<HTMLElement>>('table');

  /** Whether this platform can display stored receipts; the button is hidden when it cannot. */
  protected readonly canShowReceipts = !!this.storage.receiptUrl;
  /** URL of the receipt shown in the viewer, or null when the viewer is closed. */
  protected readonly receiptUrl = signal<string | null>(null);

  protected readonly categories = this.store.categories;
  /** The filter fields stay folded away until the user opens them; active criteria show as chips. */
  protected readonly filterOpen = signal(false);
  /** Starts with the criteria a link brought along, such as the month from the overview. */
  protected readonly filter = signal<TransactionFilter>(
    filterFromQuery(
      inject(ActivatedRoute).snapshot.queryParamMap,
      this.store
        .categories()
        .filter((c) => !isVariableCategory(c))
        .map((c) => c.id),
      this.store.categories().map((c) => c.id),
    ),
  );
  /** The typed amount bounds, kept apart from the parsed filter so an invalid text stays visible. */
  protected readonly minText = signal('');
  protected readonly maxText = signal('');
  protected readonly invalidAmount = signal<'min' | 'max' | null>(null);

  protected readonly rows = computed(() =>
    filterTransactions(toRows(this.store.transactions(), this.store.deposits()), this.filter()),
  );
  private readonly requestedPage = signal(1);
  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.rows().length / PAGE_SIZE)),
  );
  /** The requested page, clamped so deleting rows never leaves the user on an empty page. */
  protected readonly page = computed(() => Math.min(this.requestedPage(), this.pageCount()));
  protected readonly pageRows = computed(() =>
    this.rows().slice((this.page() - 1) * PAGE_SIZE, this.page() * PAGE_SIZE),
  );
  protected readonly pageNumbers = computed(() =>
    Array.from({ length: this.pageCount() }, (_, i) => i + 1),
  );
  protected readonly pickerOpen = signal(false);
  protected readonly selection = signal<ReadonlySet<string>>(new Set());
  /** Selected ids that are still in the filtered result; bulk actions never touch hidden rows. */
  protected readonly selectedIds = computed(() =>
    this.rows()
      .filter((t) => this.selection().has(t.id))
      .map((t) => t.id),
  );
  /** Selected ids the user may delete: entries added by hand, never ones that came from the bank. */
  protected readonly deletableIds = computed(() =>
    this.rows()
      .filter((t) => t.deletable && this.selection().has(t.id))
      .map((t) => t.id),
  );
  protected readonly allSelected = computed(
    () => this.rows().length > 0 && this.selectedIds().length === this.rows().length,
  );
  /** The selected ids the delete button was clicked for; the confirmation lapses when they change. */
  private readonly armedFor = signal<string | null>(null);
  protected readonly confirming = computed(
    () => this.deletableIds().length > 0 && this.armedFor() === this.armKey(),
  );

  protected readonly chips = computed(() => {
    const f = this.filter();
    const money = new MoneyPipe();
    const names = new Map(this.categories().map((c) => [c.id, c.name]));
    const label: Record<keyof TransactionFilter, string> = {
      text: this.i18n.t('transactions.chipText', { value: f.text.trim() }),
      categoryId: this.i18n.t('transactions.chipCategory', {
        name: names.get(f.categoryId ?? '') ?? this.i18n.t('transactions.unknownLower'),
      }),
      minCents: this.i18n.t('transactions.chipMin', { amount: money.transform(f.minCents ?? 0) }),
      maxCents: this.i18n.t('transactions.chipMax', { amount: money.transform(f.maxCents ?? 0) }),
      from: this.i18n.t('transactions.chipFrom', { date: f.from ?? '' }),
      to: this.i18n.t('transactions.chipTo', { date: f.to ?? '' }),
      excludeCategoryIds: this.i18n.t('transactions.chipNoFixed'),
      kind: this.i18n.t(
        f.kind === 'income' ? 'transactions.chipIncome' : 'transactions.chipExpenses',
      ),
    };
    return activeCriteria(f).map((key) => ({ key, label: label[key] }));
  });

  /** Closes the page list on any click outside the pager's page picker. */
  protected closePicker(event: Event): void {
    if (!this.pickerOpen()) return;
    if (!(event.target instanceof Element) || !event.target.closest('.page-picker')) {
      this.pickerOpen.set(false);
    }
  }

  protected closePickerOnEscape(): void {
    if (this.pickerOpen()) this.pickerOpen.set(false);
  }

  protected pick(page: number): void {
    this.goTo(page);
    this.pickerOpen.set(false);
  }

  /** Changes the page from the pager below the table and brings the start of the new page into view. */
  protected goTo(page: number): void {
    const target = Math.min(Math.max(1, page), this.pageCount());
    if (target === this.page()) return;
    this.requestedPage.set(target);
    afterNextRender(() => this.scrollToTable(), { injector: this.injector });
  }

  private scrollToTable(): void {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    this.table()?.nativeElement.scrollIntoView?.({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  protected categoryOf(id: string | null) {
    return id === null ? undefined : this.categories().find((c) => c.id === id);
  }

  protected setText(text: string): void {
    this.patch({ text });
  }

  protected setCategory(id: string): void {
    this.patch({ categoryId: id || null });
  }

  protected setDay(key: 'from' | 'to', value: string): void {
    this.patch({ [key]: DAY.test(value) ? value : null });
  }

  protected setAmount(key: 'min' | 'max', text: string): void {
    (key === 'min' ? this.minText : this.maxText).set(text);
    const cents = text.trim() === '' ? null : parseEuros(text);
    const bad = text.trim() !== '' && cents === null;
    this.invalidAmount.update((now) => (bad ? key : now === key ? null : now));
    this.patch(key === 'min' ? { minCents: cents } : { maxCents: cents });
  }

  protected clear(key: keyof TransactionFilter): void {
    if (key === 'minCents') this.setAmount('min', '');
    else if (key === 'maxCents') this.setAmount('max', '');
    else this.patch({ [key]: EMPTY_FILTER[key] });
  }

  protected clearAll(): void {
    this.filter.set(EMPTY_FILTER);
    this.minText.set('');
    this.maxText.set('');
    this.invalidAmount.set(null);
    this.requestedPage.set(1);
  }

  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected toggleExpanded(id: string): void {
    const next = new Set(this.expanded());
    if (!next.delete(id)) next.add(id);
    this.expanded.set(next);
  }

  protected toggle(id: string): void {
    this.selection.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected toggleAll(): void {
    this.selection.set(this.allSelected() ? new Set() : new Set(this.rows().map((t) => t.id)));
  }

  protected recategorize(categoryId: string, select: HTMLSelectElement): void {
    this.offer.set(null);
    this.saved.set(null);
    if (categoryId)
      this.undo.afterRecategorize(
        this.store.recategorizeReversibly(this.selectedIds(), categoryId),
      );
    select.value = '';
  }

  protected async openReceipt(receipt: string): Promise<void> {
    try {
      this.receiptUrl.set((await this.storage.receiptUrl?.(receipt)) ?? null);
    } catch (err) {
      console.error('Opening the receipt failed', err);
    }
  }

  protected closeReceipt(): void {
    this.receiptUrl.set(null);
  }

  /** The rule offered after the category of one row changed; `null` when none applies. */
  protected readonly offer = signal<RuleOffer | null>(null);
  protected readonly offerCategory = computed(() => {
    const id = this.offer()?.categoryId;
    return this.categories().find((c) => c.id === id)?.name ?? '';
  });

  protected setRowCategory(id: string, categoryId: string): void {
    this.offer.set(null);
    this.saved.set(null);
    if (!categoryId) return;
    const row = this.rows().find((t) => t.id === id);
    if (this.store.setTransactionsCategory([id], categoryId) === 0 || !row) return;
    const known = new Set(this.categories().map((c) => c.id));
    this.offer.set(
      offerFor(
        this.store.categoryRules(),
        { payee: row.note, purpose: row.purpose },
        categoryId,
        known,
      ),
    );
  }

  /** After an accepted offer: the saved rule and how many other stored transactions it would change. */
  protected readonly saved = signal<{ ruleId: string; count: number } | null>(null);

  protected acceptOffer(text: string): void {
    const offer = this.offer();
    const ruleId = offer ? this.store.applyRuleOffer({ ...offer, text }) : null;
    const count = ruleId ? this.store.ruleMatches(ruleId).length : 0;
    this.saved.set(ruleId && count > 0 ? { ruleId, count } : null);
    this.offer.set(null);
  }

  protected applyToStored(): void {
    const s = this.saved();
    if (!s) return;
    this.saved.set(null);
    this.undo.afterRuleApplied(this.store.applyRuleReversibly(s.ruleId));
  }

  protected readonly splitting = signal<SplitDraft | null>(null);
  protected readonly maxParts = MAX_SPLIT_PARTS;
  /** The typed amounts in cents; `null` for a part whose text is not a positive amount. */
  private readonly partCents = computed(() =>
    (this.splitting()?.parts ?? []).map((p) => {
      const cents = parseEuros(p.amount);
      return cents !== null && cents > 0 ? cents : null;
    }),
  );
  /** What is left of the total after the typed parts; negative when they exceed it. */
  protected readonly splitRemainder = computed(() =>
    splitRemainder(
      this.splitting()?.totalCents ?? 0,
      this.partCents().map((cents) => ({ amountCents: cents ?? 0 })),
    ),
  );
  protected readonly splitValid = computed(() => {
    const draft = this.splitting();
    if (!draft) return false;
    const cents = this.partCents();
    const parts = draft.parts.map((p, i) => ({
      categoryId: p.categoryId,
      amountCents: cents[i] ?? 0,
    }));
    return parts.every((p) => p.categoryId !== '') && isValidSplit(draft.totalCents, parts);
  });

  /** Whether the transaction in the editor already carries a split, so the editor offers to remove it. */
  protected readonly hasStoredSplit = computed(() => {
    const draft = this.splitting();
    return !!draft && !!this.rows().find((r) => r.id === draft.id)?.splits;
  });

  protected startSplit(id: string): void {
    const row = this.rows().find((t) => t.id === id);
    if (!row || row.kind !== 'expense') return;
    const totalCents = -row.amountCents;
    const first = row.categoryId ?? this.categories()[0]?.id ?? '';
    const other = this.categories().find((c) => c.id !== first)?.id ?? first;
    this.saved.set(null);
    this.offer.set(null);
    this.splitting.set({
      id,
      note: row.note,
      totalCents,
      parts: row.splits
        ? row.splits.map((p) => ({ categoryId: p.categoryId, amount: toText(p.amountCents) }))
        : [
            { categoryId: first, amount: toText(totalCents) },
            { categoryId: other, amount: '' },
          ],
    });
  }

  private patchSplit(change: (draft: SplitDraft) => SplitDraft): void {
    this.splitting.update((draft) => (draft ? change(draft) : draft));
  }

  protected setPartCategory(index: number, categoryId: string): void {
    this.patchSplit((d) => ({
      ...d,
      parts: d.parts.map((p, i) => (i === index ? { ...p, categoryId } : p)),
    }));
  }

  protected setPartAmount(index: number, amount: string): void {
    this.patchSplit((d) => ({
      ...d,
      parts: d.parts.map((p, i) => (i === index ? { ...p, amount } : p)),
    }));
  }

  /** Adds a part that starts with what the others leave over. */
  protected addPart(): void {
    const left = this.splitRemainder();
    this.patchSplit((d) =>
      d.parts.length >= MAX_SPLIT_PARTS
        ? d
        : {
            ...d,
            parts: [
              ...d.parts,
              { categoryId: this.categories()[0]?.id ?? '', amount: left > 0 ? toText(left) : '' },
            ],
          },
    );
  }

  protected removePart(index: number): void {
    this.patchSplit((d) =>
      d.parts.length <= 2 ? d : { ...d, parts: d.parts.filter((_, i) => i !== index) },
    );
  }

  protected saveSplit(): void {
    const draft = this.splitting();
    if (!draft || !this.splitValid()) return;
    const cents = this.partCents();
    const ok = this.store.splitTransaction(
      draft.id,
      draft.parts.map((p, i) => ({ categoryId: p.categoryId, amountCents: cents[i] ?? 0 })),
    );
    if (ok) this.splitting.set(null);
  }

  protected unsplit(): void {
    const draft = this.splitting();
    if (draft && this.store.splitTransaction(draft.id, null)) this.splitting.set(null);
  }

  protected cancelSplit(): void {
    this.splitting.set(null);
    this.resetSplitDrag();
  }

  /** Pixels the split sheet is dragged down while a finger holds it. */
  protected readonly splitDrag = signal(0);
  protected readonly splitDragging = signal(false);
  private splitStartY: number | null = null;

  private resetSplitDrag(): void {
    this.splitStartY = null;
    this.splitDragging.set(false);
    this.splitDrag.set(0);
  }

  protected onSplitTouchStart(event: TouchEvent): void {
    const sheet = event.currentTarget as HTMLElement;
    // A scrolled sheet keeps the gesture for scrolling.
    const canDrag = event.touches.length === 1 && sheet.scrollTop <= 0;
    this.splitStartY = canDrag ? event.touches[0].clientY : null;
    this.splitDrag.set(0);
  }

  protected onSplitTouchMove(event: TouchEvent): void {
    if (this.splitStartY === null) return;
    const sheet = event.currentTarget as HTMLElement;
    const dy = event.touches[0].clientY - this.splitStartY;
    if (sheet.scrollTop > 0 || (dy < 0 && !this.splitDragging())) {
      this.resetSplitDrag();
      return;
    }
    this.splitDragging.set(true);
    this.splitDrag.set(sheetDragOffset(dy));
  }

  protected onSplitTouchEnd(): void {
    const close = this.splitDragging() && shouldCloseSheet(this.splitDrag());
    this.resetSplitDrag();
    if (close) this.cancelSplit();
  }

  protected onSplitBackdrop(event: Event): void {
    if (event.target === event.currentTarget) this.cancelSplit();
  }

  private isPhone(): boolean {
    return window.matchMedia?.('(max-width: 1023.98px)')?.matches ?? false;
  }

  /** The row whose detail view is open; phones open it by tapping a card. */
  protected readonly detailId = signal<string | null>(null);
  protected readonly detailRow = computed(() => {
    const id = this.detailId();
    return id ? (this.rows().find((t) => t.id === id) ?? null) : null;
  });

  /** A tap on a card opens its detail view, unless it hit a control of its own. */
  protected onRowClick(event: Event, id: string): void {
    const target = event.target as Element | null;
    if (!this.isPhone() || target?.closest('button, input, select, textarea, a')) return;
    this.openDetail(id);
  }

  protected openDetail(id: string): void {
    this.detailId.set(id);
    afterNextRender(
      () => document.querySelector<HTMLElement>('[data-testid="row-detail"] button')?.focus(),
      { injector: this.injector },
    );
  }

  protected closeDetail(): void {
    this.detailId.set(null);
  }

  protected onDetailBackdrop(event: Event): void {
    if (event.target === event.currentTarget) this.closeDetail();
  }

  protected detailSplit(): void {
    const id = this.detailId();
    this.detailId.set(null);
    if (id) this.startSplit(id);
  }

  protected detailDelete(): void {
    const id = this.detailId();
    this.detailId.set(null);
    if (id) this.askDelete(id);
  }

  /** The row whose bin was tapped; the dialog asks before it is deleted. */
  protected readonly pendingDelete = signal<{ id: string; note: string } | null>(null);

  protected askDelete(id: string): void {
    const row = this.rows().find((t) => t.id === id);
    if (row?.deletable) this.pendingDelete.set({ id, note: row.note });
  }

  protected cancelDelete(): void {
    this.pendingDelete.set(null);
  }

  protected confirmDelete(): void {
    const pending = this.pendingDelete();
    if (!pending) return;
    this.pendingDelete.set(null);
    this.saved.set(null);
    this.undo.afterDelete(this.store.deleteReversibly([pending.id]));
    this.selection.update((set) => new Set([...set].filter((id) => id !== pending.id)));
  }

  /** A tap beside the dialog cancels; taps inside it do not. */
  protected onDeleteBackdrop(event: Event): void {
    if (event.target === event.currentTarget) this.cancelDelete();
  }

  protected arm(): void {
    if (this.deletableIds().length === 0) return;
    this.armedFor.set(this.armKey());
  }

  protected cancel(): void {
    this.armedFor.set(null);
  }

  protected deleteSelected(): void {
    this.saved.set(null);
    if (!this.confirming()) return;
    const deleted = new Set(this.deletableIds());
    this.undo.afterDelete(this.store.deleteReversibly([...deleted]));
    this.armedFor.set(null);
    this.selection.update((set) => new Set([...set].filter((id) => !deleted.has(id))));
  }

  private armKey(): string {
    return [...this.deletableIds()].sort().join('\n');
  }

  private patch(change: Partial<TransactionFilter>): void {
    this.filter.update((f) => ({ ...f, ...change }));
    this.requestedPage.set(1);
  }
}
