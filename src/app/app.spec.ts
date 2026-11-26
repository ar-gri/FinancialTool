import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
    }).compileComponents();
  });

  it('renders the logo, eight nav links and the mascot slot', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.logo-name')?.textContent).toContain('Kakeibo');
    expect(el.querySelectorAll('.nav-link').length).toBe(8);
    expect(el.querySelector('[data-testid="mascot-slot"]')).toBeTruthy();
  });

  it('highlights the entry of the active route', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/budgets');
    await fixture.whenStable();
    const active = (fixture.nativeElement as HTMLElement).querySelectorAll('.nav-link.active');
    expect(active.length).toBe(1);
    expect(active[0].textContent).toContain('Budgets');
  });
});
