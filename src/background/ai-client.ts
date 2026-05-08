import type { ProviderErrorCode, ProviderSettings, TransformContext } from '../shared/types';

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: unknown }; text?: unknown }>;
  error?: { message?: unknown };
}

export class ProviderRequestError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'ProviderRequestError';
  }
}

function chatCompletionsUrl(providerUrl: string): string {
  const base = providerUrl.replace(/\/$/, '');
  return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
}

function systemPrompt(rules: string): string {
  return [
    'You are Cerberus AI Writer. Rewrite only the selected text.',
    'Preserve meaning, language, formatting intent, and do not add commentary.',
    `User writing rules: ${rules.trim() || 'Improve clarity while preserving meaning.'}`
  ].join('\n');
}

async function parseProviderResponse(response: Response): Promise<string> {
  let body: ChatCompletionResponse;

  try {
    body = (await response.json()) as ChatCompletionResponse;
  } catch {
    throw new ProviderRequestError('PROVIDER_ERROR', 'Provider returned a non-JSON response.');
  }

  if (!response.ok) {
    const message = typeof body.error?.message === 'string' ? body.error.message : `Provider request failed (${response.status}).`;
    throw new ProviderRequestError('PROVIDER_ERROR', message);
  }

  const content = body.choices?.[0]?.message?.content ?? body.choices?.[0]?.text;
  if (typeof content !== 'string' || !content.trim()) {
    throw new ProviderRequestError('PROVIDER_ERROR', 'Provider returned an empty or malformed completion.');
  }

  return content.trim();
}

export async function transformTextWithProvider(
  settings: ProviderSettings,
  text: string,
  context?: TransformContext,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), settings.timeoutMs);

  try {
    const response = await fetchImpl(chatCompletionsUrl(settings.providerUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiToken}`
      },
      body: JSON.stringify({
        model: settings.model,
        messages: [
          { role: 'system', content: systemPrompt(settings.writingRules) },
          {
            role: 'user',
            content: `Rewrite this selected text${context?.origin ? ` from ${context.origin}` : ''}:\n\n${text}`
          }
        ],
        temperature: 0.3
      }),
      signal: controller.signal
    });

    return await parseProviderResponse(response);
  } catch (error) {
    if (error instanceof ProviderRequestError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ProviderRequestError('TIMEOUT', 'Provider request timed out.');
    }
    throw new ProviderRequestError('PROVIDER_ERROR', 'Provider request failed.');
  } finally {
    clearTimeout(timeout);
  }
}

export function testProviderConnection(settings: ProviderSettings, fetchImpl: typeof fetch = fetch): Promise<string> {
  return transformTextWithProvider(settings, 'Connection test. Reply with OK.', undefined, fetchImpl);
}
