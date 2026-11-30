import { TestBed } from '@angular/core/testing';
import { StoreData } from '../data/model';
import { SEED_ENABLED } from '../data/seed';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { ImportView } from './import-view';
import { CSV_SAMPLE_DE, MT940_SAMPLE } from './samples';

async function render(stored?: StoreData) {
  const data = stored ?? {
    ...emptyData(),
    categories: [
      { id: 'food', name: 'Food', icon: '食', color: '#fff', monthlyLimitCents: null },
      { id: 'home', name: 'Home', icon: '家', color: '#fff', monthlyLimitCents: null },
    ],
  };
  const bridge: StorageBridge = {
    seed: false,
    load: () => Promise.resolve(data),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: STORAGE, useValue: bridge },
      { provide: SEED_ENABLED, useValue: false },
    ],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(ImportView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(id: string) => root.querySelector<T>(`[data-testid=${id}]`);
  const text = (id: string) => q(id)?.textContent?.replace(/\s+/g, ' ').trim();
  async function upload(name: string, content: string) {
    const input = q<HTMLInputElement>('file-input')!;
    const file = new File([content], name);
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(q('file-name')).not.toBeNull());
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
  }
  async function choose(select: HTMLSelectElement, value: string) {
    select.value = value;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }
  const rows = () => [...root.querySelectorAll<HTMLElement>('[data-testid=preview-row]')];
  return { store, fixture, root, q, text, upload, choose, rows };
}

describe('ImportView', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows the drop zone and no preview before a file is loaded', async () => {
    const { q } = await render();
    expect(q('drop-zone')).not.toBeNull();
    expect(q('file-input')!.getAttribute('accept')).toContain('.mt940');
    expect(q('summary')).toBeNull();
  });

  it('previews an MT940 file with unmatched rows on Choose…', async () => {
    const { text, rows, upload } = await render();
    await upload('october.sta', MT940_SAMPLE);
    expect(text('summary')).toBe('3 new · 0 duplicates skipped · 1 credit skipped');
    expect(rows().length).toBe(3);
    expect(rows()[0].querySelector('select')!.selectedOptions[0].textContent!.trim()).toBe(
      'Choose…',
    );
    expect(text('import')).toBe('Import 0 transactions');
  });

  it('imports the rows with a category, then learns and applies the rule next time', async () => {
    const { store, fixture, q, text, rows, upload, choose } = await render();
    await upload('october.sta', MT940_SAMPLE);
    await choose(rows()[0].querySelector('select')!, 'food');
    expect(text('import')).toBe('Import 1 transaction');
    q<HTMLButtonElement>('import')!.click();
    await fixture.whenStable();
    expect(store.transactions().length).toBe(1);
    expect(store.transactions()[0]).toMatchObject({
      amountCents: 1250,
      note: 'REWE Markt GmbH Filiale 12',
      categoryId: 'food',
      source: 'import',
    });
    expect(text('done')).toBe('Imported 1 transaction.');

    await upload('october.sta', MT940_SAMPLE);
    expect(text('summary')).toBe('2 new · 1 duplicate skipped · 1 credit skipped');

    store.update((d) => ({ ...d, transactions: [] }));
    await upload('october.sta', MT940_SAMPLE);
    expect(rows()[0].querySelector('select')!.value).toBe('food');
    expect(text('import')).toBe('Import 1 transaction');
  });

  it('maps CSV columns and re-reads the file after a change', async () => {
    const { text, rows, upload, choose, q } = await render();
    await upload('bank.csv', CSV_SAMPLE_DE);
    expect(text('summary')).toBe('2 new · 0 duplicates skipped · 1 credit skipped');
    expect(rows().map((r) => r.querySelector('.payee')!.textContent)).toEqual([
      'REWE Markt',
      'Hausverwaltung Mueller',
    ]);
    await choose(q<HTMLSelectElement>('map-payee')!, '2');
    expect(rows().map((r) => r.querySelector('.payee')!.textContent)).toEqual(['Einkauf', 'Miete']);
  });

  it('shows an error and no preview for an unsupported or empty file', async () => {
    const { text, q, upload } = await render();
    await upload('notes.txt', 'hello');
    expect(text('error')).toBe('Use a .csv, .sta or .mt940 file.');
    expect(q('summary')).toBeNull();
    await upload('empty.sta', '');
    expect(text('error')).toContain('No transactions');
    expect(q('import')).toBeNull();
  });
});

describe.each(['en', 'de'] as const)('ImportView with UI language %s', (language) => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  async function renderIn() {
    const view = await render();
    TestBed.inject(I18n).setLanguage(language);
    view.fixture.detectChanges();
    return view;
  }

  it('reads the German CSV sample to the same amounts and dates', async () => {
    const { rows, upload } = await renderIn();
    await upload('bank.csv', CSV_SAMPLE_DE);
    expect(rows().map((r) => r.querySelector('.date')!.textContent)).toEqual([
      '2026-11-02',
      '2026-11-03',
    ]);
    expect(rows().map((r) => r.querySelector('.amount')!.textContent!.replace(/\D/g, ''))).toEqual([
      '1250',
      '123456',
    ]);
  });

  it('imports the German CSV sample as -123456 cents for the rent', async () => {
    const { store, fixture, q, rows, upload, choose } = await renderIn();
    await upload('bank.csv', CSV_SAMPLE_DE);
    for (const row of rows()) await choose(row.querySelector('select')!, 'food');
    q<HTMLButtonElement>('import')!.click();
    await fixture.whenStable();
    expect(store.transactions().map((t) => [t.date, t.amountCents])).toEqual([
      ['2026-11-02', 1250],
      ['2026-11-03', 123456],
    ]);
  });

  it('reads the MT940 sample to the same amounts and dates', async () => {
    const { rows, upload } = await renderIn();
    await upload('october.sta', MT940_SAMPLE);
    expect(rows().map((r) => r.querySelector('.date')!.textContent)).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-06',
    ]);
    expect(rows().map((r) => r.querySelector('.amount')!.textContent!.replace(/\D/g, ''))).toEqual([
      '1250',
      '123456',
      '500',
    ]);
  });
});

describe('ImportView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German headings, summary and import button', async () => {
    const { root, text, upload, fixture } = await render();
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(root.querySelector('.drop b')!.textContent).toBe('Kontoauszug hierher ziehen');
    await upload('october.sta', MT940_SAMPLE);
    expect(text('summary')).toBe('3 neu · 0 Duplikate übersprungen · 1 Gutschrift übersprungen');
    expect(text('import')).toBe('0 Transaktionen importieren');
  });

  it('shows German column labels for CSV files', async () => {
    const { root, upload, fixture } = await render();
    TestBed.inject(I18n).setLanguage('de');
    await upload('bank.csv', CSV_SAMPLE_DE);
    fixture.detectChanges();
    expect(root.querySelector('.map-field .label')!.textContent).toBe('DATUMSSPALTE');
  });

  it('shows German errors, also after switching language', async () => {
    const { text, upload, fixture } = await render();
    TestBed.inject(I18n).setLanguage('de');
    await upload('notes.txt', 'hello');
    expect(text('error')).toBe('Verwende eine .csv-, .sta- oder .mt940-Datei.');
    await upload('empty.sta', '');
    expect(text('error')).toBe('Keine Transaktionen in der MT940-Datei gefunden.');
    TestBed.inject(I18n).setLanguage('en');
    fixture.detectChanges();
    expect(text('error')).toBe('No transactions found in the MT940 file.');
  });
});
