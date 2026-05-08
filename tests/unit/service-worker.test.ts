import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, LOCAL_TOKEN_KEY, SYNC_SETTINGS_KEY } from '../../src/shared/settings';
import { TRANSFORM_TEXT, type StoredSyncSettings } from '../../src/shared/types';

const syncSettings: StoredSyncSettings = {
  ...DEFAULT_SETTINGS,
  providerUrl: 'https://api.example.com/v1',
  model: 'writer-model'
};

function installChromeMock(syncValue: Partial<StoredSyncSettings> | undefined, token?: string) {
  const get = (store: Record<string, unknown>) => vi.fn((key: string, callback: (value: Record<string, unknown>) => void) => callback({ [key]: store[key] }));
  vi.stubGlobal('chrome', {
    runtime: { onInstalled: { addListener: vi.fn() }, onMessage: { addListener: vi.fn() } },
    storage: {
      sync: { get: get({ [SYNC_SETTINGS_KEY]: syncValue }) },
      local: { get: get({ [LOCAL_TOKEN_KEY]: token }) }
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
