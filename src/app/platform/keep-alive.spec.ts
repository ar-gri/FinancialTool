import { nativeKeepAlive } from './keep-alive';

describe('nativeKeepAlive', () => {
  it('is null outside Capacitor', () => {
    expect(nativeKeepAlive({})).toBeNull();
  });

  it('calls the KeepAlive plugin methods through Capacitor', async () => {
    const nativePromise = vi.fn(async () => undefined);
    const plugin = nativeKeepAlive({ Capacitor: { nativePromise } })!;
    const texts = { title: 'T', text: 'X', signInTitle: 'S', signInText: 'Y' };
    await plugin.start(texts);
    await plugin.stop();
    expect(nativePromise).toHaveBeenNthCalledWith(1, 'KeepAlive', 'start', texts);
    expect(nativePromise).toHaveBeenNthCalledWith(2, 'KeepAlive', 'stop', {});
  });
});
