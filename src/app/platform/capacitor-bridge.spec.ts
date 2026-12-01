import { emptyData } from '../data/store';
import {
  capacitorBridge,
  createCapacitorBridge,
  FilesystemApi,
  ShareApi,
} from './capacitor-bridge';

/** In-memory stand-in for the Filesystem plugin. Binary writes are kept as base64 text. */
function fakeFilesystem(options: { renameReplaces?: boolean } = {}) {
  const { renameReplaces = true } = options;
  const files = new Map<string, string>();
  const missing = () => new Error('File does not exist');
  const api: FilesystemApi = {
    readFile: async ({ path }) => {
      if (!files.has(path)) throw missing();
      return { data: files.get(path)! };
    },
    writeFile: async ({ path, data }) => void files.set(path, data),
    rename: async ({ from, to }) => {
      if (!files.has(from)) throw missing();
      if (!renameReplaces && files.has(to)) throw new Error('Destination exists');
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    deleteFile: async ({ path }) => {
      if (!files.delete(path)) throw missing();
    },
    readdir: async ({ path }) => {
      const prefix = path ? `${path}/` : '';
      const names = new Set<string>();
      for (const key of files.keys()) {
        if (key.startsWith(prefix)) names.add(key.slice(prefix.length).split('/')[0]);
      }
      return { files: [...names].map((name) => ({ name })) };
    },
    rmdir: async ({ path }) => {
      for (const key of [...files.keys()]) if (key.startsWith(`${path}/`)) files.delete(key);
    },
  };
  return { api, files };
}

describe('capacitorBridge', () => {
  it('is null without a plugin registry', () => {
    expect(capacitorBridge({})).toBeNull();
    expect(capacitorBridge({ Capacitor: {} })).toBeNull();
  });

  it('calls the Filesystem plugin through nativePromise', async () => {
    const nativePromise = vi.fn().mockResolvedValue({ files: [] });
    const bridge = capacitorBridge({ Capacitor: { nativePromise } })!;
    expect(await bridge.load()).toBeNull();
    expect(nativePromise).toHaveBeenCalledWith('Filesystem', 'readdir', {
      path: '',
      directory: 'DATA',
    });
  });
});

describe('capacitor storage', () => {
  it('returns null when there is no file', async () => {
    expect(await createCapacitorBridge(fakeFilesystem().api).load()).toBeNull();
  });

  it('round-trips data through a new bridge, as after an app restart', async () => {
    const { api } = fakeFilesystem();
    const data = { ...emptyData(), categories: [] };
    await createCapacitorBridge(api).save(data);
    expect(await createCapacitorBridge(api).load()).toEqual(data);
  });

  it('writes the desktop file format: kakeibo.json, two-space JSON, no temp file left', async () => {
    const { api, files } = fakeFilesystem();
    const data = emptyData();
    await createCapacitorBridge(api).save(data);
    expect([...files.keys()]).toEqual(['kakeibo.json']);
    expect(files.get('kakeibo.json')).toBe(JSON.stringify(data, null, 2));
  });

  it('loads a file written by the desktop', async () => {
    const { api, files } = fakeFilesystem();
    const desktop = { version: 1, note: 'ä€' };
    files.set('kakeibo.json', JSON.stringify(desktop, null, 2));
    expect(await createCapacitorBridge(api).load()).toEqual(desktop);
  });

  it('replaces an existing file on a second save', async () => {
    const { api } = fakeFilesystem();
    const bridge = createCapacitorBridge(api);
    await bridge.save({ version: 1, n: 1 } as never);
    await bridge.save({ version: 1, n: 2 } as never);
    expect(((await bridge.load()) as never as { n: number }).n).toBe(2);
  });

  it('replaces an existing file when rename does not overwrite', async () => {
    const { api, files } = fakeFilesystem({ renameReplaces: false });
    const bridge = createCapacitorBridge(api);
    await bridge.save({ version: 1, n: 1 } as never);
    await bridge.save({ version: 1, n: 2 } as never);
    expect([...files.keys()]).toEqual(['kakeibo.json']);
    expect(((await bridge.load()) as never as { n: number }).n).toBe(2);
  });

  it('does not mistake a failed directory listing for an empty folder', async () => {
    const { api } = fakeFilesystem();
    vi.spyOn(api, 'readdir').mockRejectedValue(new Error('I/O error'));
    const bridge = createCapacitorBridge(api);
    await expect(bridge.load()).rejects.toThrow('I/O error');
    await expect(bridge.reset!()).rejects.toThrow('I/O error');
  });

  it('keeps the data file when the temp file is gone and rename fails', async () => {
    const { api, files } = fakeFilesystem({ renameReplaces: false });
    const bridge = createCapacitorBridge(api);
    await bridge.save({ version: 1, n: 1 } as never);
    vi.spyOn(api, 'writeFile').mockResolvedValue(undefined); // the temp file never appears
    vi.spyOn(api, 'rename').mockRejectedValue(new Error('rename failed'));
    await expect(bridge.save({ version: 1, n: 2 } as never)).rejects.toThrow('rename failed');
    expect(files.has('kakeibo.json')).toBe(true);
  });

  it('keeps writes in call order when saves overlap', async () => {
    const { api } = fakeFilesystem();
    const bridge = createCapacitorBridge(api);
    await Promise.all([1, 2, 3, 4, 5].map((n) => bridge.save({ version: 1, n } as never)));
    expect(((await bridge.load()) as never as { n: number }).n).toBe(5);
  });

  it('keeps accepting saves after a failed write', async () => {
    const { api } = fakeFilesystem();
    const writeFile = vi.spyOn(api, 'writeFile').mockRejectedValueOnce(new Error('disk full'));
    const bridge = createCapacitorBridge(api);
    await expect(bridge.save({ version: 1 } as never)).rejects.toThrow('disk full');
    await bridge.save({ version: 1, n: 2 } as never);
    expect(writeFile).toHaveBeenCalledTimes(2);
    expect(((await bridge.load()) as never as { n: number }).n).toBe(2);
  });

  it('leaves the old file intact when the crash happens during the temp write', async () => {
    const { api, files } = fakeFilesystem();
    const bridge = createCapacitorBridge(api);
    await bridge.save({ version: 1, n: 1 } as never);
    // The process dies after a partial temp write: no rename follows.
    files.set('kakeibo.json.tmp', '{ "version": 1, "n": ');
    expect(((await bridge.load()) as never as { n: number }).n).toBe(1);
  });

  it('recovers from a complete temp file when the data file is missing', async () => {
    const { api, files } = fakeFilesystem();
    files.set('kakeibo.json.tmp', JSON.stringify({ version: 1, n: 3 }));
    expect(((await createCapacitorBridge(api).load()) as never as { n: number }).n).toBe(3);
    expect([...files.keys()]).toEqual(['kakeibo.json']);
  });

  it('ignores a half-written temp file when the data file is missing', async () => {
    const { api, files } = fakeFilesystem();
    files.set('kakeibo.json.tmp', '{ "version": 1, "n": ');
    expect(await createCapacitorBridge(api).load()).toBeNull();
  });

  it('moves a corrupt file to .bak and starts empty', async () => {
    const { api, files } = fakeFilesystem();
    files.set('kakeibo.json', '{ not json');
    expect(await createCapacitorBridge(api).load()).toBeNull();
    const [bak] = [...files.keys()];
    expect(bak).toMatch(/^kakeibo\.json\.\d+\.bak$/);
    expect(files.get(bak)).toBe('{ not json');
  });

  it('treats an unknown version like a corrupt file', async () => {
    const { api, files } = fakeFilesystem();
    files.set('kakeibo.json', JSON.stringify({ version: 99 }));
    expect(await createCapacitorBridge(api).load()).toBeNull();
    expect([...files.keys()]).toEqual([expect.stringMatching(/^kakeibo\.json\.\d+\.bak$/)]);
  });
});

describe('capacitor receipts', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

  it('stores the image under receipts/ and returns the desktop-style relative path', async () => {
    const { api, files } = fakeFilesystem();
    const path = await createCapacitorBridge(api).saveReceipt!(png, 'image/png');
    expect(path).toMatch(/^receipts\/[0-9a-f-]{36}\.png$/);
    expect(files.get(path)).toBe(btoa(String.fromCharCode(...png)));
  });

  it('maps the MIME type to the same extension as the desktop', async () => {
    const { api } = fakeFilesystem();
    const bridge = createCapacitorBridge(api);
    expect(await bridge.saveReceipt!(png, 'image/jpeg')).toMatch(/\.jpg$/);
    expect(await bridge.saveReceipt!(png, 'image/heic')).toMatch(/\.heic$/);
  });

  it('gives each receipt its own file', async () => {
    const { api, files } = fakeFilesystem();
    const bridge = createCapacitorBridge(api);
    await bridge.saveReceipt!(png, 'image/png');
    await bridge.saveReceipt!(png, 'image/png');
    expect(files.size).toBe(2);
  });

  it('rejects types outside the allowlist, including prototype keys', async () => {
    const bridge = createCapacitorBridge(fakeFilesystem().api);
    await expect(bridge.saveReceipt!(png, 'application/pdf')).rejects.toThrow('Unsupported');
    await expect(bridge.saveReceipt!(png, 'constructor')).rejects.toThrow('Unsupported');
  });

  it('rejects empty and oversized images', async () => {
    const bridge = createCapacitorBridge(fakeFilesystem().api);
    await expect(bridge.saveReceipt!(new Uint8Array(0), 'image/png')).rejects.toThrow('1 byte');
    await expect(
      bridge.saveReceipt!(new Uint8Array(10 * 1024 * 1024 + 1), 'image/png'),
    ).rejects.toThrow('10 MB');
  });

  it('encodes large images without overflowing the call stack', async () => {
    const { api, files } = fakeFilesystem();
    const big = new Uint8Array(1024 * 1024).fill(7);
    const path = await createCapacitorBridge(api).saveReceipt!(big, 'image/png');
    expect(atob(files.get(path)!).length).toBe(big.length);
  });
});

describe('capacitor reset', () => {
  it('deletes data, temp file, backups and receipts, and nothing else', async () => {
    const { api, files } = fakeFilesystem();
    const bridge = createCapacitorBridge(api);
    await bridge.save(emptyData());
    await bridge.saveReceipt!(new Uint8Array([1]), 'image/png');
    files.set('kakeibo.json.tmp', '{}');
    files.set('kakeibo.json.123.bak', '{');
    files.set('other.txt', 'keep');
    await bridge.reset!();
    expect([...files.keys()]).toEqual(['other.txt']);
    expect(await bridge.load()).toBeNull();
  });

  it('works when nothing is stored', async () => {
    await expect(createCapacitorBridge(fakeFilesystem().api).reset!()).resolves.toBeUndefined();
  });
});

describe('capacitor receipts and export', () => {
  const uuid = '123e4567-e89b-12d3-a456-426614174000';

  it('reads back a saved receipt with its type', async () => {
    const { api } = fakeFilesystem();
    const bridge = createCapacitorBridge(api);
    const path = await bridge.saveReceipt!(new Uint8Array([9, 8, 7]), 'image/png');
    expect(await bridge.readReceipt!(path)).toEqual({
      bytes: new Uint8Array([9, 8, 7]),
      mimeType: 'image/png',
    });
  });

  it('refuses paths that saveReceipt does not produce', async () => {
    const bridge = createCapacitorBridge(fakeFilesystem().api);
    for (const path of [
      'kakeibo.json',
      '../kakeibo.json',
      `receipts/../${uuid}.png`,
      `receipts/${uuid}.txt`,
    ]) {
      await expect(bridge.readReceipt!(path)).rejects.toThrow('Not a receipt path');
    }
  });

  it('offers exportFile only with the share plugin', () => {
    const { api } = fakeFilesystem();
    expect(createCapacitorBridge(api).exportFile).toBeUndefined();
    expect(createCapacitorBridge(api, undefined, { share: vi.fn() }).exportFile).toBeDefined();
  });

  it('writes the export to the cache and shares its URI', async () => {
    const { api } = fakeFilesystem();
    const write = vi.spyOn(api, 'writeFile').mockResolvedValue({ uri: 'file:///cache/x.json' });
    const del = vi.spyOn(api, 'deleteFile').mockResolvedValue();
    const share: ShareApi = { share: vi.fn().mockResolvedValue({}) };
    const bridge = createCapacitorBridge(api, undefined, share);
    expect(await bridge.exportFile!('x.json', '{}')).toBe(true);
    expect(write).toHaveBeenCalledWith({
      path: 'x.json',
      directory: 'CACHE',
      data: '{}',
      encoding: 'utf8',
    });
    expect(share.share).toHaveBeenCalledWith({ title: 'x.json', files: ['file:///cache/x.json'] });
    expect(del).toHaveBeenCalledWith({ path: 'x.json', directory: 'CACHE' });
  });

  it('returns false when the user closes the share sheet and rethrows other errors', async () => {
    const { api } = fakeFilesystem();
    vi.spyOn(api, 'writeFile').mockResolvedValue({ uri: 'file:///cache/x.json' });
    const share = { share: vi.fn().mockRejectedValue(new Error('Share canceled')) };
    expect(await createCapacitorBridge(api, undefined, share).exportFile!('x.json', '{}')).toBe(
      false,
    );
    share.share.mockRejectedValue(new Error('boom'));
    await expect(
      createCapacitorBridge(api, undefined, share).exportFile!('x.json', '{}'),
    ).rejects.toThrow('boom');
  });
});

describe('capacitor receipt url', () => {
  it('turns the stored file into a WebView url', async () => {
    const { api } = fakeFilesystem();
    const getUri = vi.fn().mockResolvedValue({ uri: 'file:///data/receipts/a.jpg' });
    const bridge = createCapacitorBridge({ ...api, getUri }, (uri) =>
      uri.replace('file://', 'http://localhost/_capacitor_file_'),
    );
    expect(await bridge.receiptUrl!('receipts/a.jpg')).toBe(
      'http://localhost/_capacitor_file_/data/receipts/a.jpg',
    );
    expect(getUri).toHaveBeenCalledWith({ path: 'receipts/a.jpg', directory: 'DATA' });
  });

  it('is absent without a url converter', () => {
    expect(createCapacitorBridge(fakeFilesystem().api).receiptUrl).toBeUndefined();
  });
});
