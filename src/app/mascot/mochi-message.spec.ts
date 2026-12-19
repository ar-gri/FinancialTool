import { StoreData } from '../data/model';
import { emptyData } from '../data/store';
import { de } from '../i18n/de';
import { TextKey } from '../i18n/en';
import { interpolate } from '../i18n/translate';
import { NAV_ENTRIES } from '../nav';
import { cheerMessage, mochiMessage } from './mochi-message';

const TODAY = new Date(2026, 10, 26); // 26 November 2026, four days left
const MONTH = '2026-11';

function data(limitCents: number | null, spentCents: number): StoreData {
  return {
    ...emptyData(),
    categories: [
      { id: 'food', name: 'Food', icon: 'x', color: '#fff', monthlyLimitCents: limitCents },
    ],
    transactions:
      spentCents > 0
        ? [
            {
              id: 't1',
              amountCents: spentCents,
              categoryId: 'food',
              date: '2026-11-03',
              note: '',
              source: 'manual',
            },
          ]
        : [],
  };
}

describe('mochiMessage', () => {
  it('shows the remaining budget on the overview', () => {
    const m = mochiMessage('overview', data(50000, 12000), MONTH, TODAY);
    expect(m.text).toContain('380');
    expect(m.text).toContain('4 days');
    expect(m.mood).toBe('happy');
  });

  it('says one day, not one days', () => {
    const m = mochiMessage('overview', data(50000, 0), MONTH, new Date(2026, 10, 29));
    expect(m.text).toContain('1 day to go');
  });

  it('worries when the budget is exceeded', () => {
    const m = mochiMessage('overview', data(10000, 12500), MONTH, TODAY);
    expect(m.text).toContain('25');
    expect(m.text).toContain('over budget');
    expect(m.text).not.toContain('-');
    expect(m.mood).toBe('worried');
  });

  it('asks for a budget when none is set', () => {
    const m = mochiMessage('overview', data(null, 0), MONTH, TODAY);
    expect(m.text).not.toMatch(/NaN|undefined/);
    expect(m.mood).toBe('neutral');
  });

  it('names the top category', () => {
    expect(mochiMessage('categories', data(null, 4200), MONTH, TODAY).text).toContain('Food');
  });

  it('handles a month without spending on categories', () => {
    expect(mochiMessage('categories', data(null, 0), MONTH, TODAY).mood).toBe('neutral');
    expect(mochiMessage('categories', emptyData(), MONTH, TODAY).text).toContain('Nothing');
  });

  it('reports budget state on the budgets view', () => {
    expect(mochiMessage('budgets', data(10000, 12000), MONTH, TODAY).mood).toBe('worried');
    expect(mochiMessage('budgets', data(10000, 9500), MONTH, TODAY).mood).toBe('neutral');
    expect(mochiMessage('budgets', data(10000, 1000), MONTH, TODAY).text).toContain('on track');
    expect(mochiMessage('budgets', data(null, 1000), MONTH, TODAY).text).toContain('limit');
  });

  it('counts owned items in the wardrobe', () => {
    const d = emptyData();
    d.game.ownedItems = ['crown'];
    expect(mochiMessage('wardrobe', d, MONTH, TODAY).text).toBe('You own 1 item.');
  });

  it('has a text for views without data and for unknown paths', () => {
    expect(mochiMessage('import', emptyData(), MONTH, TODAY).text).not.toBe('');
    expect(mochiMessage(undefined, emptyData(), MONTH, TODAY).text).toBe('Hi, I am Mochi!');
  });

  it('gives every page its own text, in English and German', () => {
    const tDe = (key: TextKey, params?: Record<string, string | number>) =>
      interpolate(de[key], params);
    for (const translate of [undefined, tDe]) {
      const texts = NAV_ENTRIES.map(
        (e) => mochiMessage(e.path, emptyData(), MONTH, TODAY, translate).text,
      );
      expect(texts.every((x) => x !== '' && x !== 'Hi, I am Mochi!')).toBe(true);
      expect(new Set(texts).size).toBe(texts.length);
      expect(Math.max(...texts.map((x) => x.length))).toBeLessThanOrEqual(60);
    }
  });

  describe('in German', () => {
    const t = (key: TextKey, params?: Record<string, string | number>) =>
      interpolate(de[key], params);

    it('translates the overview message with its day plural', () => {
      const text = mochiMessage('overview', data(50000, 12000), MONTH, TODAY, t).text;
      expect(text).toMatch(/^Noch 380\s€ übrig, 4 Tage verbleibend\.$/);
      expect(
        mochiMessage('overview', data(50000, 0), MONTH, new Date(2026, 10, 29), t).text,
      ).toContain('1 Tag verbleibend');
    });

    it('translates budget plurals, fixed texts and the wardrobe count', () => {
      expect(mochiMessage('budgets', data(10000, 12500), MONTH, TODAY, t).text).toBe(
        '1 Kategorie liegt über dem Limit.',
      );
      expect(mochiMessage('import', emptyData(), MONTH, TODAY, t).text).toBe(de['mochi.import']);
      const d = emptyData();
      d.game.ownedItems = ['crown', 'kasa'];
      expect(mochiMessage('wardrobe', d, MONTH, TODAY, t).text).toBe('Du besitzt 2 Items.');
      expect(mochiMessage(undefined, emptyData(), MONTH, TODAY, t).text).toBe(
        'Hallo, ich bin Mochi!',
      );
    });

    it('translates cheers but keeps event text as given', () => {
      expect(cheerMessage({ kind: 'expense-added', seq: 1 }, t).text).toBe('Jeder Eintrag zählt!');
      expect(cheerMessage({ kind: 'game-update', text: 'x', seq: 1 }, t).text).toBe('x');
    });
  });
});
