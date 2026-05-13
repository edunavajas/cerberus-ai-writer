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
export const LOCAL_WRITING_RULES_KEY = 'cerberus.writingRules';
export const SYNC_QUOTA_BYTES_PER_ITEM = 8_192;
export const DEFAULT_SITE_VISIBILITY_RULES = ['postiz.com', '*.postiz.com'] as const;

export const DEFAULT_SETTINGS: StoredSyncSettings = {
  providerUrl: '',
  model: 'gpt-4o-mini',
  writingRules: 'Improve clarity, keep the original meaning, and preserve the user\'s language.',
  timeoutMs: 20_000,
  siteVisibilityRules: [...DEFAULT_SITE_VISIBILITY_RULES]
};

export const MIN_TIMEOUT_MS = 5_000;
export const MAX_TIMEOUT_MS = 60_000;

export function resolveWritingRules(value: string | undefined): string {
  const trimmed = value?.trim();
  return trimmed?.length ? trimmed : DEFAULT_SETTINGS.writingRules;
}

function storageItemSizeBytes(key: string, value: unknown): number {
  return new TextEncoder().encode(`${key}${JSON.stringify(value)}`).length;
}

export function shouldMirrorWritingRulesToSync(settings: StoredSyncSettings): boolean {
  return storageItemSizeBytes(SYNC_SETTINGS_KEY, settings) <= SYNC_QUOTA_BYTES_PER_ITEM;
}

export function normalizeSiteVisibilityRule(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;
  if (trimmed.includes('://')) {
    try {
      candidate = new URL(trimmed).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  const withoutPath = candidate.split('/')[0]?.replace(/\.+$/, '') ?? '';
  if (!withoutPath) {
    return null;
  }

  if (withoutPath.startsWith('*.')) {
    const suffix = withoutPath.slice(2);
    return /^[a-z0-9.-]+$/.test(suffix) ? `*.${suffix}` : null;
  }

  return /^[a-z0-9.-]+$/.test(withoutPath) ? withoutPath : null;
}

export function normalizeSiteVisibilityRules(values: readonly string[]): string[] {
  const normalized = values
    .map((value) => normalizeSiteVisibilityRule(value))
    .filter((value): value is string => Boolean(value));

  return [...new Set(normalized)];
}

export function isSiteVisibleForHostname(hostname: string, rules: readonly string[]): boolean {
  const normalizedHostname = hostname.trim().toLowerCase();
  if (!normalizedHostname) {
    return false;
  }

  return normalizeSiteVisibilityRules(rules).some((rule) => {
    if (rule.startsWith('*.')) {
      const suffix = rule.slice(2);
      return normalizedHostname.endsWith(`.${suffix}`);
    }

    return normalizedHostname === rule;
  });
}

export function splitStoredSettings(settings: StoredSyncSettings & { apiToken?: string }): {
  syncSettings: StoredSyncSettings;
  localSettings: StoredLocalSettings;
} {
  const writingRules = settings.writingRules.trim();
  const syncCandidate: StoredSyncSettings = {
    providerUrl: normalizeProviderUrl(settings.providerUrl),
    model: settings.model.trim(),
    writingRules,
    timeoutMs: clampTimeoutMs(settings.timeoutMs),
    siteVisibilityRules: normalizeSiteVisibilityRules(settings.siteVisibilityRules)
  };

  return {
    syncSettings: {
      ...syncCandidate,
      writingRules: shouldMirrorWritingRulesToSync(syncCandidate) ? writingRules : ''
    },
    localSettings: {
      apiToken: settings.apiToken?.trim() || undefined,
      writingRules: writingRules || undefined
    }
  };
}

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
    writingRules: local.writingRules?.trim() || sync.writingRules || DEFAULT_SETTINGS.writingRules,
    timeoutMs: clampTimeoutMs(sync.timeoutMs ?? DEFAULT_SETTINGS.timeoutMs),
    siteVisibilityRules: normalizeSiteVisibilityRules(sync.siteVisibilityRules ?? DEFAULT_SETTINGS.siteVisibilityRules)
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
    writingRules: resolveWritingRules(settings.writingRules),
    timeoutMs: settings.timeoutMs,
    siteVisibilityRules: settings.siteVisibilityRules,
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
