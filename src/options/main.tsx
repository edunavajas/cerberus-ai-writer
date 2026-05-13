import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  DEFAULT_SETTINGS,
  LOCAL_TOKEN_KEY,
  LOCAL_WRITING_RULES_KEY,
  MAX_TIMEOUT_MS,
  MIN_TIMEOUT_MS,
  SYNC_SETTINGS_KEY,
  clampTimeoutMs,
  normalizeSiteVisibilityRules,
  normalizeProviderUrl,
  splitStoredSettings,
  toExtensionSettings,
  validateProviderSettings
} from '../shared/settings';
import { TEST_PROVIDER, type ExtensionSettings, type SettingsValidationResult, type StoredSyncSettings, type TransformResponse } from '../shared/types';

interface FormState extends StoredSyncSettings {
  apiToken: string;
}

const EMPTY_ERRORS: SettingsValidationResult['errors'] = {};

function storageError(): Error | null {
  const message = chrome.runtime.lastError?.message;
  return message ? new Error(message) : null;
}

function storageGet<T>(area: chrome.storage.StorageArea, keys: string | string[]): Promise<T> {
  return new Promise((resolve, reject) => area.get(keys, (value) => {
    const error = storageError();
    if (error) {
      reject(error);
      return;
    }
    resolve(value as T);
  }));
}

function storageSet(area: chrome.storage.StorageArea, value: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => area.set(value, () => {
    const error = storageError();
    if (error) {
      reject(error);
      return;
    }
    resolve();
  }));
}

function storageRemove(area: chrome.storage.StorageArea, key: string | string[]): Promise<void> {
  return new Promise((resolve, reject) => area.remove(key, () => {
    const error = storageError();
    if (error) {
      reject(error);
      return;
    }
    resolve();
  }));
}

async function loadSettings(): Promise<FormState> {
  const [syncStore, localStore] = await Promise.all([
    storageGet<Record<typeof SYNC_SETTINGS_KEY, Partial<StoredSyncSettings> | undefined>>(chrome.storage.sync, SYNC_SETTINGS_KEY),
    storageGet<Record<typeof LOCAL_TOKEN_KEY | typeof LOCAL_WRITING_RULES_KEY, string | undefined>>(chrome.storage.local, [LOCAL_TOKEN_KEY, LOCAL_WRITING_RULES_KEY])
  ]);
  const extension: ExtensionSettings = toExtensionSettings(syncStore[SYNC_SETTINGS_KEY] ?? DEFAULT_SETTINGS, {
    apiToken: localStore[LOCAL_TOKEN_KEY],
    writingRules: localStore[LOCAL_WRITING_RULES_KEY]
  });
  return { ...extension, apiToken: localStore[LOCAL_TOKEN_KEY] ?? '' };
}

async function saveSettings(form: FormState): Promise<void> {
  const { syncSettings, localSettings } = splitStoredSettings(form);
  const localValues = {
    ...(localSettings.apiToken ? { [LOCAL_TOKEN_KEY]: localSettings.apiToken } : {}),
    ...(localSettings.writingRules ? { [LOCAL_WRITING_RULES_KEY]: localSettings.writingRules } : {})
  };
  const localKeysToRemove = [
    ...(localSettings.apiToken ? [] : [LOCAL_TOKEN_KEY]),
    ...(localSettings.writingRules ? [] : [LOCAL_WRITING_RULES_KEY])
  ];

  await Promise.all([
    storageSet(chrome.storage.sync, { [SYNC_SETTINGS_KEY]: syncSettings }),
    ...(Object.keys(localValues).length ? [storageSet(chrome.storage.local, localValues)] : []),
    ...(localKeysToRemove.length ? [storageRemove(chrome.storage.local, localKeysToRemove)] : [])
  ]);
}

async function requestProviderPermission(providerUrl: string): Promise<boolean> {
  if (!chrome.permissions?.request) {
    return true;
  }

  const origin = `${new URL(providerUrl).origin}/*`;
  return chrome.permissions.request({ origins: [origin] });
}

function OptionsApp() {
  const [form, setForm] = useState<FormState>({ ...DEFAULT_SETTINGS, apiToken: '' });
  const [errors, setErrors] = useState(EMPTY_ERRORS);
  const [status, setStatus] = useState('Loading settings…');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadSettings()
      .then((settings) => {
        setForm(settings);
        setStatus('Settings loaded.');
      })
      .catch(() => setStatus('Could not load extension storage.'));
  }, []);

  const update = (key: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [key]: key === 'timeoutMs' ? Number(value) : value }));
    setErrors(EMPTY_ERRORS);
  };

  const updateSiteVisibilityRules = (value: string) => {
    setForm((current) => ({ ...current, siteVisibilityRules: normalizeSiteVisibilityRules(value.split(/\r?\n/)) }));
    setErrors(EMPTY_ERRORS);
  };

  const validate = () => {
    const result = validateProviderSettings({ ...form, providerUrl: form.providerUrl.trim(), model: form.model.trim(), apiToken: form.apiToken.trim() });
    setErrors(result.errors);
    return result.ok;
  };

  const onSave = async (): Promise<boolean> => {
    if (!validate()) {
      setStatus('Fix the highlighted settings before saving.');
      return false;
    }
    setBusy(true);
    try {
      const providerUrl = normalizeProviderUrl(form.providerUrl);
      const permissionGranted = await requestProviderPermission(providerUrl);
      if (!permissionGranted) {
        setStatus('Cerberus needs provider host permission before saving these settings.');
        return false;
      }
      await saveSettings(form);
      setForm((current) => ({ ...current, providerUrl: normalizeProviderUrl(current.providerUrl), timeoutMs: clampTimeoutMs(current.timeoutMs) }));
      setStatus('Settings saved. Your token stays in local extension storage only.');
      return true;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not save extension storage.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onTest = async () => {
    const saved = await onSave();
    if (!saved) return;
    setBusy(true);
    const response = (await chrome.runtime.sendMessage({ type: TEST_PROVIDER })) as TransformResponse;
    setBusy(false);
    setStatus(response.ok ? response.text : response.message);
  };

  const onReset = async () => {
    setBusy(true);
    try {
      await Promise.all([
        storageRemove(chrome.storage.sync, SYNC_SETTINGS_KEY),
        storageRemove(chrome.storage.local, [LOCAL_TOKEN_KEY, LOCAL_WRITING_RULES_KEY])
      ]);
      setForm({ ...DEFAULT_SETTINGS, apiToken: '' });
      setErrors(EMPTY_ERRORS);
      setStatus('Settings reset to defaults.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not reset extension storage.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="page">
      <style>{styles}</style>
      <header>
        <p class="eyebrow">BYOK · no telemetry · local first</p>
        <h1>Cerberus AI Writer</h1>
        <p>Configure an OpenAI-compatible HTTPS provider. Selected text is sent only after you click the Cerberus trigger.</p>
      </header>

      <div class="warning">
        API tokens are stored in Chrome extension local storage, not an OS keychain. Use a scoped token and rotate it if this device is shared.
      </div>

      <label>
        Provider URL
        <input value={form.providerUrl} onInput={(event) => update('providerUrl', event.currentTarget.value)} placeholder="https://api.openai.com/v1" />
        {errors.providerUrl && <span>{errors.providerUrl}</span>}
      </label>
      <label>
        API token
        <input value={form.apiToken} onInput={(event) => update('apiToken', event.currentTarget.value)} placeholder="sk-…" type="password" autocomplete="off" />
        {errors.apiToken && <span>{errors.apiToken}</span>}
      </label>
      <label>
        Model
        <input value={form.model} onInput={(event) => update('model', event.currentTarget.value)} />
        {errors.model && <span>{errors.model}</span>}
      </label>
      <label>
        Timeout ({MIN_TIMEOUT_MS / 1000}–{MAX_TIMEOUT_MS / 1000}s)
        <input value={String(form.timeoutMs)} onInput={(event) => update('timeoutMs', event.currentTarget.value)} type="number" min={MIN_TIMEOUT_MS} max={MAX_TIMEOUT_MS} step="1000" />
        {errors.timeoutMs && <span>{errors.timeoutMs}</span>}
      </label>
      <label>
        Reusable writing rules
        <textarea value={form.writingRules} onInput={(event) => update('writingRules', event.currentTarget.value)} rows={5} />
      </label>
      <label>
        Show Cerberus on these websites
        <textarea
          value={form.siteVisibilityRules.join('\n')}
          onInput={(event) => updateSiteVisibilityRules(event.currentTarget.value)}
          rows={4}
          placeholder="postiz.com&#10;*.postiz.com"
        />
        <small>One hostname per line. Examples: <code>postiz.com</code>, <code>*.postiz.com</code>, <code>localhost</code>.</small>
      </label>

      <div class="actions">
        <button disabled={busy} onClick={onSave}>Save</button>
        <button disabled={busy} onClick={onTest}>Save & test</button>
        <button disabled={busy} onClick={onReset} type="button">Reset defaults</button>
      </div>
      <p aria-live="polite" class="status">{busy ? 'Working…' : status}</p>
    </section>
  );
}

const styles = `
  :root { color: #efe7d2; background: #120c18; font: 16px/1.5 Inter, ui-sans-serif, system-ui; }
  body { margin: 0; background: radial-gradient(circle at top left, #3b1f54, #120c18 48rem); }
  .page { box-sizing: border-box; max-width: 760px; margin: 0 auto; padding: 32px 18px 48px; }
  header, .warning, label { border: 1px solid #59416e; border-radius: 18px; background: rgba(18, 12, 24, .78); box-shadow: 0 18px 60px rgba(0,0,0,.25); }
  header { padding: 28px; margin-bottom: 18px; } h1 { margin: 0 0 8px; font-size: clamp(2rem, 8vw, 4.5rem); } .eyebrow { color: #ffb86b; font-weight: 700; text-transform: uppercase; }
  .warning { padding: 14px 18px; margin-bottom: 18px; color: #ffe2a8; }
  label { display: grid; gap: 8px; padding: 16px; margin: 12px 0; font-weight: 700; }
  input, textarea { box-sizing: border-box; width: 100%; border: 1px solid #6f5884; border-radius: 12px; padding: 12px; color: #fff; background: #21162b; font: inherit; }
  textarea { resize: vertical; } span { color: #ff8f8f; font-weight: 600; } small { color: #d8c7ef; font-weight: 500; } code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; } .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
  button { border: 0; border-radius: 999px; padding: 12px 18px; background: #ffb86b; color: #21120a; font-weight: 800; cursor: pointer; } button:disabled { opacity: .6; cursor: wait; }
  .status { min-height: 1.5em; color: #d8c7ef; }
`;

render(<OptionsApp />, document.querySelector('#app')!);
