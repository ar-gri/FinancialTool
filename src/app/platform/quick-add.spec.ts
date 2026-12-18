import { BUDGETS_URL, nativeQuickAdd, QUICK_ADD_URL } from './quick-add';

describe('nativeQuickAdd', () => {
  it('is null outside Capacitor', () => {
    expect(nativeQuickAdd({})).toBeNull();
  });

  function setup(launchUrl: unknown) {
    let listener: (data: unknown) => void = () => undefined;
    const nativeCallback = vi.fn((_p, _m, _o, cb) => (listener = cb));
    const nativePromise = vi.fn(async () => launchUrl);
    const handler = vi.fn();
    nativeQuickAdd({ Capacitor: { nativePromise, nativeCallback } })!.onRequested(handler);
    return { handler, fire: (data: unknown) => listener(data), nativeCallback, nativePromise };
  }

  it('fires for a cold start through the shortcut', async () => {
    const { handler, nativePromise } = setup({ url: QUICK_ADD_URL });
    await Promise.resolve();
    expect(nativePromise).toHaveBeenCalledWith('App', 'getLaunchUrl', {});
    expect(handler).toHaveBeenCalledWith('add-expense');
  });

  it('fires for a URL opened while the app runs', () => {
    const { handler, fire, nativeCallback } = setup({});
    expect(nativeCallback.mock.calls[0].slice(0, 3)).toEqual([
      'App',
      'addListener',
      { eventName: 'appUrlOpen' },
    ]);
    fire({ url: QUICK_ADD_URL });
    expect(handler).toHaveBeenCalledWith('add-expense');
  });

  it('reports the budgets shortcut', async () => {
    const { handler, fire } = setup({ url: BUDGETS_URL });
    await Promise.resolve();
    expect(handler).toHaveBeenCalledWith('budgets');
    fire({ url: BUDGETS_URL });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('ignores other URLs and a failing launch URL call', async () => {
    const { handler, fire } = setup({ url: 'https://example.com' });
    fire({ url: 'app.financialtool://other' });
    await Promise.resolve();
    expect(handler).not.toHaveBeenCalled();
  });
});
