import { SyncFetch } from '../sync/google-drive';

/** The part of `Response` the comdirect client reads. */
export interface HttpResponse {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<any>;
  /** The body as text; absent on test doubles that only offer `json`. */
  text?(): Promise<string>;
}

export interface HttpRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

export type HttpFetch = (url: string, init?: HttpRequest) => Promise<HttpResponse>;

interface NativeHttpResult {
  status: number;
  headers?: Record<string, string>;
  data?: unknown;
}

interface CapacitorGlobal {
  nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
}

const REQUEST_TIMEOUT_MS = 20_000;

/** The plugin parses the request body by content type, so it gets an object, not a string. */
function toNativeBody(body: string, headers: Record<string, string>): unknown {
  const type = Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1];
  if (type?.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(body));
  }
  if (type?.includes('application/json')) return JSON.parse(body);
  return body;
}

/**
 * A `fetch` replacement that sends the request through the native HTTP client of Capacitor
 * (`CapacitorHttp`). The WebView's own `fetch` would run into CORS: api.comdirect.de does not
 * answer preflight requests for the app's origin. A network failure rejects, as `fetch` does;
 * any HTTP status resolves. Returns `null` outside the Capacitor shell.
 */
export function nativeHttpFetch(win: object): HttpFetch | null {
  const capacitor = (win as { Capacitor?: CapacitorGlobal }).Capacitor;
  const call = capacitor?.nativePromise;
  if (!call) return null;
  return async (url, init = {}) => {
    const headers = init.headers ?? {};
    const options: Record<string, unknown> = {
      url,
      method: init.method ?? 'GET',
      headers,
      // Text, so the client parses it and a non-JSON error page cannot fail inside the plugin.
      responseType: 'text',
      // The native call cannot be cancelled by `signal`; these limits end it on their own.
      connectTimeout: REQUEST_TIMEOUT_MS,
      readTimeout: REQUEST_TIMEOUT_MS,
    };
    if (init.body !== undefined) options['data'] = toNativeBody(init.body, headers);
    const request = call.call(capacitor, 'CapacitorHttp', 'request', options) as Promise<unknown>;
    let onAbort: (() => void) | undefined;
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(new Error('aborted'));
      if (init.signal?.aborted) onAbort();
      else init.signal?.addEventListener('abort', onAbort, { once: true });
    });
    aborted.catch(() => {});
    let result: NativeHttpResult;
    try {
      result = (await Promise.race([request, aborted])) as NativeHttpResult;
    } finally {
      if (onAbort) init.signal?.removeEventListener('abort', onAbort);
    }
    const received = new Map(
      Object.entries(result.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
    );
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      headers: { get: (name) => received.get(name.toLowerCase()) ?? null },
      json: async () =>
        typeof result.data === 'string' ? JSON.parse(result.data) : (result.data ?? null),
      text: async () =>
        typeof result.data === 'string' ? result.data : JSON.stringify(result.data ?? ''),
    };
  };
}

/** `nativeHttpFetch` in the shape the sync uses; `null` outside the Capacitor shell. */
export function nativeSyncFetch(win: object): SyncFetch | null {
  const http = nativeHttpFetch(win);
  if (!http) return null;
  return async (url, init) => {
    const response = await http(url, init);
    return {
      ok: response.ok,
      status: response.status,
      text: async () => (await response.text?.()) ?? '',
    };
  };
}
