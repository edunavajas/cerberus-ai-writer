import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, LOCAL_TOKEN_KEY, LOCAL_WRITING_RULES_KEY, SYNC_SETTINGS_KEY } from '../../src/shared/settings';
import { TRANSFORM_TEXT, type StoredSyncSettings } from '../../src/shared/types';

const syncSettings: StoredSyncSettings = {
  ...DEFAULT_SETTINGS,
  providerUrl: 'https://api.example.com/v1',
  model: 'writer-model'
};

function installChromeMock(syncValue: Partial<StoredSyncSettings> | undefined, token?: string, writingRules?: string) {
  const get = (store: Record<string, unknown>) => vi.fn((key: string | string[], callback: (value: Record<string, unknown>) => void) => {
    if (Array.isArray(key)) {
      callback(Object.fromEntries(key.map((entry) => [entry, store[entry]])));
      return;
    }

    callback({ [key]: store[key] });
  });
  vi.stubGlobal('chrome', {
    runtime: { onInstalled: { addListener: vi.fn() }, onMessage: { addListener: vi.fn() } },
    storage: {
      sync: { get: get({ [SYNC_SETTINGS_KEY]: syncValue }) },
      local: { get: get({ [LOCAL_TOKEN_KEY]: token, [LOCAL_WRITING_RULES_KEY]: writingRules }) }
    },
    permissions: { contains: vi.fn((_: unknown, callback: (allowed: boolean) => void) => callback(true)) }
  });
}

describe('service worker handlers', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it('returns missing settings when provider configuration is incomplete', async () => {
    installChromeMock(undefined);
    const { handleTransform } = await import('../../src/background/service-worker');

    await expect(handleTransform({ type: TRANSFORM_TEXT, text: 'draft' })).resolves.toMatchObject({ ok: false, code: 'MISSING_SETTINGS' });
  });

  it('loads settings and returns transformed text', async () => {
    installChromeMock(syncSettings, 'secret-token');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'clear draft' } }] }), { status: 200 })));
    const { handleTransform } = await import('../../src/background/service-worker');

    await expect(handleTransform({ type: TRANSFORM_TEXT, text: 'draft' })).resolves.toEqual({ ok: true, text: 'clear draft' });
  });

  it('propagates the configured reusable writing rules into the provider prompt', async () => {
    installChromeMock({ ...syncSettings, writingRules: 'Keep Markdown bullets and shorten each line.' }, 'secret-token');
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'clear draft' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { handleTransform } = await import('../../src/background/service-worker');

    await expect(handleTransform({ type: TRANSFORM_TEXT, text: 'draft' })).resolves.toEqual({ ok: true, text: 'clear draft' });

    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = JSON.parse(String(requestInit?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };

    expect(body.messages[0]?.content).toContain('User writing rules: Keep Markdown bullets and shorten each line.');
  });

  it('prefers locally stored writing rules when the sync copy is blanked for quota safety', async () => {
    installChromeMock({ ...syncSettings, writingRules: '' }, 'secret-token', 'Keep every heading in title case.');
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'clear draft' } }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { handleTransform } = await import('../../src/background/service-worker');

    await expect(handleTransform({ type: TRANSFORM_TEXT, text: 'draft' })).resolves.toEqual({ ok: true, text: 'clear draft' });

    const [, requestInit] = fetchMock.mock.calls[0] ?? [];
    const body = JSON.parse(String(requestInit?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };

    expect(body.messages[0]?.content).toContain('User writing rules: Keep every heading in title case.');
  });

  it('returns permission errors when the provider origin is not allowed', async () => {
    installChromeMock(syncSettings, 'secret-token');
    vi.stubGlobal('chrome', {
      ...chrome,
      permissions: { contains: vi.fn((_: unknown, callback: (allowed: boolean) => void) => callback(false)) }
    });
    const { handleTransform } = await import('../../src/background/service-worker');

    await expect(handleTransform({ type: TRANSFORM_TEXT, text: 'draft' })).resolves.toMatchObject({ ok: false, code: 'PERMISSION_REQUIRED' });
  });

  it('normalizes provider failures without replacing text', async () => {
    installChromeMock(syncSettings, 'secret-token');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), { status: 429 })));
    const { handleTransform } = await import('../../src/background/service-worker');

    await expect(handleTransform({ type: TRANSFORM_TEXT, text: 'draft' })).resolves.toEqual({
      ok: false,
      code: 'PROVIDER_ERROR',
      message: 'quota exceeded'
    });
  });

  it('tests the configured provider through the service worker', async () => {
    installChromeMock(syncSettings, 'secret-token');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 })));
    const { handleTestProvider } = await import('../../src/background/service-worker');

    await expect(handleTestProvider()).resolves.toEqual({ ok: true, text: 'Provider connection succeeded.' });
  });

  it('normalizes malformed transform messages', async () => {
    installChromeMock(syncSettings, 'secret-token');
    const { handleTransform } = await import('../../src/background/service-worker');

    await expect(handleTransform({ type: TRANSFORM_TEXT, text: '' })).resolves.toMatchObject({ ok: false, code: 'VALIDATION_ERROR' });
  });
});
