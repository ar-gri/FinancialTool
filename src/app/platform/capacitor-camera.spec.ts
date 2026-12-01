import { CameraApi, createReceiptCamera, nativeCamera, RECEIPT_MAX_EDGE } from './capacitor-camera';

const image = (type = 'image/jpeg') => ({
  blob: async () => new Blob([new Uint8Array([1, 2])], { type }),
});

function setup(overrides: Partial<CameraApi> = {}, type?: string) {
  const api: CameraApi = {
    takePhoto: vi.fn().mockResolvedValue({ webPath: 'http://localhost/_capacitor_file_/a.jpg' }),
    chooseFromGallery: vi
      .fn()
      .mockResolvedValue({ results: [{ webPath: 'http://localhost/_capacitor_file_/b.jpg' }] }),
    ...overrides,
  };
  const fetchImage = vi.fn().mockImplementation(async () => image(type));
  return { api, fetchImage, camera: createReceiptCamera(api, fetchImage as never, async (b) => b) };
}

describe('createReceiptCamera', () => {
  it('takes a photo scaled to the receipt size and returns it as a file', async () => {
    const { api, camera, fetchImage } = setup();
    const result = await camera.capture('camera');
    expect(api.takePhoto).toHaveBeenCalledWith({
      quality: 80,
      targetWidth: RECEIPT_MAX_EDGE,
      targetHeight: RECEIPT_MAX_EDGE,
      correctOrientation: true,
    });
    expect(fetchImage).toHaveBeenCalledWith('http://localhost/_capacitor_file_/a.jpg');
    expect(result.ok && result.file.type).toBe('image/jpeg');
    expect(result.ok && result.file.name).toBe('receipt.jpg');
  });

  it('scales the photo from either source', async () => {
    const small = new Blob([new Uint8Array([7])], { type: 'image/jpeg' });
    const scale = vi.fn().mockResolvedValue(small);
    const { api, fetchImage } = setup();
    const camera = createReceiptCamera(api, fetchImage as never, scale);
    for (const source of ['camera', 'gallery'] as const) {
      const result = await camera.capture(source);
      expect(result.ok && result.file.size).toBe(1);
    }
    expect(scale).toHaveBeenCalledTimes(2);
  });

  it('picks from the gallery with the same scaling', async () => {
    const { api, camera, fetchImage } = setup();
    const result = await camera.capture('gallery');
    expect(api.chooseFromGallery).toHaveBeenCalledWith(
      expect.objectContaining({ targetWidth: RECEIPT_MAX_EDGE, targetHeight: RECEIPT_MAX_EDGE }),
    );
    expect(fetchImage).toHaveBeenCalledWith('http://localhost/_capacitor_file_/b.jpg');
    expect(result.ok).toBe(true);
  });

  it('keeps the type the plugin returns', async () => {
    const result = await setup({}, 'image/png').camera.capture('camera');
    expect(result.ok && result.file.name).toBe('receipt.png');
  });

  it('reports an empty gallery selection as cancelled', async () => {
    const { camera } = setup({ chooseFromGallery: vi.fn().mockResolvedValue({ results: [] }) });
    expect(await camera.capture('gallery')).toEqual({ ok: false, reason: 'cancelled' });
  });

  it.each([
    ['OS-PLUG-CAMR-0003', 'denied'],
    ['OS-PLUG-CAMR-0005', 'denied'],
    ['OS-PLUG-CAMR-0006', 'cancelled'],
    ['OS-PLUG-CAMR-0020', 'cancelled'],
    ['OS-PLUG-CAMR-0010', 'failed'],
  ])('maps plugin error %s to %s', async (code, reason) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { camera } = setup({
      takePhoto: vi.fn().mockRejectedValue({ code, message: 'x' }),
      chooseFromGallery: vi.fn().mockRejectedValue({ code, message: 'x' }),
    });
    expect(await camera.capture('camera')).toEqual({ ok: false, reason });
    expect(await camera.capture('gallery')).toEqual({ ok: false, reason });
  });

  it('reports an unreadable photo file as failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { api } = setup();
    const camera = createReceiptCamera(api, vi.fn().mockRejectedValue(new Error('gone')) as never);
    expect(await camera.capture('camera')).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('nativeCamera', () => {
  it('is null without a plugin registry', () => {
    expect(nativeCamera({})).toBeNull();
  });

  it('calls the Camera plugin through nativePromise', async () => {
    const nativePromise = vi.fn().mockResolvedValue({ webPath: 'x' });
    const fetchImage = vi.fn().mockImplementation(async () => image());
    await nativeCamera(
      { Capacitor: { nativePromise } },
      fetchImage as never,
      async (b) => b,
    )!.capture('camera');
    expect(nativePromise).toHaveBeenCalledWith('Camera', 'takePhoto', expect.any(Object));
  });
});
