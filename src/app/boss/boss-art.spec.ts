import { TestBed } from '@angular/core/testing';
import { BOSSES } from '../game/bosses';
import { SEASONS } from '../game/seasons';
import { BossArt } from './boss-art';

function render(boss: string, month: string): HTMLElement {
  const fixture = TestBed.createComponent(BossArt);
  fixture.componentRef.setInput('boss', boss);
  fixture.componentRef.setInput('month', month);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('BossArt', () => {
  it('shows cracks and the wounded mark only when wounded', () => {
    const plain = render('tanuki', '2026-12');
    expect(plain.dataset['wounded']).toBeUndefined();
    expect(plain.querySelector('.ba-cracks')).toBeNull();
    const fixture = TestBed.createComponent(BossArt);
    fixture.componentRef.setInput('boss', 'tanuki');
    fixture.componentRef.setInput('month', '2026-12');
    fixture.componentRef.setInput('wounded', true);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.dataset['wounded']).toBe('true');
    expect(root.querySelector('.ba-cracks')).toBeTruthy();
  });

  it('draws an SVG for every boss, with face parts, in the SVG namespace', () => {
    for (const b of BOSSES) {
      const root = render(b.id, '2026-12');
      expect(root.dataset['boss']).toBe(b.id);
      const svg = root.querySelector('svg')!;
      expect(svg.getAttribute('viewBox')).toBe('0 0 120 120');
      expect(svg.querySelectorAll('.cheek').length, b.id).toBeGreaterThanOrEqual(2);
      expect(svg.querySelectorAll('.f-ink').length, b.id).toBeGreaterThanOrEqual(1);
      expect(svg.querySelector('.o')!.namespaceURI).toBe('http://www.w3.org/2000/svg');
    }
  });

  it('draws the bosses differently from each other', () => {
    const drawings = BOSSES.map((b) => render(b.id, '2026-12').querySelector('svg')!.innerHTML);
    expect(new Set(drawings).size).toBe(BOSSES.length);
  });

  it('shows the decor and accent of the season of the month', () => {
    const months = { spring: '2026-04', summer: '2026-07', autumn: '2026-10', winter: '2026-01' };
    const accents = new Set<string>();
    for (const season of SEASONS) {
      const root = render('Waste Oni', months[season]);
      expect(root.dataset['season']).toBe(season);
      expect(root.querySelectorAll('.decor > *').length).toBeGreaterThan(0);
      accents.add(root.style.getPropertyValue('--season-accent'));
    }
    expect(accents.size).toBe(4);
  });

  it('draws the Waste Oni for an unknown or custom name', () => {
    const root = render('My own boss', '2026-12');
    expect(root.dataset['boss']).toBe('Waste Oni');
  });

  it('uses only theme variables, never fixed colours', () => {
    for (const b of BOSSES) {
      for (const month of ['2026-04', '2026-07', '2026-10', '2026-01']) {
        const html = render(b.id, month).innerHTML;
        expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i);
        expect(html).not.toMatch(/\b(?:rgb|hsl)a?\(/i);
        expect(html).not.toMatch(/gradient/i);
      }
    }
  });
});
