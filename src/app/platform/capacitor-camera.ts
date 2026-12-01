/** Where a receipt photo comes from. */
export type ReceiptSource = 'camera' | 'gallery';

export type CaptureResult =
  { ok: true; file: File } | { ok: false; reason: 'cancelled' | 'denied' | 'failed' };

/** Takes or picks a receipt photo. Present on Capacitor only. */
export interface ReceiptCamera {
  capture(source: ReceiptSource): Promise<CaptureResult>;
}

/** The part of `@capacitor/camera` this module calls. */
export interface CameraApi {
  takePhoto(o: PhotoOptions): Promise<{ webPath?: string }>;
  chooseFromGallery(o: PhotoOptions): Promise<{ results: { webPath?: string }[] }>;
}

interface PhotoOptions {
  quality: number;
  targetWidth: number;
  targetHeight: number;
  correctOrientation: boolean;
}

interface CapacitorWindow {
  Capacitor?: {
    nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
  };
}

/**
 * Photos are scaled down to fit this box, keeping the aspect ratio. A receipt stays legible at
 * 1600 px and a JPEG of that size is far below the 10 MB receipt limit.
 */
export const RECEIPT_MAX_EDGE = 1600;
const JPEG_QUALITY = 80;

const PHOTO_OPTIONS: PhotoOptions = {
  quality: JPEG_QUALITY,
  targetWidth: RECEIPT_MAX_EDGE,
  targetHeight: RECEIPT_MAX_EDGE,
  correctOrientation: true,
};

// `CameraErrorCode` values of `@capacitor/camera`.
const DENIED_CODES = ['OS-PLUG-CAMR-0003', 'OS-PLUG-CAMR-0005'];
const CANCELLED_CODES = ['OS-PLUG-CAMR-0006', 'OS-PLUG-CAMR-0020'];

/**
 * The camera plugin, called through `Capacitor.nativePromise` like the other plugins, so `src/`
 * needs no `@capacitor/camera`. The Android shell asks for the camera permission when the
 * plugin is first used, because `CAMERA` is declared in its manifest.
 */
export function nativeCamera(
  win: object = window,
  fetchImage: typeof fetch = (input, init) => fetch(input, init),
): ReceiptCamera | null {
  const capacitor = (win as CapacitorWindow).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  const method =
    <T>(name: string) =>
    (options: object) =>
      call.call(capacitor, 'Camera', name, options) as Promise<T>;
  return createReceiptCamera(
    {
      takePhoto: method('takePhoto'),
      chooseFromGallery: method('chooseFromGallery'),
    },
    fetchImage,
  );
}

export function createReceiptCamera(
  camera: CameraApi,
  fetchImage: typeof fetch = (input, init) => fetch(input, init),
): ReceiptCamera {
  return {
    async capture(source) {
      try {
        const webPath =
          source === 'camera'
            ? (await camera.takePhoto(PHOTO_OPTIONS)).webPath
            : (await camera.chooseFromGallery(PHOTO_OPTIONS)).results[0]?.webPath;
        if (!webPath) return { ok: false, reason: 'cancelled' };
        const blob = await (await fetchImage(webPath)).blob();
        const type = blob.type || 'image/jpeg';
        return { ok: true, file: new File([blob], `receipt.${extensionOf(type)}`, { type }) };
      } catch (err) {
        return { ok: false, reason: reasonOf(err) };
      }
    },
  };
}

function reasonOf(err: unknown): 'cancelled' | 'denied' | 'failed' {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string') {
    if (DENIED_CODES.includes(code)) return 'denied';
    if (CANCELLED_CODES.includes(code)) return 'cancelled';
  }
  console.error('Receipt photo failed', err);
  return 'failed';
}

function extensionOf(mimeType: string): string {
  const subtype = mimeType.split('/')[1] ?? 'jpeg';
  return subtype === 'jpeg' ? 'jpg' : subtype;
}
