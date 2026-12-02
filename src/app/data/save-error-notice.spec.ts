import { TestBed } from '@angular/core/testing';
import { StoreData } from './model';
import { SaveErrorNotice } from './save-error-notice';
import { STORAGE, StorageApi } from './storage';
import { emptyData, Store } from './store';

function setup() {
  let failing = true;
  const storage: StorageApi = {
    load: () => Promise.resolve(emptyData()),
    save: (_data: StoreData) =>
      failing ? Promise.reject(new Error('disk full')) : Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: storage }] });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return { store: TestBed.inject(Store), setFailing: (v: boolean) => (failing = v) };
}

let changes = 0;

async function change(store: Store): Promise<void> {
  store.update((d) => ({ ...d, settings: { ...d.settings, monthlyBudgetCents: ++changes } }));
  TestBed.tick();
  await Promise.resolve();
  await Promise.resolve();
}

describe('save error', () => {
  it('shows a dismissible error when saving rejects and clears it after a later save works', async () => {
    const { store, setFailing } = setup();
    await store.init();
    const fixture = TestBed.createComponent(SaveErrorNotice);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="save-error"]')).toBeNull();

    await change(store);
    fixture.detectChanges();
    expect(store.saveFailed()).toBe(true);
    expect(el.querySelector('[data-testid="save-error"]')).not.toBeNull();

    (el.querySelector('[data-testid="save-error-dismiss"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="save-error"]')).toBeNull();

    await change(store);
    expect(store.saveFailed()).toBe(true);

    setFailing(false);
    await change(store);
    expect(store.saveFailed()).toBe(false);
  });

  it('keeps the error when an older save succeeds after a newer one failed', async () => {
    let resolveFirst!: () => void;
    let calls = 0;
    const storage: StorageApi = {
      load: () => Promise.resolve(emptyData()),
      save: () =>
        ++calls === 1
          ? new Promise<void>((r) => (resolveFirst = r))
          : Promise.reject(new Error('disk full')),
    };
    TestBed.configureTestingModule({ providers: [{ provide: STORAGE, useValue: storage }] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = TestBed.inject(Store);
    await store.init();
    await change(store);
    await change(store);
    resolveFirst();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.saveFailed()).toBe(true);
  });
});
