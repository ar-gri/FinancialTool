import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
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
import { tapHaptic } from '../ui/haptics';
import { Icon } from '../ui/icon';
import { Skeleton } from '../ui/skeleton';
import { Undo } from '../ui/undo';
import {
  isHorizontalDrag,
  LONG_PRESS_MS,
  PRESS_SLOP,
  reachedThreshold,
  rowSwipeAction,
  rowSwipeOffset,
} from './row-swipe';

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
  imports: [Skeleton, DatePicker, Icon, MoneyPipe, TPipe, RuleOfferBanner, RuleApplyBanner],
  styleUrl: './transactions-view.css',
  templateUrl: './transactions-view.html',
  host: {
    '(document:click)': 'closePicker($event)',
    '(document:keydown.escape)':
      'closePickerOnEscape(); closeReceipt(); cancelDelete(); cancelSplit(); closeSheet()',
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
  }

  protected onSplitBackdrop(event: Event): void {
    if (event.target === event.currentTarget) this.cancelSplit();
  }

  /** Whether the swipe directions are swapped in the settings. */
  private readonly swapped = computed(() => this.store.settings().swipeSwap === true);

  /** The row being dragged, how far, and whether the drag has reached the action threshold. */
  protected readonly drag = signal<{
    id: string;
    x: number;
    action: 'delete' | 'category' | null;
    armed: boolean;
  } | null>(null);
  private touch: {
    id: string;
    x: number;
    y: number;
    deletable: boolean;
    horizontal: boolean;
    pressed: boolean;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  /** The actions sheet of a row: the long-press menu, or the category picker a swipe opens. */
  protected readonly sheet = signal<{ id: string; mode: 'menu' | 'category' } | null>(null);
  protected readonly sheetRow = computed(() => {
    const sheet = this.sheet();
    return sheet ? (this.rows().find((t) => t.id === sheet.id) ?? null) : null;
  });

  private isPhone(): boolean {
    return window.matchMedia?.('(max-width: 1023.98px)')?.matches ?? false;
  }

  /** Whether rows handle swipes; wider screens keep the tab swipe over the list. */
  protected readonly phone = signal(this.isPhone());
  private readonly phoneQuery = window.matchMedia?.('(max-width: 1023.98px)');
  private readonly onPhoneChange = () => this.phone.set(this.isPhone());

  constructor() {
    this.phoneQuery?.addEventListener?.('change', this.onPhoneChange);
    inject(DestroyRef).onDestroy(() =>
      this.phoneQuery?.removeEventListener?.('change', this.onPhoneChange),
    );
  }

  protected onRowTouchStart(event: TouchEvent, id: string, deletable: boolean): void {
    this.endTouch();
    const point = event.touches[0];
    const target = event.target as Element | null;
    if (
      !point ||
      event.touches.length !== 1 ||
      !this.isPhone() ||
      target?.closest('input, select, textarea')
    )
      return;
    const timer = setTimeout(() => {
      if (!this.touch || this.touch.horizontal) return;
      this.touch.pressed = true;
      tapHaptic();
      this.openSheet(id, 'menu');
    }, LONG_PRESS_MS);
    this.touch = {
      id,
      x: point.clientX,
      y: point.clientY,
      deletable,
      horizontal: false,
      pressed: false,
      timer,
    };
  }

  protected onRowTouchMove(event: TouchEvent): void {
    const touch = this.touch;
    const point = event.touches[0];
    if (!touch || !point || touch.pressed) return;
    const dx = point.clientX - touch.x;
    const dy = point.clientY - touch.y;
    if (!touch.horizontal) {
      if (Math.abs(dy) > PRESS_SLOP && !isHorizontalDrag(dx, dy)) return this.endTouch();
      if (!isHorizontalDrag(dx, dy)) return;
      touch.horizontal = true;
      clearTimeout(touch.timer);
    }
    const armed = reachedThreshold(dx, this.swapped(), touch.deletable);
    if (armed && !this.drag()?.armed) tapHaptic();
    this.drag.set({
      id: touch.id,
      x: rowSwipeOffset(dx, this.swapped(), touch.deletable),
      action: rowSwipeAction(dx, this.swapped(), touch.deletable),
      armed,
    });
  }

  protected onRowTouchEnd(): void {
    const drag = this.drag();
    const id = this.touch?.id;
    this.endTouch();
    if (!drag?.armed || !id || !drag.action) return;
    if (drag.action === 'delete') this.deleteBySwipe(id);
    else this.openCategory(id);
  }

  /** Stops the press timer and the drag; the row slides back. */
  protected endTouch(): void {
    if (this.touch) clearTimeout(this.touch.timer);
    this.touch = null;
    this.drag.set(null);
  }

  /** Stops the browser menu a long press would otherwise open while a touch is on a row. */
  protected onRowContextMenu(event: Event): void {
    if (this.touch) event.preventDefault();
  }

  private deleteBySwipe(id: string): void {
    const row = this.rows().find((t) => t.id === id);
    if (!row?.deletable) return;
    this.saved.set(null);
    this.sheet.set(null);
    this.undo.afterDelete(this.store.deleteReversibly([id]));
    this.selection.update((set) => new Set([...set].filter((x) => x !== id)));
  }

  /** A split expense opens the split editor; any other row opens the category picker. */
  private openCategory(id: string): void {
    if (this.rows().find((t) => t.id === id)?.splits) this.startSplit(id);
    else this.openSheet(id, 'category');
  }

  private sheetOpenedAt = 0;

  private openSheet(id: string, mode: 'menu' | 'category'): void {
    this.sheetOpenedAt = Date.now();
    this.sheet.set({ id, mode });
    afterNextRender(
      () => document.querySelector<HTMLElement>('[data-testid="row-sheet"] button')?.focus(),
      { injector: this.injector },
    );
  }

  protected closeSheet(): void {
    this.sheet.set(null);
  }

  protected onSheetBackdrop(event: Event): void {
    // The finger that opened the sheet may still lift over the backdrop; that is no tap to close.
    if (event.target === event.currentTarget && Date.now() - this.sheetOpenedAt > 400) {
      this.closeSheet();
    }
  }

  protected sheetCategory(): void {
    const sheet = this.sheet();
    this.sheet.set(null);
    if (sheet) this.openCategory(sheet.id);
  }

  protected sheetSplit(): void {
    const sheet = this.sheet();
    this.sheet.set(null);
    if (sheet) this.startSplit(sheet.id);
  }

  protected sheetSelect(): void {
    const sheet = this.sheet();
    this.sheet.set(null);
    if (sheet) this.toggle(sheet.id);
  }

  protected sheetDelete(): void {
    const sheet = this.sheet();
    this.sheet.set(null);
    if (sheet) this.askDelete(sheet.id);
  }

  protected pickCategory(categoryId: string): void {
    const sheet = this.sheet();
    this.sheet.set(null);
    if (sheet) this.setRowCategory(sheet.id, categoryId);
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
