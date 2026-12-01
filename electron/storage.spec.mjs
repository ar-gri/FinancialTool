import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';

const { createStorage, createReceiptStore, MAX_RECEIPT_BYTES } = createRequire(import.meta.url)(
  './storage.js',
);

let dir;
let file;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'kakeibo-'));
  file = join(dir, 'kakeibo.json');
});

describe('storage', () => {
  it('returns null when the file does not exist', async () => {
    expect(await createStorage(file).load()).toBeNull();
  });

  it('round-trips saved data', async () => {
    const storage = createStorage(file);
    await storage.save({ version: 1, value: 'ä' });
    expect(await storage.load()).toEqual({ version: 1, value: 'ä' });
    expect(await readdir(dir)).toEqual(['kakeibo.json']);
  });

  it('keeps writes in call order when saves overlap', async () => {
    const storage = createStorage(file);
    const saves = [1, 2, 3, 4, 5].map((n) => storage.save({ version: 1, n }));
    await Promise.all(saves);
    expect((await storage.load()).n).toBe(5);
  });

  it('moves a corrupt file to .bak and starts empty', async () => {
    await writeFile(file, '{ not json');
    expect(await createStorage(file).load()).toBeNull();
    const [bak] = await readdir(dir);
    expect(bak).toMatch(/^kakeibo\.json\.\d+\.bak$/);
    expect(await readFile(join(dir, bak), 'utf8')).toBe('{ not json');
  });

  it('treats an unknown version like a corrupt file', async () => {
    await writeFile(file, JSON.stringify({ version: 99 }));
    expect(await createStorage(file).load()).toBeNull();
    expect(await readdir(dir)).toEqual([expect.stringMatching(/^kakeibo\.json\.\d+\.bak$/)]);
  });

  it('keeps accepting saves after a failed write', async () => {
    const target = join(dir, 'later', 'kakeibo.json');
    const storage = createStorage(target);
    await expect(storage.save({ version: 1 })).rejects.toThrow();
    await mkdir(join(dir, 'later'));
    await storage.save({ version: 1, n: 2 });
    expect((await storage.load()).n).toBe(2);
  });
});

describe('storage clear', () => {
  it('removes the file, the temp file and backups but nothing else', async () => {
    const storage = createStorage(file);
    await storage.save({ version: 1 });
    await writeFile(`${file}.tmp`, 'x');
    await writeFile(`${file}.123.bak`, 'x');
    await writeFile(join(dir, 'secrets.json'), 'x');
    await storage.clear();
    expect(await readdir(dir)).toEqual(['secrets.json']);
    expect(await storage.load()).toBeNull();
  });

  it('waits for queued saves, so none is written after the clear', async () => {
    const storage = createStorage(file);
    const saved = storage.save({ version: 1 });
    await storage.clear();
    await saved;
    expect(await readdir(dir)).toEqual([]);
  });

  it('succeeds when there is nothing to remove', async () => {
    await expect(createStorage(file).clear()).resolves.toBeUndefined();
  });
});

describe('receipt store', () => {
  it('writes the image into the receipts folder and returns a relative path', async () => {
    const receipts = createReceiptStore(join(dir, 'receipts'));
    const rel = await receipts.save(new Uint8Array([1, 2, 3]), 'image/png');
    expect(rel).toMatch(/^receipts\/[0-9a-f-]{36}\.png$/);
    expect([...(await readFile(join(dir, rel)))]).toEqual([1, 2, 3]);
  });

  it('gives every receipt its own file', async () => {
    const receipts = createReceiptStore(join(dir, 'receipts'));
    const a = await receipts.save(new Uint8Array([1]), 'image/jpeg');
    const b = await receipts.save(new Uint8Array([1]), 'image/jpeg');
    expect(a).not.toBe(b);
    expect(await readdir(join(dir, 'receipts'))).toHaveLength(2);
  });

  it('rejects types outside the allowlist, including path tricks', async () => {
    const receipts = createReceiptStore(join(dir, 'receipts'));
    for (const type of ['text/html', 'image/svg+xml', '../../evil', '__proto__', '']) {
      await expect(receipts.save(new Uint8Array([1]), type)).rejects.toThrow('Unsupported');
    }
    await expect(readdir(join(dir, 'receipts'))).rejects.toThrow();
  });

  it('rejects empty and oversized files', async () => {
    const receipts = createReceiptStore(join(dir, 'receipts'));
    await expect(receipts.save(new Uint8Array(0), 'image/png')).rejects.toThrow('between');
    await expect(receipts.save(new Uint8Array(MAX_RECEIPT_BYTES + 1), 'image/png')).rejects.toThrow(
      'between',
    );
  });
});

describe('receipt store read', () => {
  it('returns the bytes and type of a saved receipt', async () => {
    const receipts = createReceiptStore(join(dir, 'receipts'));
    const saved = await receipts.save(new Uint8Array([1, 2, 3]), 'image/jpeg');
    expect(await receipts.read(saved)).toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      mimeType: 'image/jpeg',
    });
  });

  it('refuses values that are not a path made by save', async () => {
    const receipts = createReceiptStore(join(dir, 'receipts'));
    await writeFile(join(dir, 'kakeibo.json'), '{}');
    for (const value of [
      '../kakeibo.json',
      'receipts/../kakeibo.json',
      'receipts/a.png',
      'x/y',
      '',
    ]) {
      await expect(receipts.read(value)).rejects.toThrow('Not a receipt path');
    }
  });
});

describe('receipt store clear', () => {
  it('deletes the folder with all receipts and tolerates a missing folder', async () => {
    const store = createReceiptStore(join(dir, 'receipts'));
    await store.save(new Uint8Array([1]), 'image/png');
    await store.clear();
    expect(await readdir(dir)).toEqual([]);
    await expect(store.clear()).resolves.toBeUndefined();
  });
});
