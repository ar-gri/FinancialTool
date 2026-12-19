import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { ComdirectNotice } from './comdirect-notice';
import { ComdirectSync } from './comdirect-sync';

function render(needsSignIn: boolean, needsUnlock = false) {
  const flag = signal(needsSignIn);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'comdirect', children: [] }]),
      { provide: ComdirectSync, useValue: { needsSignIn: flag, needsUnlock: signal(needsUnlock) } },
    ],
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

  it('asks for the master password when the vault is locked', () => {
    const { el } = render(true, true);
    expect(el.querySelector('[data-testid="comdirect-notice"]')?.textContent).toContain(
      'master password',
    );
  });

  it('disappears after the sign-in', () => {
    const { fixture, flag, el } = render(true);
    flag.set(false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="comdirect-notice"]')).toBeNull();
  });

  it('can be dismissed and shows again after a reconnect and a new loss', () => {
    const { fixture, flag, el } = render(true);
    (el.querySelector('[data-testid="comdirect-notice-dismiss"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="comdirect-notice"]')).toBeNull();
    flag.set(false);
    fixture.detectChanges();
    flag.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="comdirect-notice"]')).not.toBeNull();
  });

  it('closes when following the link to the comdirect page', () => {
    const { fixture, el } = render(true);
    (el.querySelector('[data-testid="comdirect-notice-action"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="comdirect-notice"]')).toBeNull();
  });
});
