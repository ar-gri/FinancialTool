import { TestBed } from '@angular/core/testing';
import { AppUpdate } from '../platform/app-update';
import { UpdateNotice } from './update-notice';
import { APP_UPDATE } from './updater';
import { emptyData, Store } from '../data/store';
import { STORAGE } from '../data/storage';

const update = { version: '1.2.0', apkUrl: 'https://x/a.apk' };

async function render(appUpdate: AppUpdate | null) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APP_UPDATE, useValue: appUpdate },
      {
        provide: STORAGE,
        useValue: { load: () => Promise.resolve(emptyData()), save: () => Promise.resolve() },
      },
    ],
  });
  await TestBed.inject(Store).init();
  const fixture = TestBed.createComponent(UpdateNotice);
  await fixture.whenStable();
  return fixture;
}

describe('UpdateNotice', () => {
  it('shows nothing when there is no update', async () => {
    const fixture = await render({ check: async () => null, install: vi.fn() });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="update-notice"]')).toBeNull();
  });

  it('says Updating … while the APK downloads and has no close button', async () => {
    const fixture = await render({
      check: async () => update,
      install: () => new Promise(() => {}),
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="update-dialog"]')?.textContent).toContain(
      'Updating to 1.2.0 …',
    );
    expect(el.querySelector('[data-testid="update-notice"]')).toBeNull();
    expect(el.querySelector('[data-testid="update-dismiss"]')).toBeNull();
  });

  it('asks to confirm once the installer is open, and the user can close the notice', async () => {
    const fixture = await render({ check: async () => update, install: async () => {} });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="update-dialog"]')?.textContent).toContain(
      'confirm the installation',
    );
    expect(el.querySelector('[data-testid="update-dialog"]')?.textContent).toContain(
      'from the notification',
    );
    (el.querySelector('[data-testid="update-dismiss"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="update-dialog"]')).toBeNull();
  });

  it('explains a failed update', async () => {
    const fixture = await render({
      check: async () => update,
      install: () => Promise.reject({ code: 'DOWNLOAD' }),
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="update-dialog"]')?.textContent).toContain('failed');
  });

  it.each([
    ['permission', { code: 'PERMISSION' }],
    ['failed', { code: 'DOWNLOAD' }],
  ])('lets the user close the dialog after the %s phase', async (_phase, error) => {
    const fixture = await render({
      check: async () => update,
      install: () => Promise.reject(error),
    });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="update-dialog"]')).toBeTruthy();
    (el.querySelector('[data-testid="update-dismiss"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="update-dialog"]')).toBeNull();
  });

  it('keeps the check as a small notice, not a dialog', async () => {
    const fixture = await render({ check: () => new Promise(() => {}), install: vi.fn() });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="update-notice"]')?.textContent).toContain(
      'Checking for updates',
    );
    expect(el.querySelector('[data-testid="update-dialog"]')).toBeNull();
  });
});
