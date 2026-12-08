import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { NAV_ENTRIES } from './nav';

describe('routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
  });

  it('has one route per nav entry', () => {
    expect(NAV_ENTRIES.length).toBe(14);
    for (const entry of NAV_ENTRIES) {
      expect(routes.some((r) => r.path === entry.path && r.component)).toBe(true);
    }
  });

  it('redirects the empty path and unknown paths to the overview', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    expect(router.url).toBe('/overview');
    await router.navigateByUrl('/does-not-exist');
    expect(router.url).toBe('/overview');
  });

  it('redirects the removed categories route to the budgets', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/categories');
    expect(router.url).toBe('/budgets');
  });
});
