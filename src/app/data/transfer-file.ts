import { STORE_VERSION, StoreData } from './model';
import { RECEIPT_TYPES } from './storage';

/** Marks a file as an export of this app, so other JSON files are not mistaken for one. */
export const EXPORT_FORMAT = 'kakeibo-export';

/** Same limit as the receipt stores; larger images in a file are rejected. */
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

export interface ExportReceipt {
  mimeType: string;
  base64: string;
}

/** The single file moved between desktop and phone. `receipts` is keyed by `Transaction.receipt`. */
export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  /** The data version, `STORE_VERSION` of the app that wrote the file. */
  version: typeof STORE_VERSION;
  exportedAt: string;
  data: StoreData;
  receipts: Record<string, ExportReceipt>;
}

export type ParseFailure =
  'not-json' | 'not-export' | 'unknown-version' | 'invalid' | 'invalid-receipt';

export type ParseResult = { ok: true; file: ExportFile } | { ok: false; reason: ParseFailure };

/** Reads a receipt by the value stored in `Transaction.receipt`; absent on platforms without files. */
export type ReceiptReader = (path: string) => Promise<{ bytes: Uint8Array; mimeType: string }>;

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // Chunked, because spreading millions of arguments into fromCharCode overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const DATA_URL = /^data:([^;,]+);base64,(.*)$/s;

/**
 * Builds the export. Receipts that are data URLs are copied as they are; others are read with
 * `readReceipt`. A receipt that cannot be read is left out and each transaction using it counted in `missingReceipts`, so
 * the export still succeeds and the caller can tell the user.
 */
export async function buildExport(
  data: StoreData,
  readReceipt: ReceiptReader | undefined,
  now: Date = new Date(),
): Promise<{ file: ExportFile; missingReceipts: number }> {
  const receipts: Record<string, ExportReceipt> = {};
  let missingReceipts = 0;
  for (const tx of data.transactions) {
    const key = tx.receipt;
    if (!key || key in receipts) continue;
    const inline = DATA_URL.exec(key);
    if (inline) {
      receipts[key] = { mimeType: inline[1], base64: inline[2] };
      continue;
    }
    try {
      if (!readReceipt) throw new Error('No receipt access');
      const { bytes, mimeType } = await readReceipt(key);
      receipts[key] = { mimeType, base64: toBase64(bytes) };
    } catch {
      missingReceipts++;
    }
  }
  const file: ExportFile = {
    format: EXPORT_FORMAT,
    version: STORE_VERSION,
    exportedAt: now.toISOString(),
    data,
    receipts,
  };
  return { file, missingReceipts };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Parses and checks an export file before anything is changed. A file with another data version
 * is refused rather than guessed at.
 */
export function parseExport(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  if (!isObject(raw) || raw['format'] !== EXPORT_FORMAT) return { ok: false, reason: 'not-export' };
  if (raw['version'] !== STORE_VERSION) return { ok: false, reason: 'unknown-version' };
  const data = raw['data'];
  if (
    !isObject(data) ||
    data['version'] !== STORE_VERSION ||
    !Array.isArray(data['categories']) ||
    !Array.isArray(data['transactions']) ||
    !Array.isArray(data['recurring']) ||
    !isObject(data['game']) ||
    !isObject(data['settings']) ||
    !isObject(raw['receipts'])
  ) {
    return { ok: false, reason: 'invalid' };
  }
  // Every record must at least have the ids the app looks records and categories up by.
  const hasId = (v: unknown) => isObject(v) && typeof v['id'] === 'string';
  const hasCategory = (v: unknown) =>
    hasId(v) && typeof (v as { categoryId?: unknown }).categoryId === 'string';
  if (
    !(data['categories'] as unknown[]).every(hasId) ||
    !(data['transactions'] as unknown[]).every(hasCategory) ||
    !(data['recurring'] as unknown[]).every(hasCategory)
  ) {
    return { ok: false, reason: 'invalid' };
  }
  const receipts = raw['receipts'] as Record<string, unknown>;
  for (const value of Object.values(receipts)) {
    if (
      !isObject(value) ||
      typeof value['mimeType'] !== 'string' ||
      !RECEIPT_TYPES.includes(value['mimeType']) ||
      typeof value['base64'] !== 'string' ||
      // Base64 carries 3 bytes per 4 characters.
      (value['base64'].length * 3) / 4 > MAX_RECEIPT_BYTES
    ) {
      return { ok: false, reason: 'invalid-receipt' };
    }
  }
  return { ok: true, file: raw as unknown as ExportFile };
}
