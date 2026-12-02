import { describe, expect, it } from 'vitest';
import {
  createAppDataDrive,
  DriveError,
  finishDeviceLogin,
  LoginFailedError,
  ReconnectNeededError,
  startDeviceLogin,
  SyncFetch,
  SyncRequest,
} from './google-drive';

const client = { clientId: 'id', clientSecret: 'secret' };

interface Call {
  url: string;
  init?: SyncRequest;
}

/** Answers in order and records the calls. */
function script(...answers: { status?: number; body?: unknown }[]) {
  const calls: Call[] = [];
  const fetch: SyncFetch = async (url, init) => {
    calls.push({ url, init });
    const answer = answers.shift() ?? { status: 500 };
    const status = answer.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () =>
        typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body ?? {}),
    };
  };
  return { fetch, calls };
}

const instantly = { sleep: async () => {} };

describe('device login', () => {
  it('asks for a code with the drive.file scope', async () => {
    const { fetch, calls } = script({
      body: {
        device_code: 'd',
        user_code: 'ABCD-EFGH',
        verification_url: 'https://g/device',
        expires_in: 100,
        interval: 2,
      },
    });
    const code = await startDeviceLogin(fetch, client);
    expect(code).toMatchObject({ deviceCode: 'd', userCode: 'ABCD-EFGH', intervalSeconds: 2 });
    expect(calls[0].init?.body).toContain(
      'scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file',
    );
    expect(calls[0].init?.body).toContain('client_id=id');
  });

  it('reports the message when Google refuses the client', async () => {
    const { fetch } = script({
      status: 401,
      body: { error: 'invalid_client', error_description: 'bad client' },
    });
    await expect(startDeviceLogin(fetch, client)).rejects.toThrow('bad client');
  });

  const code = {
    deviceCode: 'd',
    userCode: 'u',
    verificationUrl: 'v',
    expiresInSeconds: 60,
    intervalSeconds: 5,
  };

  it('waits while approval is pending, then returns the refresh token', async () => {
    const { fetch, calls } = script(
      { status: 428, body: { error: 'authorization_pending' } },
      { body: { refresh_token: 'r', access_token: 'a' } },
    );
    expect(await finishDeviceLogin(fetch, client, code, instantly)).toBe('r');
    expect(calls).toHaveLength(2);
    expect(calls[0].init?.body).toContain('client_secret=secret');
  });

  it('fails when the user denies', async () => {
    const { fetch } = script({ status: 403, body: { error: 'access_denied' } });
    await expect(finishDeviceLogin(fetch, client, code, instantly)).rejects.toMatchObject({
      reason: 'denied',
    });
  });

  it('fails when the code runs out', async () => {
    const { fetch } = script({ status: 400, body: { error: 'expired_token' } });
    await expect(finishDeviceLogin(fetch, client, code, instantly)).rejects.toBeInstanceOf(
      LoginFailedError,
    );
  });

  it('stops when cancelled', async () => {
    const { fetch, calls } = script();
    await expect(
      finishDeviceLogin(fetch, client, code, { ...instantly, cancelled: () => true }),
    ).rejects.toBeInstanceOf(LoginFailedError);
    expect(calls).toHaveLength(0);
  });
});

describe('app data drive', () => {
  const token = { body: { access_token: 'tok', expires_in: 3600 } };
  const folder = { body: { files: [{ id: 'dir' }] } };

  it('refreshes the token once and sends it as bearer', async () => {
    const { fetch, calls } = script(
      token,
      folder,
      { body: { files: [] } },
      { body: { files: [] } },
    );
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    await drive.list();
    await drive.list();
    expect(calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(1);
    expect(calls[1].init?.headers?.['Authorization']).toBe('Bearer tok');
    expect(decodeURIComponent(calls[2].url.replaceAll('+', ' '))).toContain(
      "q='dir' in parents and trashed=false",
    );
    expect(calls).toHaveLength(4);
  });

  it('follows pages when listing', async () => {
    const { fetch } = script(
      token,
      folder,
      { body: { files: [{ id: '1', name: 'a', modifiedTime: 't' }], nextPageToken: 'n' } },
      { body: { files: [{ id: '2', name: 'b', modifiedTime: 't' }] } },
    );
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    expect((await drive.list()).map((f) => f.id)).toEqual(['1', '2']);
  });

  it('creates the sync folder when none exists', async () => {
    const { fetch, calls } = script(
      token,
      { body: { files: [] } },
      { body: { id: 'made' } },
      { body: { files: [{ id: 'made' }] } },
      { body: { files: [] } },
    );
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    await drive.list();
    const lookup = decodeURIComponent(calls[1].url.replaceAll('+', ' '));
    expect(lookup).toContain("'root' in parents and trashed=false");
    expect(lookup).toContain('orderBy=createdTime');
    expect(JSON.parse(calls[2].init!.body!)).toEqual({
      name: 'FinancialTool Sync',
      mimeType: 'application/vnd.google-apps.folder',
    });
    expect(decodeURIComponent(calls[4].url.replaceAll('+', ' '))).toContain("q='made' in parents");
  });

  it('keeps the older folder and removes its own when two devices race', async () => {
    const { fetch, calls } = script(
      token,
      { body: { files: [] } },
      { body: { id: 'mine' } },
      { body: { files: [{ id: 'older' }] } },
      { body: {} },
      { body: { files: [] } },
    );
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    await drive.list();
    expect(calls[4].init?.method).toBe('DELETE');
    expect(calls[4].url).toContain('/files/mine');
    expect(decodeURIComponent(calls[5].url.replaceAll('+', ' '))).toContain("q='older' in parents");
  });

  it('creates a file in the sync folder, then uploads the content', async () => {
    const { fetch, calls } = script(
      token,
      folder,
      { body: { id: 'new' } },
      { body: { id: 'new', name: 'f', modifiedTime: 'm' } },
    );
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    expect(await drive.write('f', 'hello')).toEqual({ id: 'new', name: 'f', modifiedTime: 'm' });
    expect(JSON.parse(calls[2].init!.body!)).toEqual({ name: 'f', parents: ['dir'] });
    expect(calls[3].url).toContain('/upload/drive/v3/files/new');
    expect(calls[3].init).toMatchObject({ method: 'PATCH', body: 'hello' });
  });

  it('replaces the content of an existing file without creating one', async () => {
    const { fetch, calls } = script(token, { body: { id: 'x', name: 'f', modifiedTime: 'm' } });
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    await drive.write('f', 'v2', 'x');
    expect(calls).toHaveLength(2);
  });

  it('asks to log in again when the refresh token is revoked', async () => {
    const { fetch } = script({ status: 400, body: { error: 'invalid_grant' } });
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    await expect(drive.list()).rejects.toBeInstanceOf(ReconnectNeededError);
  });

  it('refreshes again after the token expired', async () => {
    let time = 0;
    const { fetch, calls } = script(token, folder, { body: { files: [] } }, token, {
      body: { files: [] },
    });
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r', now: () => time });
    await drive.list();
    time = 3600_000;
    await drive.list();
    expect(calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(2);
  });

  it('turns an error status into a DriveError', async () => {
    const { fetch } = script(token, { status: 403 });
    const drive = createAppDataDrive({ fetch, client, refreshToken: 'r' });
    await expect(drive.read('x')).rejects.toBeInstanceOf(DriveError);
  });
});
