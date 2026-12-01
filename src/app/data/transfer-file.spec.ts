import { emptyData } from './store';
import { buildExport, EXPORT_FORMAT, fromBase64, parseExport, toBase64 } from './transfer-file';

const tx = (id: string, receipt?: string) => ({
  id,
  amountCents: 100,
  categoryId: 'food',
  date: '2026-12-01',
  note: '',
  source: 'manual' as const,
  ...(receipt && { receipt }),
});

describe('transfer file', () => {
  it('round-trips bytes through base64', () => {
    const bytes = new Uint8Array(70000).map((_, i) => i % 251);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });

  it('exports receipts read from files and copies data URLs as they are', async () => {
    const data = {
      ...emptyData(),
      transactions: [tx('a', 'receipts/x.png'), tx('b', 'data:image/png;base64,AQI=')],
    };
    const readReceipt = vi
      .fn()
      .mockResolvedValue({ bytes: new Uint8Array([1, 2]), mimeType: 'image/png' });
    const { file, missingReceipts } = await buildExport(
      data,
      readReceipt,
      new Date('2026-12-01T10:00:00Z'),
    );
    expect(readReceipt).toHaveBeenCalledOnce();
    expect(file.receipts['receipts/x.png']).toEqual({ mimeType: 'image/png', base64: 'AQI=' });
    expect(file.receipts['data:image/png;base64,AQI=']).toEqual({
      mimeType: 'image/png',
      base64: 'AQI=',
    });
    expect(file.exportedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(missingReceipts).toBe(0);
  });

  it('counts each transaction whose receipt it cannot read instead of failing', async () => {
    const data = {
      ...emptyData(),
      transactions: [tx('a', 'receipts/gone.png'), tx('b', 'receipts/gone.png')],
    };
    const readReceipt = vi.fn().mockRejectedValue(new Error('missing'));
    const { file, missingReceipts } = await buildExport(data, readReceipt);
    expect(file.receipts).toEqual({});
    expect(missingReceipts).toBe(2);
  });

  it('parses what it wrote', async () => {
    const { file } = await buildExport(emptyData(), undefined);
    const result = parseExport(JSON.stringify(file));
    expect(result).toEqual({ ok: true, file });
  });

  it('rejects an unknown data version', async () => {
    const { file } = await buildExport(emptyData(), undefined);
    expect(parseExport(JSON.stringify({ ...file, version: 2 }))).toEqual({
      ok: false,
      reason: 'unknown-version',
    });
    expect(parseExport(JSON.stringify({ ...file, version: undefined }))).toEqual({
      ok: false,
      reason: 'unknown-version',
    });
  });

  it('rejects text that is not an export', () => {
    expect(parseExport('nope')).toEqual({ ok: false, reason: 'not-json' });
    expect(parseExport('[]')).toEqual({ ok: false, reason: 'not-export' });
    expect(parseExport(JSON.stringify({ version: 1, data: emptyData() }))).toEqual({
      ok: false,
      reason: 'not-export',
    });
  });

  it('rejects a file whose data is malformed', async () => {
    const { file } = await buildExport(emptyData(), undefined);
    const broken = { ...file, data: { ...file.data, transactions: 'x' } };
    expect(parseExport(JSON.stringify(broken))).toEqual({ ok: false, reason: 'invalid' });
    expect(file.format).toBe(EXPORT_FORMAT);
  });

  it('rejects a receipt with a disallowed type', async () => {
    const { file } = await buildExport(emptyData(), undefined);
    const bad = { ...file, receipts: { r: { mimeType: 'text/html', base64: 'AA==' } } };
    expect(parseExport(JSON.stringify(bad))).toEqual({ ok: false, reason: 'invalid-receipt' });
  });

  it('rejects records that are null or lack an id or category', async () => {
    const { file } = await buildExport(emptyData(), undefined);
    for (const data of [
      { ...file.data, transactions: [null] },
      { ...file.data, transactions: [{ id: 'a' }] },
      { ...file.data, categories: [{ name: 'x' }] },
      { ...file.data, recurring: [{ id: 'r' }] },
    ]) {
      expect(parseExport(JSON.stringify({ ...file, data }))).toEqual({
        ok: false,
        reason: 'invalid',
      });
    }
  });
});
