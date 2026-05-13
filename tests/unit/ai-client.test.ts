import { describe, expect, it, vi } from 'vitest';
import { ProviderRequestError, testProviderConnection, transformTextWithProvider } from '../../src/background/ai-client';
import type { ProviderSettings } from '../../src/shared/types';

const settings: ProviderSettings = {
  providerUrl: 'https://api.example.com/v1',
  model: 'writer-model',
  writingRules: 'Make it concise.',
  timeoutMs: 20_000,
  siteVisibilityRules: ['postiz.com', '*.postiz.com'],
  apiToken: 'secret-token'
};

describe('ai client', () => {
  it('constructs OpenAI-compatible chat completion requests and normalizes text', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'Polished text.' } }] }), { status: 200 })
    );

    await expect(transformTextWithProvider(settings, 'draft text', { origin: 'https://docs.example', fieldKind: 'textarea' }, fetchImpl)).resolves.toBe(
      'Polished text.'
    );

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.example.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer secret-token' })
      })
    );

    const [, requestInit] = fetchImpl.mock.calls[0] ?? [];
    const body = JSON.parse(String(requestInit?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };

    expect(body.messages[0]).toEqual({
      role: 'system',
      content: [
        'You are Cerberus AI Writer. Rewrite only the selected text.',
        'Preserve meaning, language, formatting intent, and do not add commentary.',
        'User writing rules: Make it concise.'
      ].join('\n')
    });
  });

  it('normalizes provider errors', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 }));

    await expect(transformTextWithProvider(settings, 'draft text', undefined, fetchImpl)).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
      message: 'bad key'
    } satisfies Partial<ProviderRequestError>);
  });

  it('normalizes malformed provider responses', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [] }), { status: 200 }));

    await expect(transformTextWithProvider(settings, 'draft text', undefined, fetchImpl)).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
      message: 'Provider returned an empty or malformed completion.'
    } satisfies Partial<ProviderRequestError>);
  });

  it('normalizes provider timeouts', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        })
    );

    const request = transformTextWithProvider({ ...settings, timeoutMs: 5_000 }, 'draft text', undefined, fetchImpl);
    const assertion = expect(request).rejects.toMatchObject({ code: 'TIMEOUT', message: 'Provider request timed out.' } satisfies Partial<ProviderRequestError>);

    await vi.advanceTimersByTimeAsync(5_000);

    await assertion;
    vi.useRealTimers();
  });

  it('uses the same transform path for connection tests', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 }));

    await expect(testProviderConnection(settings, fetchImpl)).resolves.toBe('OK');
  });
});
