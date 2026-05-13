import { DEFAULT_SETTINGS, SYNC_SETTINGS_KEY, isSiteVisibleForHostname, toExtensionSettings } from '../shared/settings';
import { TRANSFORM_TEXT, type TransformResponse } from '../shared/types';
import { getActiveEditor, type EditorAdapter } from './editor-adapters';
import { CerberusOverlay } from './overlay';

type RuntimeSender = (message: unknown) => Promise<TransformResponse>;
type SiteVisibilityResolver = () => Promise<boolean>;

function restrictedPage(): boolean {
  return !['http:', 'https:'].includes(window.location.protocol);
}

function createRuntimeSender(): RuntimeSender {
  return (message: unknown) => chrome.runtime.sendMessage(message) as Promise<TransformResponse>;
}

function createSiteVisibilityResolver(): SiteVisibilityResolver {
  return async () => {
    if (typeof chrome === 'undefined' || !chrome.storage?.sync) {
      return isSiteVisibleForHostname(window.location.hostname, DEFAULT_SETTINGS.siteVisibilityRules);
    }

    const syncStore = await new Promise<Record<typeof SYNC_SETTINGS_KEY, Partial<typeof DEFAULT_SETTINGS> | undefined>>((resolve) => {
      chrome.storage.sync.get(SYNC_SETTINGS_KEY, (value) => resolve(value as Record<typeof SYNC_SETTINGS_KEY, Partial<typeof DEFAULT_SETTINGS> | undefined>));
    });
    const settings = toExtensionSettings(syncStore[SYNC_SETTINGS_KEY] ?? DEFAULT_SETTINGS, {});
    return isSiteVisibleForHostname(window.location.hostname, settings.siteVisibilityRules);
  };
}

function isInsideOverlay(overlay: CerberusOverlay, node: Node | null | EventTarget | undefined): boolean {
  if (!(node instanceof Node)) return false;
  return overlay.host.contains(node) || Boolean(overlay.host.shadowRoot?.contains(node));
}

export class ContentController {
  private activeEditor: EditorAdapter | null = null;
  private readonly overlay: CerberusOverlay;
  private readonly sendMessage: RuntimeSender;
  private readonly resolveSiteVisibility: SiteVisibilityResolver;
  private readonly listeners: Array<() => void> = [];
  private updateHandle = 0;
  private lastInteractedTarget: EventTarget | null = null;
  private siteVisible = false;

  constructor(overlay = new CerberusOverlay(), sendMessage = createRuntimeSender(), resolveSiteVisibility = createSiteVisibilityResolver()) {
    this.overlay = overlay;
    this.sendMessage = sendMessage;
    this.resolveSiteVisibility = resolveSiteVisibility;
  }

  start(): void {
    if (restrictedPage()) {
      return;
    }

    this.listen(document, 'focusin', (e) => {
      const target = (e as FocusEvent).target;
      if (isInsideOverlay(this.overlay, target)) return;
      this.lastInteractedTarget = target;
      this.scheduleUpdate();
    }, true);

    this.listen(document, 'click', (e) => {
      if (isInsideOverlay(this.overlay, (e as MouseEvent).target)) return;
      this.lastInteractedTarget = (e as MouseEvent).target;
      this.scheduleUpdate();
    }, true);

    this.listen(document, 'focusout', (e) => {
      const related = (e as FocusEvent).relatedTarget;
      if (isInsideOverlay(this.overlay, related)) return;
      this.scheduleUpdate();
    }, true);

    this.listen(document, 'keyup', () => this.scheduleUpdate(), true);
    this.listen(document, 'mouseup', () => this.scheduleUpdate(), true);
    this.listen(document, 'selectionchange', () => this.scheduleUpdate());
    this.listen(window, 'scroll', () => this.scheduleUpdate(), true);
    this.listen(window, 'resize', () => this.scheduleUpdate());
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
      const handler = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
        if (areaName === 'sync' && changes[SYNC_SETTINGS_KEY]) {
          void this.refreshSiteVisibility();
        }
      };
      chrome.storage.onChanged.addListener(handler);
      this.listeners.push(() => chrome.storage.onChanged.removeListener(handler));
    }
    void this.refreshSiteVisibility();
  }

  stop(): void {
    for (const remove of this.listeners.splice(0)) {
      remove();
    }
    window.clearTimeout(this.updateHandle);
    this.overlay.hide();
    this.activeEditor = null;
  }

  refresh(): void {
    if (!this.siteVisible) {
      this.activeEditor = null;
      this.overlay.hide();
      return;
    }

    const activeElement = document.activeElement;
    if (isInsideOverlay(this.overlay, activeElement)) {
      return;
    }

    const target = this.lastInteractedTarget ?? activeElement;
    const editor = getActiveEditor(target);

    if (!editor) {
      this.activeEditor = null;
      this.overlay.hide();
      return;
    }

    editor.getSelectionGeometry();
    this.activeEditor = editor;
    this.overlay.show({ onActivate: () => void this.transformActiveSelection() });
  }

  private scheduleUpdate(): void {
    window.clearTimeout(this.updateHandle);
    this.updateHandle = window.setTimeout(() => this.refresh(), 20);
  }

  private async refreshSiteVisibility(): Promise<void> {
    try {
      this.siteVisible = await this.resolveSiteVisibility();
    } catch {
      this.siteVisible = isSiteVisibleForHostname(window.location.hostname, DEFAULT_SETTINGS.siteVisibilityRules);
    }

    if (!this.siteVisible) {
      this.activeEditor = null;
      this.overlay.hide();
      return;
    }

    this.scheduleUpdate();
  }

  private async transformActiveSelection(): Promise<void> {
    if (!this.siteVisible) {
      this.overlay.hide();
      return;
    }

    const editor = this.activeEditor ?? getActiveEditor(document.activeElement);

    if (!editor) {
      this.overlay.hide();
      return;
    }

    const selectionSnapshot = editor.captureSelection();
    const selectedText = editor.getSelectedText(selectionSnapshot);
    const hasSelection = selectedText.trim().length > 0;
    const text = hasSelection ? selectedText : editor.getAllText();

    if (!text.trim()) {
      this.overlay.hide();
      return;
    }

    this.overlay.setBusy(true);
    this.overlay.setError('');

    try {
      const message = {
        type: TRANSFORM_TEXT,
        text,
        context: {
          origin: window.location.origin,
          fieldKind: editor.kind,
          mode: hasSelection ? 'selection' : 'all'
        }
      };

      const response = await this.sendMessage(message);

      if (response.ok) {
        if (hasSelection) {
          const replaceResult = editor.replaceSelection(response.text, selectionSnapshot);
          if (!replaceResult.ok) {
            this.overlay.setError('Cerberus could not reinsert the rewritten selection.');
            return;
          }
        } else {
          const replaceResult = editor.replaceAll(response.text);
          if (!replaceResult.ok) {
            this.overlay.setError('Cerberus could not replace the editor text.');
            return;
          }
        }
        this.overlay.hide();
        return;
      }

      this.overlay.setError(response.message);
    } catch {
      this.overlay.setError('Cerberus could not reach the extension service worker.');
    } finally {
      this.overlay.setBusy(false);
    }
  }

  private listen(target: EventTarget, type: string, handler: EventListener, options?: boolean | AddEventListenerOptions): void {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  }
}

if (typeof chrome !== 'undefined' && chrome.runtime) {
  new ContentController().start();
}
