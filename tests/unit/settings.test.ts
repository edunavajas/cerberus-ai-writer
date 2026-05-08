import { describe, expect, it } from 'vitest';
import {
  clampTimeoutMs,
  DEFAULT_SETTINGS,
  isAllowedProviderUrl,
  isTestProviderMessage,
  isTransformTextMessage,
  isHttpsProviderUrl,
  normalizeProviderUrl,
  toExtensionSettings,
  toProviderSettings,
  validateProviderSettings,
  validateSyncSettings
} from '../../src/shared/settings';
import { TEST_PROVIDER, TRANSFORM_TEXT } from '../../src/shared/types';

describe('settings foundation', () => {
  it('accepts only HTTPS provider URLs', () => {
    expect(isHttpsProviderUrl('https://api.example.com/v1')).toBe(true);
    expect(isHttpsProviderUrl('http://api.example.com/v1')).toBe(false);
    expect(isHttpsProviderUrl('javascript:alert(1)')).toBe(false);
  });

  it('permits loopback HTTP only for local E2E provider fixtures', () => {
    expect(isAllowedProviderUrl('https://api.example.com/v1')).toBe(true);
    expect(isAllowedProviderUrl('http://127.0.0.1:3000/v1')).toBe(true);
    expect(isAllowedProviderUrl('http://localhost:3000/v1')).toBe(true);
    expect(isAllowedProviderUrl('http://api.example.com/v1')).toBe(false);
  });

  it('normalizes provider URLs without query, hash, or trailing slash', () => {
    expect(normalizeProviderUrl(' https://api.example.com/v1/?debug=true#token ')).toBe('https://api.example.com/v1');
  });

  it('validates required sync settings', () => {
    const result = validateSyncSettings({ ...DEFAULT_SETTINGS, providerUrl: '', model: '' });

    expect(result.ok).toBe(false);
    expect(result.errors.providerUrl).toContain('required');
    expect(result.errors.model).toContain('required');
  });

  it('clamps timeout values to the supported range', () => {
    expect(clampTimeoutMs(1)).toBe(5_000);
    expect(clampTimeoutMs(90_000)).toBe(60_000);
    expect(clampTimeoutMs(15_250)).toBe(15_250);
  });

  it('keeps token presence as a boolean without exposing the token', () => {
    const settings = toExtensionSettings({ providerUrl: 'https://api.example.com/v1' }, { apiToken: 'secret-token' });

    expect(settings.apiTokenConfigured).toBe(true);
    expect(settings).not.toHaveProperty('apiToken');
  });

  it('validates provider settings including local token', () => {
    const result = validateProviderSettings({ ...DEFAULT_SETTINGS, providerUrl: 'https://api.example.com/v1', apiToken: '' });

    expect(result.ok).toBe(false);
    expect(result.errors.apiToken).toContain('required');
  });

  it('builds provider settings with a trimmed local token', () => {
    const settings = toProviderSettings({ providerUrl: 'https://api.example.com/v1' }, { apiToken: ' token ' });

    expect(settings.apiToken).toBe('token');
    expect(settings.model).toBe(DEFAULT_SETTINGS.model);
  });

  it('validates transform and provider-test message contracts', () => {
    expect(isTransformTextMessage({ type: TRANSFORM_TEXT, text: 'selected text' })).toBe(true);
    expect(isTransformTextMessage({ type: TRANSFORM_TEXT, text: '   ' })).toBe(false);
    expect(isTransformTextMessage({ type: 'UNKNOWN', text: 'selected text' })).toBe(false);

    expect(isTestProviderMessage({ type: TEST_PROVIDER })).toBe(true);
    expect(isTestProviderMessage({ type: TRANSFORM_TEXT })).toBe(false);
  });
});
