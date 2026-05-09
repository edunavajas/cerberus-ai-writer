import type { ProviderErrorCode, ProviderSettings, TransformContext } from '../shared/types';
import { debugError, debugLog } from '../shared/debug';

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
  const requestUrl = chatCompletionsUrl(settings.providerUrl);
  const startedAt = Date.now();

  try {
    debugLog('Outbound AI request started.', {
      url: requestUrl,
      model: settings.model,
      timeoutMs: settings.timeoutMs,
      origin: context?.origin ?? null,
      fieldKind: context?.fieldKind ?? null,
      textLength: text.length
    });

    const response = await fetchImpl(requestUrl, {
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

    const transformed = await parseProviderResponse(response);
    debugLog('Outbound AI request completed.', {
      url: requestUrl,
      status: response.status,
      durationMs: Date.now() - startedAt,
      responseLength: transformed.length
    });
    return transformed;
  } catch (error) {
    debugError('Outbound AI request failed.', {
      url: requestUrl,
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? { name: error.name, message: error.message } : String(error)
    });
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
