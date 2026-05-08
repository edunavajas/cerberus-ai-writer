import { TEST_PROVIDER, TRANSFORM_TEXT } from './types';
import type {
  ExtensionSettings,
  ProviderSettings,
  SettingsValidationResult,
  StoredLocalSettings,
  StoredSyncSettings,
  TestProviderMessage,
  TransformTextMessage
} from './types';

export const SYNC_SETTINGS_KEY = 'cerberus.settings';
export const LOCAL_TOKEN_KEY = 'cerberus.apiToken';

export const DEFAULT_SETTINGS: StoredSyncSettings = {
  providerUrl: '',
  model: 'gpt-4o-mini',
  writingRules: 'Improve clarity, keep the original meaning, and preserve the user\'s language.',
  timeoutMs: 20_000
};

export const MIN_TIMEOUT_MS = 5_000;
export const MAX_TIMEOUT_MS = 60_000;

export function normalizeProviderUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  const url = new URL(trimmed);
  url.hash = '';
  url.search = '';
  return url.toString().replace(/\/$/, '');
}

export function isLoopbackHttpProviderUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function isHttpsProviderUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function isAllowedProviderUrl(value: string): boolean {
  return isHttpsProviderUrl(value) || isLoopbackHttpProviderUrl(value);
}

export function clampTimeoutMs(timeoutMs: number): number {
  if (!Number.isFinite(timeoutMs)) {
    return DEFAULT_SETTINGS.timeoutMs;
  }

  return Math.min(Math.max(Math.trunc(timeoutMs), MIN_TIMEOUT_MS), MAX_TIMEOUT_MS);
}

export function validateSyncSettings(settings: StoredSyncSettings): SettingsValidationResult {
  const errors: SettingsValidationResult['errors'] = {};

  if (!settings.providerUrl.trim()) {
    errors.providerUrl = 'Provider URL is required.';
  } else if (!isAllowedProviderUrl(settings.providerUrl)) {
    errors.providerUrl = 'Provider URL must be a valid HTTPS URL, or http://localhost / http://127.0.0.1 for local E2E development only.';
  }

  if (!settings.model.trim()) {
    errors.model = 'Model is required.';
  }

  if (settings.timeoutMs < MIN_TIMEOUT_MS || settings.timeoutMs > MAX_TIMEOUT_MS) {
    errors.timeoutMs = `Timeout must be between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS} milliseconds.`;
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors
  };
}

export function validateProviderSettings(settings: ProviderSettings): SettingsValidationResult {
  const result = validateSyncSettings(settings);
  const errors = { ...result.errors };

  if (!settings.apiToken.trim()) {
    errors.apiToken = 'API token is required.';
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

export function toExtensionSettings(sync: Partial<StoredSyncSettings>, local: StoredLocalSettings): ExtensionSettings {
  const merged: StoredSyncSettings = {
    ...DEFAULT_SETTINGS,
    ...sync,
    timeoutMs: clampTimeoutMs(sync.timeoutMs ?? DEFAULT_SETTINGS.timeoutMs)
  };

  return {
    ...merged,
    apiTokenConfigured: Boolean(local.apiToken?.trim())
  };
}

export function toProviderSettings(sync: Partial<StoredSyncSettings>, local: StoredLocalSettings): ProviderSettings {
  const settings = toExtensionSettings(sync, local);
  return {
    providerUrl: settings.providerUrl,
    model: settings.model,
    writingRules: settings.writingRules,
    timeoutMs: settings.timeoutMs,
    apiToken: local.apiToken?.trim() ?? ''
  };
}

export function isTransformTextMessage(value: unknown): value is TransformTextMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    value.type === TRANSFORM_TEXT &&
    'text' in value &&
    typeof value.text === 'string' &&
    value.text.trim().length > 0
  );
}

export function isTestProviderMessage(value: unknown): value is TestProviderMessage {
  return typeof value === 'object' && value !== null && 'type' in value && value.type === TEST_PROVIDER;
}
