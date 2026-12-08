/** Reads the text of a receipt photo on the device. Present on Capacitor only. */
export interface ReceiptReader {
  /** The recognized text lines, or `null` when recognition failed. Never rejects. */
  read(image: Blob): Promise<string[] | null>;
}

interface OcrApi {
  recognize(options: { image: string }): Promise<{ lines?: unknown }>;
}

interface CapacitorWindow {
  Capacitor?: {
    nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
  };
}

/** The `ReceiptOcr` plugin through `Capacitor.nativePromise`, as the other native bridges do. */
export function nativeReceiptReader(win: object = window): ReceiptReader | null {
  const capacitor = (win as CapacitorWindow).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  return createReceiptReader({
    recognize: (options) =>
      call.call(capacitor, 'ReceiptOcr', 'recognize', options) as Promise<{ lines?: unknown }>,
  });
}

export function createReceiptReader(ocr: OcrApi): ReceiptReader {
  return {
    async read(image) {
      try {
        const { lines } = await ocr.recognize({ image: await toBase64(image) });
        if (!Array.isArray(lines)) return null;
        return lines.filter((line): line is string => typeof line === 'string');
      } catch {
        return null;
      }
    },
  };
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  // Chunked, because spreading a megabyte into one call exceeds the argument limit.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
