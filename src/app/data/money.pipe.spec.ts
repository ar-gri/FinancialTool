import { MoneyPipe } from './money.pipe';

// Intl separates the amount and the euro sign with a no-break space.
const NBSP = ' ';

describe('MoneyPipe', () => {
  const pipe = new MoneyPipe();

  it('hides decimals for whole euros', () => {
    expect(pipe.transform(184200)).toBe(`1.842${NBSP}€`);
  });

  it('shows two decimals when cents are present', () => {
    expect(pipe.transform(3148)).toBe(`31,48${NBSP}€`);
  });

  it('formats zero', () => {
    expect(pipe.transform(0)).toBe(`0${NBSP}€`);
  });

  it('can force or suppress decimals', () => {
    expect(pipe.transform(78000, 'always')).toBe(`780,00${NBSP}€`);
    expect(pipe.transform(3148, 'never')).toBe(`31${NBSP}€`);
  });
});
