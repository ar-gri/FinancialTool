import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { ComdirectNotice } from './comdirect-notice';
import { ComdirectSync } from './comdirect-sync';

function render(needsSignIn: boolean) {
  const flag = signal(needsSignIn);
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: ComdirectSync, useValue: { needsSignIn: flag } }],
  });
  const fixture = TestBed.createComponent(ComdirectNotice);
  fixture.detectChanges();
  return { fixture, flag, el: fixture.nativeElement as HTMLElement };
}

describe('ComdirectNotice', () => {
  it('shows nothing while the session works', () => {
    const { el } = render(false);
    expect(el.querySelector('[data-testid="comdirect-notice"]')).toBeNull();
  });

  it('warns and links to the comdirect view when a sign-in is needed', () => {
    const { el } = render(true);
    expect(el.querySelector('[data-testid="comdirect-notice"]')?.textContent).toContain('paused');
    expect(el.querySelector('[data-testid="comdirect-notice-action"]')?.getAttribute('href')).toBe(
      '/comdirect',
    );
  });

  it('disappears after the sign-in', () => {
    const { fixture, flag, el } = render(true);
    flag.set(false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="comdirect-notice"]')).toBeNull();
  });
});
