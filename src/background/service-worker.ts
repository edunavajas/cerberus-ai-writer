import { ProviderRequestError, testProviderConnection, transformTextWithProvider } from './ai-client';
import { debugError, debugLog, debugWarn } from '../shared/debug';
import {
  DEFAULT_SETTINGS,
  LOCAL_TOKEN_KEY,
  SYNC_SETTINGS_KEY,
  isTestProviderMessage,
  isTransformTextMessage,
  toProviderSettings,
  validateProviderSettings
} from '../shared/settings';
import { TRANSFORM_TEXT, type ProviderSettings, type StoredLocalSettings, type StoredSyncSettings, type TransformResponse } from '../shared/types';

type StorageArea = chrome.storage.StorageArea;

chrome.runtime.onInstalled.addListener(() => {
  console.info('Cerberus AI Writer installed.');
});

function storageGet<T>(area: StorageArea, keys: string | string[]): Promise<T> {
  return new Promise((resolve) => area.get(keys, (value) => resolve(value as T)));
}

async function loadProviderSettings(): Promise<ProviderSettings> {
  const [syncStore, localStore] = await Promise.all([
    storageGet<Record<typeof SYNC_SETTINGS_KEY, Partial<StoredSyncSettings> | undefined>>(chrome.storage.sync, SYNC_SETTINGS_KEY),
    storageGet<Record<typeof LOCAL_TOKEN_KEY, string | undefined>>(chrome.storage.local, LOCAL_TOKEN_KEY)
  ]);

  return toProviderSettings(syncStore[SYNC_SETTINGS_KEY] ?? DEFAULT_SETTINGS, { apiToken: localStore[LOCAL_TOKEN_KEY] } satisfies StoredLocalSettings);
}

async function hasProviderPermission(providerUrl: string): Promise<boolean> {
  if (!chrome.permissions?.contains) {
    return true;
  }

  const origin = new URL(providerUrl).origin + '/*';
  return new Promise((resolve) => chrome.permissions.contains({ origins: [origin] }, resolve));
}

function validationError(settings: ProviderSettings): TransformResponse | null {
  const validation = validateProviderSettings(settings);
  if (validation.ok) {
    return null;
  }

  const message = Object.values(validation.errors)[0] ?? 'Provider settings are invalid.';
  return { ok: false, code: 'MISSING_SETTINGS', message };
}

async function handleTransform(message: unknown): Promise<TransformResponse> {
  debugLog('Service worker received transform message.', summarizeTransformMessage(message));

  if (!isTransformTextMessage(message)) {
    debugWarn('Transform message validation failed.', { reason: 'invalid-message-shape' });
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Select text before asking Cerberus to rewrite it.' };
  }

  const settings = await loadProviderSettings();
  const invalid = validationError(settings);
  if (invalid) {
    debugWarn('Transform blocked by invalid provider settings.', invalid);
    return invalid;
  }
  if (!(await hasProviderPermission(settings.providerUrl))) {
    debugWarn('Transform blocked by missing provider host permission.', { providerUrl: settings.providerUrl });
    return { ok: false, code: 'PERMISSION_REQUIRED', message: 'Cerberus does not have permission for the configured provider host.' };
  }

  try {
    const text = await transformTextWithProvider(settings, message.text, message.context);
    debugLog('Service worker returning successful transform response.', { textLength: text.length });
    return { ok: true, text };
  } catch (error) {
    if (error instanceof ProviderRequestError) {
      debugWarn('Service worker returning normalized provider error.', { code: error.code, message: error.message });
      return { ok: false, code: error.code, message: error.message };
    }
    debugError('Service worker returning unexpected provider error.', error);
    return { ok: false, code: 'PROVIDER_ERROR', message: 'Provider request failed.' };
  }
}

async function handleTestProvider(): Promise<TransformResponse> {
  const settings = await loadProviderSettings();
  const invalid = validationError(settings);
  if (invalid) {
    return invalid;
  }

  try {
    await testProviderConnection(settings);
    return { ok: true, text: 'Provider connection succeeded.' };
  } catch (error) {
    if (error instanceof ProviderRequestError) {
      return { ok: false, code: error.code, message: error.message };
    }
    return { ok: false, code: 'PROVIDER_ERROR', message: 'Provider connection failed.' };
  }
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse: (response: TransformResponse) => void) => {
  debugLog('Service worker message router received message.', summarizeMessage(message));
  const response = isTestProviderMessage(message)
    ? handleTestProvider()
    : isTransformTextMessage(message) || (typeof message === 'object' && message !== null && 'type' in message && message.type === TRANSFORM_TEXT)
      ? handleTransform(message)
      : Promise.resolve({ ok: false, code: 'VALIDATION_ERROR', message: 'Unsupported Cerberus message.' } satisfies TransformResponse);

  void response.then(sendResponse);
  return true;
});

export { handleTestProvider, handleTransform, loadProviderSettings };

function summarizeMessage(message: unknown): Record<string, unknown> {
  if (typeof message !== 'object' || message === null) {
    return { type: typeof message };
  }

  return {
    type: 'type' in message ? message.type : 'unknown',
    keys: Object.keys(message)
  };
}

function summarizeTransformMessage(message: unknown): Record<string, unknown> {
  if (!isTransformTextMessage(message)) {
    return summarizeMessage(message);
  }

  return {
    type: message.type,
    textLength: message.text.length,
    origin: message.context?.origin ?? null,
    fieldKind: message.context?.fieldKind ?? null,
    mode: 'mode' in (message.context ?? {}) ? (message.context as { mode?: unknown }).mode ?? null : null
  };
}
