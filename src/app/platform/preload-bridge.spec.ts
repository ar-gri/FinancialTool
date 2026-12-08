import { ComdirectBridge } from '../comdirect/comdirect-bridge';
import { emptyData } from '../data/store';
import { electronBridge } from './preload-bridge';

function comdirectMock() {
  const ok = { ok: true, status: { state: 'signed-out' } };
  return {
    status: vi.fn().mockResolvedValue(ok),
    saveCredentials: vi.fn().mockResolvedValue(ok),
    unlock: vi.fn().mockResolvedValue(ok),
    clear: vi.fn().mockResolvedValue(ok),
    startLogin: vi.fn().mockResolvedValue(ok),
    confirmTan: vi.fn().mockResolvedValue(ok),
    cancelLogin: vi.fn().mockResolvedValue(ok),
    reconnect: vi.fn().mockResolvedValue(ok),
    forgetLogin: vi.fn().mockResolvedValue(ok),
    fetchTransactions: vi.fn().mockResolvedValue({ ok: true, rows: [] }),
    setBackground: vi.fn().mockResolvedValue(undefined),
  } satisfies Record<Exclude<keyof ComdirectBridge, 'usesMasterPassword'>, unknown>;
}

describe('electronBridge', () => {
  it('is null without a preload object', () => {
    expect(electronBridge({})).toBeNull();
  });

  it('delegates storage calls with their arguments', async () => {
    const data = emptyData();
    const kakeibo = {
      load: vi.fn().mockResolvedValue(data),
      save: vi.fn().mockResolvedValue(undefined),
      reset: vi.fn().mockResolvedValue(undefined),
    };
    const bridge = electronBridge({ kakeibo })!;
    expect(await bridge.load()).toBe(data);
    await bridge.save(data);
    await bridge.reset!();
    expect(kakeibo.save).toHaveBeenCalledWith(data);
    expect(kakeibo.reset).toHaveBeenCalledOnce();
  });

  it('delegates readReceipt, and leaves it out when the preload has none', async () => {
    const read = { bytes: new Uint8Array([1]), mimeType: 'image/png' };
    const readReceipt = vi.fn().mockResolvedValue(read);
    const bridge = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn(), readReceipt } })!;
    expect(await bridge.readReceipt!('receipts/a.png')).toBe(read);
    expect(readReceipt).toHaveBeenCalledWith('receipts/a.png');
    expect(
      electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn() } })!.readReceipt,
    ).toBeUndefined();
  });

  it('delegates saveReceipt and passes a rejection through', async () => {
    const bytes = new Uint8Array([1, 2]);
    const saveReceipt = vi
      .fn()
      .mockResolvedValueOnce('receipts/a.png')
      .mockRejectedValueOnce(new Error('Unsupported receipt type: text/plain'));
    const bridge = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn(), saveReceipt } })!;
    expect(await bridge.saveReceipt!(bytes, 'image/png')).toBe('receipts/a.png');
    expect(saveReceipt).toHaveBeenCalledWith(bytes, 'image/png');
    await expect(bridge.saveReceipt!(bytes, 'text/plain')).rejects.toThrow('Unsupported');
  });

  it('leaves out the optional parts the preload does not offer', () => {
    const bridge = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn() } })!;
    expect(bridge.saveReceipt).toBeUndefined();
    expect(bridge.reset).toBeUndefined();
    expect(bridge.comdirect).toBeUndefined();
  });

  it('delegates every comdirect call with its arguments', async () => {
    const comdirect = comdirectMock();
    const bridge = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn(), comdirect } })!;
    const c = bridge.comdirect!;
    const credentials = { clientId: 'id', clientSecret: 'secret' };
    const login = { username: 'u', password: 'p' };
    await c.status();
    await c.saveCredentials(credentials, 'master');
    await c.unlock('master');
    await c.clear();
    await c.startLogin(login);
    await c.confirmTan('123456');
    await c.cancelLogin();
    await c.reconnect!('master');
    await c.forgetLogin!();
    await c.setBackground!(true);
    expect(comdirect.setBackground).toHaveBeenCalledWith(true);
    expect(await c.fetchTransactions(30)).toEqual({ ok: true, rows: [] });
    expect(comdirect.saveCredentials).toHaveBeenCalledWith(credentials, 'master');
    expect(comdirect.unlock).toHaveBeenCalledWith('master');
    expect(comdirect.startLogin).toHaveBeenCalledWith(login);
    expect(comdirect.confirmTan).toHaveBeenCalledWith('123456');
    expect(comdirect.reconnect).toHaveBeenCalledWith('master');
    expect(comdirect.fetchTransactions).toHaveBeenCalledWith(30);
    for (const fn of [
      comdirect.status,
      comdirect.clear,
      comdirect.cancelLogin,
      comdirect.forgetLogin,
    ])
      expect(fn).toHaveBeenCalledOnce();
  });

  it('wraps the sync calls and turns the fetched text into a response', async () => {
    const sync = {
      secretGet: vi.fn().mockResolvedValue('v'),
      secretSet: vi.fn().mockResolvedValue(undefined),
      secretRemove: vi.fn().mockResolvedValue(undefined),
      secretClear: vi.fn().mockResolvedValue(undefined),
      fetch: vi.fn().mockResolvedValue({ ok: true, status: 200, text: 'body' }),
    };
    const platform = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn(), sync } })!.sync!;
    expect(await platform.secrets.get('clientId')).toBe('v');
    await platform.secrets.set('clientId', 'x');
    expect(sync.secretSet).toHaveBeenCalledWith('clientId', 'x');
    await platform.secrets.clear();
    expect(sync.secretClear).toHaveBeenCalledOnce();
    const response = await platform.fetch('https://www.googleapis.com/x', { method: 'GET' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('body');
  });

  it('passes openLogin and copyText on, and leaves them out when the preload has none', async () => {
    const base = {
      secretGet: vi.fn(),
      secretSet: vi.fn(),
      secretRemove: vi.fn(),
      secretClear: vi.fn(),
      fetch: vi.fn(),
    };
    const sync = {
      ...base,
      openLogin: vi.fn().mockResolvedValue(undefined),
      copyText: vi.fn().mockResolvedValue(undefined),
    };
    const platform = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn(), sync } })!.sync!;
    await platform.openLogin!('https://www.google.com/device');
    await platform.copyText!('ABCD-1234');
    expect(sync.openLogin).toHaveBeenCalledWith('https://www.google.com/device');
    expect(sync.copyText).toHaveBeenCalledWith('ABCD-1234');
    const bare = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn(), sync: base } })!.sync!;
    expect(bare.openLogin).toBeUndefined();
    expect(bare.copyText).toBeUndefined();
  });

  it('leaves sync out when the preload has none', () => {
    const bridge = electronBridge({ kakeibo: { load: vi.fn(), save: vi.fn() } })!;
    expect(bridge.sync).toBeUndefined();
  });
});
