import { ICONS, resolveIcon } from './icons';

describe('resolveIcon', () => {
  it('keeps a current icon name', () => {
    expect(resolveIcon('cart')).toBe('cart');
  });

  it('maps a kanji saved by an older version to its replacement', () => {
    expect(resolveIcon('菜')).toBe('cart');
    expect(resolveIcon('猫')).toBe('paw');
  });

  it('falls back to the tag for an unknown name', () => {
    expect(resolveIcon('…')).toBe('tag');
    expect(resolveIcon('toString')).toBe('tag');
  });

  it('draws every icon', () => {
    for (const paths of Object.values(ICONS)) expect(paths.length).toBeGreaterThan(0);
  });
});
