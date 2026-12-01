import { RecurringItem } from './model';
import {
  addMonthsClamped,
  dueDates,
  firstDueFrom,
  intervalMonths,
  monthlyTotal,
  scheduleText,
} from './recurrence';
import { englishTranslate } from '../i18n/translate';

const i18n = { t: englishTranslate, locale: () => 'en-US' };

function item(over: Partial<RecurringItem>): RecurringItem {
  return {
    id: 'r',
    name: 'Rent',
    amountCents: 1000,
    categoryId: 'c',
    interval: 'monthly',
    dayOfMonth: 1,
    nextDue: '2026-12-01',
    paused: false,
    ...over,
  };
}

describe('recurrence', () => {
  it('maps intervals to months', () => {
    expect(intervalMonths(item({ interval: 'quarterly' }))).toBe(3);
    expect(intervalMonths(item({ interval: 'yearly' }))).toBe(12);
    expect(intervalMonths(item({ interval: 'months', everyMonths: 4 }))).toBe(4);
  });

  it('writes schedule text for each kind', () => {
    expect(scheduleText(item({}), i18n)).toBe('1st of every month');
    expect(scheduleText(item({ dayOfMonth: 22 }), i18n)).toBe('22nd of every month');
    expect(scheduleText(item({ dayOfMonth: 11 }), i18n)).toBe('11th of every month');
    expect(
      scheduleText(item({ interval: 'quarterly', dayOfMonth: 9, nextDue: '2026-12-09' }), i18n),
    ).toBe('every 3 months · 9 Dec');
    expect(
      scheduleText(
        item({ interval: 'months', everyMonths: 2, dayOfMonth: 5, nextDue: '2027-01-05' }),
        i18n,
      ),
    ).toBe('every 2 months · 5 Jan');
    expect(
      scheduleText(item({ interval: 'yearly', dayOfMonth: 3, nextDue: '2027-03-03' }), i18n),
    ).toBe('yearly · 3 Mar');
  });

  it('clamps the day in shorter months and returns to it afterwards', () => {
    expect(addMonthsClamped('2027-01-31', 1, 31)).toBe('2027-02-28');
    expect(addMonthsClamped('2027-02-28', 1, 31)).toBe('2027-03-31');
    expect(addMonthsClamped('2028-01-31', 1, 31)).toBe('2028-02-29');
  });

  it('lists missed due dates across a year boundary, including today', () => {
    const rent = item({ nextDue: '2026-11-01' });
    expect(dueDates(rent, '2027-01-01')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01']);
    expect(dueDates(rent, '2026-10-31')).toEqual([]);
  });

  it('lists nothing for paused items', () => {
    expect(dueDates(item({ paused: true, nextDue: '2026-01-01' }), '2026-11-26')).toEqual([]);
  });

  it('finds the first due date on or after today', () => {
    const rent = item({ nextDue: '2026-09-01' });
    expect(firstDueFrom(rent, '2026-11-26')).toBe('2026-12-01');
    expect(firstDueFrom(rent, '2026-12-01')).toBe('2026-12-01');
  });

  it('normalizes all schedules to a monthly sum and skips paused items', () => {
    const total = monthlyTotal([
      item({ amountCents: 78000 }),
      item({ amountCents: 3000, interval: 'quarterly' }),
      item({ amountCents: 12000, interval: 'yearly' }),
      item({ amountCents: 5000, interval: 'months', everyMonths: 2 }),
      item({ amountCents: 99999, paused: true }),
    ]);
    expect(total).toBe(78000 + 1000 + 1000 + 2500);
  });
});
