/** Where a receipt photo comes from. */
export type ReceiptSource = 'camera' | 'gallery';

export type CaptureResult =
  { ok: true; file: File } | { ok: false; reason: 'cancelled' | 'denied' | 'failed' };

/** Takes or picks a receipt photo. Present on Capacitor only. */
export interface ReceiptCamera {
  capture(source: ReceiptSource): Promise<CaptureResult>;
  /**
   * Android may kill the app while the camera is open. The photo then arrives after the restart,
   * not through the `capture` promise. The handler gets it once; it runs at most once per start.
   */
  onRestored?(handler: (result: CaptureResult) => void): void;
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
    nativeCallback?: (
      plugin: string,
      method: string,
      options: object,
      callback: (data: unknown) => void,
    ) => unknown;
  };
}

/** What `@capacitor/app` reports as `appRestoredResult` after Android killed the app. */
interface RestoredResult {
  pluginId?: string;
  methodName?: string;
  success?: boolean;
  error?: { code?: unknown; message?: unknown };
  data?: { webPath?: string; results?: { webPath?: string }[] };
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
  scale: ImageScaler = scaleToFit,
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
      // `getPhoto` is deprecated but the only camera call whose result survives Android killing
      // the app; `takePhoto` keeps its pending call in memory only.
      takePhoto: (o) =>
        method<{ webPath?: string }>('getPhoto')({
          quality: o.quality,
          width: o.targetWidth,
          height: o.targetHeight,
          correctOrientation: o.correctOrientation,
          source: 'CAMERA',
          resultType: 'uri',
        }),
      chooseFromGallery: method('chooseFromGallery'),
    },
    fetchImage,
    scale,
    (handler) =>
      capacitor.nativeCallback?.call(
        capacitor,
        'App',
        'addListener',
        { eventName: 'appRestoredResult' },
        (data) => handler(data as RestoredResult),
      ),
  );
}

/** Shrinks an image to fit `RECEIPT_MAX_EDGE`; returns it as it is when it is small enough or cannot be decoded. */
export type ImageScaler = (image: Blob) => Promise<Blob>;

/**
 * The plugin applies `targetWidth`/`targetHeight` to camera photos but, on Android, not to
 * gallery picks, so both sources are scaled here.
 */
export const scaleToFit: ImageScaler = async (image) => {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' });
  } catch {
    return image;
  }
  try {
    const ratio = Math.min(1, RECEIPT_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (ratio === 1) return image;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const scaled = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY / 100),
    );
    return scaled ?? image;
  } finally {
    bitmap.close();
  }
};

export function createReceiptCamera(
  camera: CameraApi,
  fetchImage: typeof fetch = (input, init) => fetch(input, init),
  scale: ImageScaler = scaleToFit,
  listenRestored?: (handler: (result: RestoredResult) => void) => void,
): ReceiptCamera {
  const load = async (webPath: string | undefined): Promise<CaptureResult> => {
    try {
      if (!webPath) return { ok: false, reason: 'cancelled' };
      const blob = await scale(await (await fetchImage(webPath)).blob());
      const type = blob.type || 'image/jpeg';
      return { ok: true, file: new File([blob], `receipt.${extensionOf(type)}`, { type }) };
    } catch (err) {
      return { ok: false, reason: reasonOf(err) };
    }
  };
  return {
    async capture(source) {
      try {
        const webPath =
          source === 'camera'
            ? (await camera.takePhoto(PHOTO_OPTIONS)).webPath
            : (await camera.chooseFromGallery(PHOTO_OPTIONS)).results[0]?.webPath;
        return await load(webPath);
      } catch (err) {
        return { ok: false, reason: reasonOf(err) };
      }
    },
    onRestored:
      listenRestored &&
      ((handler) =>
        listenRestored((restored) => {
          if (restored.pluginId !== 'Camera') return;
          if (restored.success === false) {
            handler({ ok: false, reason: reasonOf(restored.error) });
            return;
          }
          const webPath = restored.data?.webPath ?? restored.data?.results?.[0]?.webPath;
          void load(webPath).then(handler);
        })),
  };
}

function reasonOf(err: unknown): 'cancelled' | 'denied' | 'failed' {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string') {
    if (DENIED_CODES.includes(code)) return 'denied';
    if (CANCELLED_CODES.includes(code)) return 'cancelled';
  }
  // `getPhoto` rejects without a code; these are its messages.
  const message = (err as { message?: unknown } | null)?.message;
  if (message === 'User cancelled photos app') return 'cancelled';
  if (message === 'User denied access to camera') return 'denied';
  console.error('Receipt photo failed', err);
  return 'failed';
}

function extensionOf(mimeType: string): string {
  const subtype = mimeType.split('/')[1] ?? 'jpeg';
  return subtype === 'jpeg' ? 'jpg' : subtype;
}
