import { TestBed } from '@angular/core/testing';
import { StoreData, Transaction } from './model';
import { DataTransfer } from './data-transfer';
import { STORAGE, StorageBridge } from './storage';
import { emptyData, Store } from './store';
import { toBase64 } from './transfer-file';

const tx = (id: string, extra: Partial<Transaction> = {}): Transaction => ({
  id,
  amountCents: 100,
  categoryId: 'food',
  date: '2026-12-01',
  note: '',
  source: 'manual',
  ...extra,
});

async function setup(local: StoreData, extra: Partial<StorageBridge> = {}) {
  const bridge: StorageBridge = {
    load: () => Promise.resolve(local),
    save: () => Promise.resolve(),
    ...extra,
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: bridge }] });
  const store = TestBed.inject(Store);
  await store.init();
  return { transfer: TestBed.inject(DataTransfer), store };
}

describe('DataTransfer', () => {
  it('exports through the platform file hand-over when it has one', async () => {
    const exportFile = vi.fn().mockResolvedValue(true);
    const { transfer } = await setup(emptyData(), { exportFile });
    const outcome = await transfer.export(new Date('2026-12-01T10:00:00Z'));
    expect(outcome).toEqual({ done: true, missingReceipts: 0 });
    expect(exportFile.mock.calls[0][0]).toBe('kakeibo-export-2026-12-01.json');
    expect(transfer.parse(exportFile.mock.calls[0][1]).ok).toBe(true);
  });

  it('reports a cancelled export', async () => {
    const { transfer } = await setup(emptyData(), { exportFile: vi.fn().mockResolvedValue(false) });
    expect((await transfer.export()).done).toBe(false);
  });

  it('downloads the file in the browser', async () => {
    const { transfer } = await setup(emptyData());
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.useFakeTimers();
    expect((await transfer.export()).done).toBe(true);
    expect(create).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(revoke).toHaveBeenCalledWith('blob:x');
    vi.useRealTimers();
  });

  it('merges imported transactions, stores their receipts under new paths and keeps local data', async () => {
    const saveReceipt = vi.fn().mockResolvedValue('receipts/new.png');
    const { transfer, store } = await setup(
      { ...emptyData(), transactions: [tx('a')] },
      { saveReceipt },
    );
    const incoming = {
      ...emptyData(),
      transactions: [tx('a'), tx('b', { receipt: 'receipts/old.png' })],
    };
    const file = {
      format: 'kakeibo-export',
      version: 1,
      exportedAt: '',
      data: incoming,
      receipts: {
        'receipts/old.png': { mimeType: 'image/png', base64: toBase64(new Uint8Array([5])) },
      },
    } as never;
    const outcome = await transfer.apply(file, 'merge');
    expect(outcome.lostReceipts).toBe(0);
    expect(saveReceipt).toHaveBeenCalledWith(new Uint8Array([5]), 'image/png');
    expect(store.transactions().map((t) => [t.id, t.receipt])).toEqual([
      ['a', undefined],
      ['b', 'receipts/new.png'],
    ]);
  });

  it('drops a receipt it cannot store and says so', async () => {
    const { transfer, store } = await setup(emptyData(), {
      saveReceipt: vi.fn().mockRejectedValue(new Error('disk')),
    });
    const incoming = {
      ...emptyData(),
      transactions: [tx('b', { receipt: 'r' }), tx('c', { receipt: 'gone' })],
    };
    const file = {
      data: incoming,
      receipts: { r: { mimeType: 'image/png', base64: 'AQ==' } },
    } as never;
    const outcome = await transfer.apply(file, 'replace');
    expect(outcome.lostReceipts).toBe(2);
    expect(store.transactions().every((t) => t.receipt === undefined)).toBe(true);
  });

  it('replaces the data whole', async () => {
    const { transfer, store } = await setup({ ...emptyData(), transactions: [tx('a')] });
    const file = { data: { ...emptyData(), transactions: [tx('z')] }, receipts: {} } as never;
    await transfer.apply(file, 'replace');
    expect(store.transactions().map((t) => t.id)).toEqual(['z']);
  });

  it('keeps a change made while receipts are being stored', async () => {
    let store!: Store;
    const saveReceipt = vi.fn(async () => {
      store.update((d) => ({ ...d, transactions: [...d.transactions, tx('late')] }));
      return 'receipts/new.png';
    });
    const setupResult = await setup(emptyData(), { saveReceipt });
    store = setupResult.store;
    const file = {
      data: { ...emptyData(), transactions: [tx('b', { receipt: 'r' })] },
      receipts: { r: { mimeType: 'image/png', base64: 'AQ==' } },
    } as never;
    await setupResult.transfer.apply(file, 'merge');
    expect(store.transactions().map((t) => t.id)).toEqual(['late', 'b']);
    expect(store.transactions()[1].receipt).toBe('receipts/new.png');
  });
});
