import { parseAmount } from './amount';

describe('parseAmount', () => {
  it('accepts comma and dot decimals', () => {
    expect(parseAmount('12,50')).toBe(1250);
    expect(parseAmount('12.50')).toBe(1250);
    expect(parseAmount('12,5')).toBe(1250);
    expect(parseAmount('0,05')).toBe(5);
  });

  it('accepts whole numbers and surrounding spaces', () => {
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('  7,99 ')).toBe(799);
  });

  it('rejects zero and negative amounts', () => {
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('0,00')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
  });

  it('rejects text, thousands separators, extra decimals and empty input', () => {
    for (const text of ['', ' ', 'abc', '1,234,56', '1.234,56', '0,001', '12,', ',5', '1e3']) {
      expect(parseAmount(text), text).toBeNull();
    }
  });

  it('rejects amounts too large to store exactly', () => {
    expect(parseAmount('99999999999999999')).toBeNull();
  });
});
