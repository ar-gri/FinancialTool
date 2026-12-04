import { TestBed } from '@angular/core/testing';
import { AppUpdate } from '../platform/app-update';
import { APP_UPDATE, Updater } from './updater';

const update = { version: '1.2.0', apkUrl: 'https://x/a.apk' };

function setup(appUpdate: AppUpdate | null) {
  TestBed.configureTestingModule({ providers: [{ provide: APP_UPDATE, useValue: appUpdate }] });
  return TestBed.inject(Updater);
}

function fake(overrides: Partial<AppUpdate> = {}): AppUpdate {
  return {
    check: vi.fn().mockResolvedValue(update),
    install: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('Updater', () => {
  it('does nothing outside the Android app', async () => {
    const updater = setup(null);
    await updater.run();
    expect(updater.status()).toBeNull();
  });

  it('shows checking while the release is fetched, then clears it when current', async () => {
    let finish!: (value: null) => void;
    const updater = setup(fake({ check: () => new Promise((resolve) => (finish = resolve)) }));
    const running = updater.run();
    expect(updater.status()).toEqual({ phase: 'checking', version: '' });
    finish(null);
    await running;
    expect(updater.status()).toBeNull();
  });

  it('stays silent when the app is current', async () => {
    const appUpdate = fake({ check: vi.fn().mockResolvedValue(null) });
    const updater = setup(appUpdate);
    await updater.run();
    expect(updater.status()).toBeNull();
    expect(appUpdate.install).not.toHaveBeenCalled();
  });

  it('shows updating while the APK downloads, then installing', async () => {
    let finish!: () => void;
    const appUpdate = fake({ install: () => new Promise<void>((resolve) => (finish = resolve)) });
    const updater = setup(appUpdate);
    const running = updater.run();
    await vi.waitFor(() =>
      expect(updater.status()).toEqual({ phase: 'updating', version: '1.2.0' }),
    );
    finish();
    await running;
    expect(updater.status()).toEqual({ phase: 'installing', version: '1.2.0' });
  });

  it('blocks the app only while the APK downloads', async () => {
    let finish!: () => void;
    const updater = setup(
      fake({ install: () => new Promise<void>((resolve) => (finish = resolve)) }),
    );
    expect(updater.blocking()).toBe(false);
    const running = updater.run();
    await vi.waitFor(() => expect(updater.blocking()).toBe(true));
    finish();
    await running;
    expect(updater.blocking()).toBe(false);
  });

  it('asks for the install permission when Android has not granted it', async () => {
    const updater = setup(fake({ install: vi.fn().mockRejectedValue({ code: 'PERMISSION' }) }));
    await updater.run();
    expect(updater.status()?.phase).toBe('permission');
  });

  it('reports a failed download', async () => {
    const updater = setup(fake({ install: vi.fn().mockRejectedValue({ code: 'DOWNLOAD' }) }));
    await updater.run();
    expect(updater.status()?.phase).toBe('failed');
  });

  it('reports a rejected check with the HTTP status', async () => {
    const check = vi.fn().mockRejectedValue({ code: 'HTTP', status: 404 });
    const updater = setup(fake({ check }));
    await updater.run();
    expect(updater.status()).toEqual({ phase: 'checkFailed', version: '', status: 404 });
  });

  it('checks only once per launch', async () => {
    const appUpdate = fake();
    const updater = setup(appUpdate);
    await updater.run();
    await updater.run();
    expect(appUpdate.check).toHaveBeenCalledTimes(1);
  });

  it('hides the notice on dismiss', async () => {
    const updater = setup(fake({ install: vi.fn().mockRejectedValue(new Error('x')) }));
    await updater.run();
    updater.dismiss();
    expect(updater.status()).toBeNull();
  });
});
