import { describe, expect, it, vi } from 'vitest';
import { createReceiptReader, nativeReceiptReader } from './receipt-ocr';

const image = new Blob([new Uint8Array([1, 2, 3, 255])], { type: 'image/jpeg' });

describe('createReceiptReader', () => {
  it('sends the image as base64 and returns the lines', async () => {
    const recognize = vi.fn().mockResolvedValue({ lines: ['REWE', 'SUMME 3,68'] });
    expect(await createReceiptReader({ recognize }).read(image)).toEqual(['REWE', 'SUMME 3,68']);
    expect(recognize).toHaveBeenCalledWith({ image: btoa('\x01\x02\x03\xff') });
  });

  it('handles images larger than one chunk', async () => {
    const recognize = vi.fn().mockResolvedValue({ lines: [] });
    const big = new Blob([new Uint8Array(100_000).fill(65)]);
    expect(await createReceiptReader({ recognize }).read(big)).toEqual([]);
    expect(recognize.mock.calls[0][0].image).toBe(btoa('A'.repeat(100_000)));
  });

  it('returns null when the plugin rejects', async () => {
    const recognize = vi.fn().mockRejectedValue(new Error('boom'));
    expect(await createReceiptReader({ recognize }).read(image)).toBeNull();
  });

  it('returns null for an answer without lines', async () => {
    const recognize = vi.fn().mockResolvedValue({});
    expect(await createReceiptReader({ recognize }).read(image)).toBeNull();
  });
});

describe('nativeReceiptReader', () => {
  it('is null outside Capacitor', () => {
    expect(nativeReceiptReader({})).toBeNull();
  });

  it('calls the ReceiptOcr plugin through nativePromise', async () => {
    const nativePromise = vi.fn().mockResolvedValue({ lines: ['a'] });
    const reader = nativeReceiptReader({ Capacitor: { nativePromise } })!;
    expect(await reader.read(image)).toEqual(['a']);
    expect(nativePromise).toHaveBeenCalledWith('ReceiptOcr', 'recognize', {
      image: btoa('\x01\x02\x03\xff'),
    });
  });
});
