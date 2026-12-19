import {
  RENEWING_FROM,
  completionKey,
  currentPeriod,
  daysLeftInPeriod,
  judgeDate,
  judgedPeriod,
  weekKey,
} from './periods';

describe('periods', () => {
  describe('weekKey', () => {
    it('names Monday-to-Sunday weeks by ISO week', () => {
      expect(weekKey('2026-12-14')).toBe('2026-W51');
      expect(weekKey('2026-12-20')).toBe('2026-W51');
      expect(weekKey('2026-12-21')).toBe('2026-W52');
    });
    it('uses the ISO year around New Year', () => {
      expect(weekKey('2026-12-31')).toBe('2026-W53');
      expect(weekKey('2027-01-03')).toBe('2026-W53');
      expect(weekKey('2027-01-04')).toBe('2027-W01');
      expect(weekKey('2024-12-30')).toBe('2025-W01');
    });
  });

  describe('currentPeriod', () => {
    it('is the week or month containing today, and none for once', () => {
      expect(currentPeriod('weekly', '2026-12-16')).toEqual({
        key: '2026-W51',
        start: '2026-12-14',
        end: '2026-12-20',
      });
      expect(currentPeriod('monthly', '2026-12-16')).toEqual({
        key: '2026-12',
        start: '2026-12-01',
        end: '2026-12-31',
      });
      expect(currentPeriod('once', '2026-12-16')).toBeNull();
    });
  });

  describe('judgedPeriod', () => {
    it('judges a week on the third day after its Sunday', () => {
      expect(judgedPeriod('weekly', '2026-12-16')?.key).toBe('2026-W50'); // Wednesday
      expect(judgedPeriod('weekly', '2026-12-15')).toBeNull(); // Tuesday: W49 predates the release
      expect(judgedPeriod('weekly', '2026-12-22')?.key).toBe('2026-W50'); // Tuesday after
    });
    it('moves on to the next week on the following Wednesday', () => {
      expect(judgedPeriod('weekly', '2026-12-22')?.key).toBe('2026-W50');
      expect(judgedPeriod('weekly', '2026-12-23')?.key).toBe('2026-W51');
      expect(judgedPeriod('weekly', '2026-12-29')?.key).toBe('2026-W51');
      expect(judgedPeriod('weekly', '2026-12-30')?.key).toBe('2026-W52');
    });
    it('judges a month on the boss settle day', () => {
      expect(judgedPeriod('monthly', '2027-01-03')).toBeNull();
      expect(judgedPeriod('monthly', '2027-01-04')?.key).toBe('2026-12');
      expect(judgedPeriod('monthly', '2027-02-03')?.key).toBe('2026-12');
      expect(judgedPeriod('monthly', '2027-02-04')?.key).toBe('2027-01');
    });
    it('never judges periods that start before the release, or once quests', () => {
      expect(RENEWING_FROM).toBe('2026-12-01');
      expect(judgedPeriod('monthly', '2026-12-20')).toBeNull();
      expect(judgedPeriod('once', '2027-06-01')).toBeNull();
    });
  });

  it('computes the judge date of each kind', () => {
    expect(judgeDate('weekly', currentPeriod('weekly', '2026-12-16')!)).toBe('2026-12-23');
    expect(judgeDate('monthly', currentPeriod('monthly', '2026-12-16')!)).toBe('2027-01-04');
  });

  it('counts days left, 0 on the last day', () => {
    const week = currentPeriod('weekly', '2026-12-16')!;
    expect(daysLeftInPeriod(week, '2026-12-16')).toBe(4);
    expect(daysLeftInPeriod(week, '2026-12-20')).toBe(0);
  });

  it('builds the completion entry from quest and period', () => {
    expect(completionKey('calm-days', currentPeriod('weekly', '2026-12-16')!)).toBe(
      'calm-days:2026-W51',
    );
    expect(completionKey('perfect-month', currentPeriod('monthly', '2026-11-05')!)).toBe(
      'perfect-month:2026-11',
    );
  });
});
