import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';

const { createStorage } = createRequire(import.meta.url)('./storage.js');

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
