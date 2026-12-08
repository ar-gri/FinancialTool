import { RecurringItem, Transaction } from './model';
import { detectRecurring, payeeKey } from './recurring-detect';

const TODAY = '2026-12-08';

let seq = 0;
function booking(
  note: string,
  date: string,
  amountCents: number,
  categoryId = 'other',
): Transaction {
  return { id: `t${seq++}`, note, date, amountCents, categoryId, source: 'import' };
}

function series(note: string, dates: string[], amounts: number[], categoryId?: string) {
  return dates.map((date, i) => booking(note, date, amounts[i % amounts.length], categoryId));
}

function item(over: Partial<RecurringItem>): RecurringItem {
  return {
    id: 'r',
    name: 'Rent',
    amountCents: 78000,
    categoryId: 'rent',
    interval: 'monthly',
    dayOfMonth: 1,
    nextDue: '2027-01-01',
    paused: false,
    ...over,
  };
}

// Bookings as comdirect delivers them: the payee in capitals, weekend bookings moved to Monday.
const netflix = series(
  'NETFLIX INTERNATIONAL B.V.',
  [
    '2026-06-03',
    '2026-07-03',
    '2026-08-03',
    '2026-09-03',
    '2026-10-05',
    '2026-11-03',
    '2026-12-03',
  ],
  [1399],
  'subscriptions',
);
const strom = series(
  'Vattenfall Europe Sales GmbH',
  ['2026-08-28', '2026-09-30', '2026-10-28', '2026-11-30'],
  [8900, 8900, 9200, 9200],
  'utilities',
);
const huk = series(
  'HUK-COBURG Versicherung 4711',
  ['2026-01-02', '2026-04-01', '2026-07-01', '2026-10-01'],
  [14250],
  'insurance',
);
const adac = series('ADAC e.V.', ['2025-11-20', '2026-11-19'], [5900], 'transport');
// Every Saturday, amounts between 18 and 74 euros.
const rewe = series(
  'REWE SAGT DANKE',
  ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28', '2026-12-05'],
  [4380, 2215, 6890, 3120, 7410],
  'groceries',
);

describe('payeeKey', () => {
  it('ignores case, punctuation and reference numbers', () => {
    expect(payeeKey('HUK-COBURG Versicherung 4711')).toBe('huk coburg versicherung');
    expect(payeeKey('Amazon Prime*1A2B3C4D5')).toBe('amazon prime');
  });
});

describe('detectRecurring', () => {
  it('finds a monthly subscription whose booking day moves over a weekend', () => {
    const [found] = detectRecurring(netflix, [], [], TODAY);
    expect(found).toMatchObject({
      key: 'netflix international b v',
      name: 'NETFLIX INTERNATIONAL B.V.',
      amountCents: 1399,
      categoryId: 'subscriptions',
      interval: 'monthly',
      dayOfMonth: 3,
      nextDue: '2027-01-03',
      occurrences: 7,
    });
  });

  it('finds a monthly bill whose amount varies by a few percent', () => {
    const [found] = detectRecurring(strom, [], [], TODAY);
    expect(found).toMatchObject({ interval: 'monthly', amountCents: 9200, nextDue: '2026-12-29' });
  });

  it('finds a quarterly pattern', () => {
    const [found] = detectRecurring(huk, [], [], TODAY);
    expect(found).toMatchObject({ interval: 'quarterly', nextDue: '2027-01-01', occurrences: 4 });
  });

  it('finds a yearly pattern from two bookings', () => {
    const [found] = detectRecurring(adac, [], [], TODAY);
    expect(found).toMatchObject({ interval: 'yearly', amountCents: 5900, nextDue: '2027-11-20' });
  });

  it('does not propose a weekly grocery shop', () => {
    expect(detectRecurring(rewe, [], [], TODAY)).toEqual([]);
  });

  it('does not propose a monthly shop whose amount swings widely', () => {
    const shop = series(
      'LIDL SAGT DANKE',
      ['2026-09-12', '2026-10-10', '2026-11-14'],
      [2300, 9100, 4400],
      'groceries',
    );
    expect(detectRecurring(shop, [], [], TODAY)).toEqual([]);
  });

  it('does not propose a payee that books on irregular days', () => {
    const irregular = series('Tankstelle', ['2026-09-02', '2026-10-19', '2026-11-08'], [5000]);
    expect(detectRecurring(irregular, [], [], TODAY)).toEqual([]);
  });

  it('does not propose a pattern with a missing month in between', () => {
    const gap = series('Sky Deutschland', ['2026-08-05', '2026-09-05', '2026-11-05'], [2500]);
    expect(detectRecurring(gap, [], [], TODAY)).toEqual([]);
  });

  it('needs three bookings for monthly and quarterly patterns', () => {
    const two = series('Spotify AB', ['2026-10-04', '2026-11-04'], [1099]);
    expect(detectRecurring(two, [], [], TODAY)).toEqual([]);
  });

  it('drops a pattern that stopped months ago', () => {
    const gym = series('FitX Deutschland', ['2026-03-10', '2026-04-10', '2026-05-10'], [2495]);
    expect(detectRecurring(gym, [], [], TODAY)).toEqual([]);
  });

  it('moves the next due date past today when the latest booking has not arrived yet', () => {
    const late = series('Telekom Deutschland', ['2026-09-05', '2026-10-05', '2026-11-05'], [3995]);
    expect(detectRecurring(late, [], [], TODAY)[0].nextDue).toBe('2027-01-05');
  });

  it('ignores bookings made by a recurring item', () => {
    const booked = netflix.map((t) => ({ ...t, source: 'recurring' as const }));
    expect(detectRecurring(booked, [], [], TODAY)).toEqual([]);
  });

  it('skips dismissed payees', () => {
    const [found] = detectRecurring(netflix, [], [], TODAY);
    expect(detectRecurring(netflix, [], [found.key], TODAY)).toEqual([]);
  });

  it('skips a payee an existing recurring item already names', () => {
    const existing = item({ name: 'Netflix', amountCents: 1399, categoryId: 'subscriptions' });
    expect(detectRecurring(netflix, [existing], [], TODAY)).toEqual([]);
  });

  it('skips a pattern an existing item covers under another name', () => {
    const existing = item({
      name: 'Strom',
      amountCents: 9000,
      dayOfMonth: 29,
      nextDue: '2026-12-29',
    });
    expect(detectRecurring(strom, [existing], [], TODAY)).toEqual([]);
  });

  it('still proposes a pattern when an unrelated item has another amount', () => {
    const rent = item({});
    expect(detectRecurring(netflix, [rent], [], TODAY)).toHaveLength(1);
  });

  it('lists proposals by next due date', () => {
    const all = [...rewe, ...huk, ...netflix, ...adac, ...strom];
    expect(detectRecurring(all, [], [], TODAY).map((p) => p.interval)).toEqual([
      'monthly',
      'quarterly',
      'monthly',
      'yearly',
    ]);
  });
});
