import { describe, expect, it } from 'vitest';
import {
  clampTimeoutMs,
  DEFAULT_SITE_VISIBILITY_RULES,
  DEFAULT_SETTINGS,
  isAllowedProviderUrl,
  isSiteVisibleForHostname,
  isTestProviderMessage,
  isTransformTextMessage,
  isHttpsProviderUrl,
  normalizeSiteVisibilityRules,
  normalizeProviderUrl,
  resolveWritingRules,
  shouldMirrorWritingRulesToSync,
  splitStoredSettings,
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

  it('defaults Cerberus visibility to Postiz hostnames only', () => {
    expect(DEFAULT_SETTINGS.siteVisibilityRules).toEqual([...DEFAULT_SITE_VISIBILITY_RULES]);
    expect(isSiteVisibleForHostname('postiz.com', DEFAULT_SETTINGS.siteVisibilityRules)).toBe(true);
    expect(isSiteVisibleForHostname('app.postiz.com', DEFAULT_SETTINGS.siteVisibilityRules)).toBe(true);
    expect(isSiteVisibleForHostname('example.com', DEFAULT_SETTINGS.siteVisibilityRules)).toBe(false);
  });

  it('normalizes site visibility rules from hostnames and URLs', () => {
    expect(normalizeSiteVisibilityRules([' https://app.postiz.com/editor ', '*.Postiz.com', '', 'postiz.com', 'postiz.com'])).toEqual([
      'app.postiz.com',
      '*.postiz.com',
      'postiz.com'
    ]);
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

  it('resolves writing rules from the configured value before building provider settings', () => {
    const customRules = '  Keep legal tone and preserve bullet points.  ';

    expect(resolveWritingRules(customRules)).toBe('Keep legal tone and preserve bullet points.');
    expect(toProviderSettings({ providerUrl: 'https://api.example.com/v1', writingRules: customRules }, { apiToken: 'token' }).writingRules).toBe(
      'Keep legal tone and preserve bullet points.'
    );
  });

  it('falls back to the reusable writing rules default when the configured value is blank', () => {
    expect(resolveWritingRules('   ')).toBe(DEFAULT_SETTINGS.writingRules);
  });

  it('prefers local writing rules over the sync copy when both exist', () => {
    const settings = toExtensionSettings(
      { providerUrl: 'https://api.example.com/v1', writingRules: 'sync rules' },
      { apiToken: 'secret-token', writingRules: 'local rules' }
    );

    expect(settings.writingRules).toBe('local rules');
  });

  it('keeps large writing rules in local storage to avoid sync quota failures', () => {
    const writingRules = 'Keep every sentence short. '.repeat(500);
    const { syncSettings, localSettings } = splitStoredSettings({
      ...DEFAULT_SETTINGS,
      providerUrl: 'https://api.example.com/v1',
      writingRules,
      siteVisibilityRules: [' Postiz.com ', '*.postiz.com', 'postiz.com'],
      apiToken: 'token'
    });

    expect(shouldMirrorWritingRulesToSync({ ...syncSettings, writingRules })).toBe(false);
    expect(syncSettings.writingRules).toBe('');
    expect(syncSettings.siteVisibilityRules).toEqual(['postiz.com', '*.postiz.com']);
    expect(localSettings.writingRules).toBe(writingRules.trim());
  });

  it('mirrors short writing rules into sync storage when they fit', () => {
    const writingRules = 'Keep bullet lists intact.';
    const { syncSettings, localSettings } = splitStoredSettings({
      ...DEFAULT_SETTINGS,
      providerUrl: 'https://api.example.com/v1',
      writingRules,
      apiToken: 'token'
    });

    expect(syncSettings.writingRules).toBe(writingRules);
    expect(localSettings.writingRules).toBe(writingRules);
  });

  it('validates transform and provider-test message contracts', () => {
    expect(isTransformTextMessage({ type: TRANSFORM_TEXT, text: 'selected text' })).toBe(true);
    expect(isTransformTextMessage({ type: TRANSFORM_TEXT, text: '   ' })).toBe(false);
    expect(isTransformTextMessage({ type: 'UNKNOWN', text: 'selected text' })).toBe(false);

    expect(isTestProviderMessage({ type: TEST_PROVIDER })).toBe(true);
    expect(isTestProviderMessage({ type: TRANSFORM_TEXT })).toBe(false);
  });
});
