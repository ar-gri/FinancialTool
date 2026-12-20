import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Stat } from './stat';

@Component({
  imports: [Stat],
  template: `
    <app-stat id="plain" label="TOTAL">12 €</app-stat>
    <app-stat id="linked" label="SPENT" link="/transactions" linkTestId="go" negative>
      3 €<small statTrend>up</small>
    </app-stat>
  `,
})
class Host {}

describe('Stat', () => {
  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the label and the projected value', async () => {
    const el = await render();
    expect(el.querySelector('#plain .label')!.textContent).toBe('TOTAL');
    expect(el.querySelector('#plain .value')!.textContent).toContain('12');
    expect(el.querySelector('#plain a')).toBeNull();
  });

  it('becomes a link, marks negative values and shows the trend', async () => {
    const el = await render();
    const link = el.querySelector('#linked a')!;
    expect(link.getAttribute('data-testid')).toBe('go');
    expect(link.getAttribute('href')).toBe('/transactions');
    expect(el.querySelector('#linked .value')!.classList).toContain('negative');
    expect(el.querySelector('#linked small')!.textContent).toBe('up');
  });
});
