import { TestBed } from '@angular/core/testing';
import { StoreData, Transaction } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { buildExport } from '../data/transfer-file';
import { TransferView } from './transfer-view';

const tx = (id: string): Transaction => ({
  id,
  amountCents: 100,
  categoryId: 'food',
  date: '2026-12-01',
  note: '',
  source: 'manual',
});

async function render(local: StoreData, extra: Partial<StorageBridge> = {}) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(local),
    save: () => Promise.resolve(),
    ...extra,
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(TransferView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(id: string) => root.querySelector<T>(`[data-testid=${id}]`);
  const text = (id: string) => q(id)?.textContent?.replace(/\s+/g, ' ').trim();
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const pick = async (content: string) => {
    const input = q<HTMLInputElement>('transfer-file')!;
    const file = new File([content], 'x.json');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  return { store, q, text, pick, settle, root };
}

async function exportText(data: StoreData): Promise<string> {
  return JSON.stringify((await buildExport(data, undefined)).file);
}

describe('TransferView', () => {
  it('exports and reports it', async () => {
    const exportFile = vi.fn().mockResolvedValue(true);
    const { q, text, settle } = await render(emptyData(), { exportFile });
    q<HTMLButtonElement>('export')!.click();
    await settle();
    expect(exportFile).toHaveBeenCalledOnce();
    expect(text('export-message')).toBe('The export file is ready.');
  });

  it('shows a preview and changes nothing until the user applies a merge', async () => {
    const local = { ...emptyData(), transactions: [tx('a')] };
    const { store, q, text, pick, settle } = await render(local);
    await pick(await exportText({ ...emptyData(), transactions: [tx('a'), tx('b')] }));
    expect(text('preview-transactions')).toContain('1 added');
    expect(text('preview-transactions')).toContain('1 already here');
    expect(store.transactions()).toHaveLength(1);
    q<HTMLButtonElement>('apply')!.click();
    await settle();
    expect(store.transactions().map((t) => t.id)).toEqual(['a', 'b']);
    expect(text('transfer-result')).toBe('Import finished.');
    expect(q('preview')).toBeNull();
  });

  it('previews what replace deletes and applies it only on confirm', async () => {
    const local = { ...emptyData(), transactions: [tx('a'), tx('b')] };
    const { store, q, text, pick, settle } = await render(local);
    await pick(await exportText({ ...emptyData(), transactions: [tx('c')] }));
    q<HTMLInputElement>('mode-replace')!.click();
    await settle();
    expect(text('preview-transactions')).toContain('1 added');
    expect(text('preview-transactions')).toContain('2 deleted');
    expect(store.transactions()).toHaveLength(2);
    q<HTMLButtonElement>('apply')!.click();
    await settle();
    expect(store.transactions().map((t) => t.id)).toEqual(['c']);
  });

  it('refuses a file with an unknown data version and offers no import', async () => {
    const { store, q, text, pick } = await render({ ...emptyData(), transactions: [tx('a')] });
    const file = JSON.parse(await exportText(emptyData()));
    await pick(JSON.stringify({ ...file, version: 2 }));
    expect(text('transfer-error')).toContain('different data version');
    expect(q('apply')).toBeNull();
    expect(store.transactions()).toHaveLength(1);
  });

  it('says so when a merge would change nothing', async () => {
    const same = { ...emptyData(), transactions: [tx('a')] };
    const { q, pick } = await render(same);
    await pick(await exportText(same));
    expect(q('nothing-new')).not.toBeNull();
    expect(q<HTMLButtonElement>('apply')!.disabled).toBe(true);
  });
});
