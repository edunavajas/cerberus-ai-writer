export const TRANSFORM_TEXT = 'TRANSFORM_TEXT' as const;
export const TEST_PROVIDER = 'TEST_PROVIDER' as const;

export type EditableFieldKind = 'input' | 'textarea' | 'contenteditable';

export type ProviderErrorCode =
  | 'MISSING_SETTINGS'
  | 'PERMISSION_REQUIRED'
  | 'PROVIDER_ERROR'
  | 'TIMEOUT'
  | 'VALIDATION_ERROR';

export interface TransformContext {
  origin: string;
  fieldKind: EditableFieldKind;
}

export interface TransformTextMessage {
  type: typeof TRANSFORM_TEXT;
  text: string;
  context?: TransformContext;
}

export interface TestProviderMessage {
  type: typeof TEST_PROVIDER;
}

export type ExtensionMessage = TransformTextMessage | TestProviderMessage;

export type TransformResponse =
  | { ok: true; text: string }
  | { ok: false; code: ProviderErrorCode; message: string };

export interface ExtensionSettings {
  providerUrl: string;
  model: string;
  writingRules: string;
  timeoutMs: number;
  siteVisibilityRules: string[];
  apiTokenConfigured: boolean;
}

export interface StoredSyncSettings {
  providerUrl: string;
  model: string;
  writingRules: string;
  timeoutMs: number;
  siteVisibilityRules: string[];
}

export interface StoredLocalSettings {
  apiToken?: string;
  writingRules?: string;
}

export interface ProviderSettings extends StoredSyncSettings {
  apiToken: string;
}

export interface SettingsValidationResult {
  ok: boolean;
  errors: Partial<Record<keyof StoredSyncSettings | 'apiToken', string>>;
}
