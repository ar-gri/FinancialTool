import { nativeBackButton } from './back-button';

describe('nativeBackButton', () => {
  it('is null outside Capacitor', () => {
    expect(nativeBackButton({})).toBeNull();
  });

  it('listens for backButton and can exit the app', () => {
    let listener: (data: unknown) => void = () => undefined;
    const nativeCallback = vi.fn((_p, _m, _o, cb) => (listener = cb));
    const nativePromise = vi.fn(async () => undefined);
    const button = nativeBackButton({ Capacitor: { nativePromise, nativeCallback } })!;
    const handler = vi.fn();
    button.onPressed(handler);
    expect(nativeCallback.mock.calls[0].slice(0, 3)).toEqual([
      'App',
      'addListener',
      { eventName: 'backButton' },
    ]);
    listener({ canGoBack: false });
    expect(handler).toHaveBeenCalledTimes(1);
    button.exitApp();
    expect(nativePromise).toHaveBeenCalledWith('App', 'exitApp', {});
  });
});
