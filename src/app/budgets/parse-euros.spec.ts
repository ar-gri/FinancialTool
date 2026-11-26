import { parseEuros } from './parse-euros';

describe('parseEuros', () => {
  it.each([
    ['250', 25000],
    ['250,5', 25050],
    ['250,50', 25050],
    ['250.50', 25050],
    ['1.250', 125000],
    ['1.250,75', 125075],
    [' 99 € ', 9900],
    ['0', 0],
  ])('parses %j as %d cents', (text, cents) => {
    expect(parseEuros(text)).toBe(cents);
  });

  it.each(['', 'abc', '-5', '1,234', '12,5,5', '1e3', '9'.repeat(20)])('rejects %j', (text) => {
    expect(parseEuros(text)).toBeNull();
  });
});
