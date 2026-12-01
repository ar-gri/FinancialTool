/** The part of `Response` the comdirect client reads. */
export interface HttpResponse {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<any>;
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
    };
    if (init.body !== undefined) options['data'] = toNativeBody(init.body, headers);
    const request = call.call(capacitor, 'CapacitorHttp', 'request', options) as Promise<unknown>;
    const aborted = new Promise<never>((_, reject) => {
      const abort = () => reject(new Error('aborted'));
      if (init.signal?.aborted) abort();
      else init.signal?.addEventListener('abort', abort, { once: true });
    });
    const result = (await Promise.race([request, aborted])) as NativeHttpResult;
    const received = new Map(
      Object.entries(result.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
    );
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      headers: { get: (name) => received.get(name.toLowerCase()) ?? null },
      json: async () =>
        typeof result.data === 'string' ? JSON.parse(result.data) : (result.data ?? null),
    };
  };
}
