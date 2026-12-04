import { nativeKeepAlive } from './keep-alive';

describe('nativeKeepAlive', () => {
  it('is null outside Capacitor', () => {
    expect(nativeKeepAlive({})).toBeNull();
  });

  it('calls the KeepAlive plugin methods through Capacitor', async () => {
    const nativePromise = vi.fn(async () => undefined);
    const plugin = nativeKeepAlive({ Capacitor: { nativePromise } })!;
    await plugin.start({ title: 'T', text: 'X' });
    await plugin.stop();
    expect(nativePromise).toHaveBeenNthCalledWith(1, 'KeepAlive', 'start', {
      title: 'T',
      text: 'X',
    });
    expect(nativePromise).toHaveBeenNthCalledWith(2, 'KeepAlive', 'stop', {});
  });
});
