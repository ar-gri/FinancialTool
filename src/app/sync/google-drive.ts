/** The part of a response the sync reads. `text` also covers JSON bodies. */
export interface SyncResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

export interface SyncRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

/** An HTTP client without CORS limits (the native client on the phone, the main process on desktop). */
export type SyncFetch = (url: string, init?: SyncRequest) => Promise<SyncResponse>;

/** The user's own Google Cloud OAuth client of the type "TVs and limited-input devices". */
export interface GoogleClient {
  clientId: string;
  clientSecret: string;
}

/** What the user must do to approve the app. */
export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  expiresInSeconds: number;
  intervalSeconds: number;
}

/** The refresh token is gone or was revoked (or expired, for a project in Testing); log in again. */
export class ReconnectNeededError extends Error {
  constructor() {
    super('Google no longer accepts the saved login');
    this.name = 'ReconnectNeededError';
  }
}

/** The user closed or denied the approval, or the code ran out. */
export class LoginFailedError extends Error {
  constructor(readonly reason: 'denied' | 'expired') {
    super(`Google login ${reason}`);
    this.name = 'LoginFailedError';
  }
}

export class DriveError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime: string;
}

/**
 * Google's device flow rejects `drive.appdata` ("Invalid device flow scope"); `drive.file` is
 * allowed. It only reaches files this client created, which is enough for the sync folder.
 */
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'FinancialTool Sync';
const FOLDER_TYPE = 'application/vnd.google-apps.folder';
const DEVICE_URL = 'https://oauth2.googleapis.com/device/code';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

function form(values: Record<string, string>): string {
  return new URLSearchParams(values).toString();
}

async function json(response: SyncResponse): Promise<Record<string, any>> {
  const text = await response.text();
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

/** Asks Google for a code the user enters at google.com/device. */
export async function startDeviceLogin(
  fetch: SyncFetch,
  client: GoogleClient,
): Promise<DeviceCode> {
  const response = await fetch(DEVICE_URL, {
    method: 'POST',
    headers: FORM,
    body: form({ client_id: client.clientId, scope: SCOPE }),
  });
  const body = await json(response);
  if (!response.ok || !body['device_code']) {
    throw new DriveError(
      response.status,
      String(body['error_description'] ?? body['error'] ?? 'Google refused the client ID'),
    );
  }
  return {
    deviceCode: body['device_code'],
    userCode: body['user_code'],
    verificationUrl: body['verification_url'] ?? 'https://www.google.com/device',
    expiresInSeconds: Number(body['expires_in'] ?? 1800),
    intervalSeconds: Number(body['interval'] ?? 5),
  };
}

export interface PollOptions {
  sleep?: (ms: number) => Promise<void>;
  /** Lets the caller stop the wait, for example when the user cancels. */
  cancelled?: () => boolean;
}

/** Waits until the user approves and returns the refresh token. */
export async function finishDeviceLogin(
  fetch: SyncFetch,
  client: GoogleClient,
  code: DeviceCode,
  {
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    cancelled = () => false,
  }: PollOptions = {},
): Promise<string> {
  let interval = code.intervalSeconds;
  let waited = 0;
  while (waited <= code.expiresInSeconds) {
    await sleep(interval * 1000);
    waited += interval;
    if (cancelled()) throw new LoginFailedError('denied');
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: FORM,
      body: form({
        client_id: client.clientId,
        client_secret: client.clientSecret,
        device_code: code.deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
    });
    const body = await json(response);
    if (response.ok && body['refresh_token']) return String(body['refresh_token']);
    switch (body['error']) {
      case 'authorization_pending':
        break;
      case 'slow_down':
        interval += 5;
        break;
      case 'access_denied':
        throw new LoginFailedError('denied');
      case 'expired_token':
        throw new LoginFailedError('expired');
      default:
        throw new DriveError(response.status, String(body['error_description'] ?? body['error']));
    }
  }
  throw new LoginFailedError('expired');
}

/** Files in the sync folder of the user's Drive; the app sees only files it created. */
export interface AppDataDrive {
  list(): Promise<DriveFile[]>;
  find(name: string): Promise<DriveFile | null>;
  read(id: string): Promise<string>;
  /** Creates the file, or replaces its content when `id` is given. */
  write(name: string, text: string, id?: string): Promise<DriveFile>;
  remove(id: string): Promise<void>;
  /** The current modification time, to notice that another device wrote meanwhile. */
  modifiedTime(id: string): Promise<string>;
}

export function createAppDataDrive(options: {
  fetch: SyncFetch;
  client: GoogleClient;
  refreshToken: string;
  now?: () => number;
}): AppDataDrive {
  const { fetch, client, refreshToken } = options;
  const now = options.now ?? Date.now;
  let access: { token: string; until: number } | null = null;

  async function token(): Promise<string> {
    if (access && access.until > now() + 30_000) return access.token;
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: FORM,
      body: form({
        client_id: client.clientId,
        client_secret: client.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    const body = await json(response);
    if (!response.ok || !body['access_token']) {
      if (body['error'] === 'invalid_grant') throw new ReconnectNeededError();
      throw new DriveError(response.status, String(body['error_description'] ?? body['error']));
    }
    access = {
      token: body['access_token'],
      until: now() + Number(body['expires_in'] ?? 3600) * 1000,
    };
    return access.token;
  }

  async function call(url: string, init: SyncRequest = {}): Promise<SyncResponse> {
    const response = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${await token()}` },
    });
    if (response.status === 401) access = null;
    if (!response.ok) {
      const error = (await json(response))['error'];
      const reason = typeof error === 'object' && error ? error['message'] : undefined;
      throw new DriveError(
        response.status,
        `Google Drive answered ${response.status}${reason ? `: ${reason}` : ''}`,
      );
    }
    return response;
  }

  const query = (values: Record<string, string>) => new URLSearchParams(values).toString();

  let folderId: string | null = null;

  async function oldestFolder(): Promise<string | null> {
    const found = await json(
      await call(
        `${API}/files?${query({
          q: `mimeType='${FOLDER_TYPE}' and name='${FOLDER_NAME}' and 'root' in parents and trashed=false`,
          orderBy: 'createdTime',
          fields: 'files(id)',
          pageSize: '1',
        })}`,
      ),
    );
    const id = (found['files'] ?? [])[0]?.id;
    return id ? String(id) : null;
  }

  /**
   * The oldest sync folder; created on first use. After creating one, the lookup runs again: if
   * another device created a folder at the same time, the older one wins and ours is removed.
   */
  async function folder(): Promise<string> {
    if (folderId) return folderId;
    const existing = await oldestFolder();
    if (existing) return (folderId = existing);
    const created = await json(
      await call(`${API}/files?${query({ fields: 'id' })}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_TYPE }),
      }),
    );
    const own = String(created['id']);
    const winner = (await oldestFolder()) ?? own;
    if (winner !== own) await call(`${API}/files/${encodeURIComponent(own)}`, { method: 'DELETE' });
    return (folderId = winner);
  }

  return {
    async list() {
      const files: DriveFile[] = [];
      let page = '';
      do {
        const params: Record<string, string> = {
          q: `'${await folder()}' in parents and trashed=false`,
          fields: 'nextPageToken,files(id,name,modifiedTime)',
          pageSize: '1000',
        };
        if (page) params['pageToken'] = page;
        const body = await json(await call(`${API}/files?${query(params)}`));
        files.push(...((body['files'] ?? []) as DriveFile[]));
        page = body['nextPageToken'] ?? '';
      } while (page);
      return files;
    },
    async find(name) {
      return (await this.list()).find((f) => f.name === name) ?? null;
    },
    async read(id) {
      return (await call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).text();
    },
    async write(name, text, id) {
      let target = id;
      if (!target) {
        const created = await json(
          await call(`${API}/files?${query({ fields: 'id' })}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, parents: [await folder()] }),
          }),
        );
        target = String(created['id']);
      }
      const done = await json(
        await call(
          `${UPLOAD}/files/${encodeURIComponent(target)}?${query({
            uploadType: 'media',
            fields: 'id,name,modifiedTime',
          })}`,
          { method: 'PATCH', headers: { 'Content-Type': 'text/plain' }, body: text },
        ),
      );
      return {
        id: String(done['id']),
        name: String(done['name'] ?? name),
        modifiedTime: String(done['modifiedTime']),
      };
    },
    async remove(id) {
      await call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    async modifiedTime(id) {
      const body = await json(
        await call(`${API}/files/${encodeURIComponent(id)}?${query({ fields: 'modifiedTime' })}`),
      );
      return String(body['modifiedTime']);
    },
  };
}
